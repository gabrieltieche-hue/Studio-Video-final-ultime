/**
 * Recadrage suiveur : à partir d'un échantillonnage de la position des
 * visages, on produit des keyframes de crop et une expression ffmpeg.
 *
 * Aucune dépendance externe : la détection de peau est déterministe et
 * suffisante pour garder le visage dans le cadre d'un podcast multi-caméra.
 */

export interface SkinSample {
  /** Temps absolu dans la source. */
  t: number;
  /** Centre horizontal normalisé (0 = gauche, 1 = droite), null si rien. */
  cx: number | null;
  /** Part de l'image occupée par de la peau (0–1). */
  coverage: number;
}

export interface CropKeyframe {
  t: number;
  x: number;
}

export interface CropPlan {
  keyframes: CropKeyframe[];
  confidence: number;
  usedTracking: boolean;
  reason: string;
}

export interface CropPlanOptions {
  sourceWidth: number;
  cropWidth: number;
  /** Déplacement minimal en pixels avant de créer une nouvelle keyframe. */
  deadbandPx?: number;
  maxKeyframes?: number;
  minCoverage?: number;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? (sorted[middle - 1] + sorted[middle]) / 2
    : sorted[middle];
}

/** Peau éclairée, y compris les carnations foncées : ratio rouge dominant. */
export function isSkinPixel(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  if (max < 45 || max - min < 12) return false;
  if (r < 55 || r <= g || r <= b) return false;
  if (r < g * 1.12 || r < b * 1.18) return false;
  const redGreen = r - g;
  return redGreen >= 8 && redGreen <= 120;
}

/**
 * Lisse les centres, ignore les échantillons sans visage et quantifie les
 * keyframes à 0,5 s. Un saut brutal (changement de caméra) est suivi
 * immédiatement au lieu d'être lissé.
 */
export function computeCropKeyframes(
  samples: SkinSample[],
  options: CropPlanOptions
): CropPlan {
  const { sourceWidth, cropWidth } = options;
  const deadband = options.deadbandPx ?? 22;
  const maxKeyframes = options.maxKeyframes ?? 70;
  const minCoverage = options.minCoverage ?? 0.004;
  const fallbackX = Math.round((sourceWidth - cropWidth) / 2);
  const maxX = Math.max(0, sourceWidth - cropWidth);

  const usable = samples.filter(
    (sample) => sample.cx !== null && sample.coverage >= minCoverage
  );
  const confidence = samples.length > 0 ? usable.length / samples.length : 0;
  if (usable.length < Math.max(3, samples.length * 0.25)) {
    return {
      keyframes: [{ t: 0, x: fallbackX }],
      confidence,
      usedTracking: false,
      reason: 'visages insuffisamment détectés : crop centré',
    };
  }

  const sorted = [...usable].sort((a, b) => a.t - b.t);
  const firstT = sorted[0].t;
  const smoothed: Array<{ t: number; cx: number }> = [];
  let previous = sorted[0].cx as number;

  for (let index = 0; index < sorted.length; index += 1) {
    const window = sorted.slice(Math.max(0, index - 2), index + 3).map((item) => item.cx as number);
    const med = median(window);
    const jump = Math.abs(med - previous);
    // Changement de caméra : on colle au nouveau visage sans traîner.
    const alpha = jump > 0.16 ? 0.9 : 0.3;
    previous = previous + (med - previous) * alpha;
    smoothed.push({ t: sorted[index].t - firstT, cx: previous });
  }

  const buckets = new Map<number, number>();
  for (const sample of smoothed) {
    buckets.set(Math.round(sample.t * 2) / 2, sample.cx);
  }

  const keyframes: CropKeyframe[] = [{ t: 0, x: fallbackX }];
  let currentX = fallbackX;
  for (const [t, cx] of [...buckets.entries()].sort((a, b) => a[0] - b[0])) {
    const target = clamp(Math.round(cx * sourceWidth - cropWidth / 2), 0, maxX);
    if (Math.abs(target - currentX) >= deadband) {
      keyframes.push({ t, x: target });
      currentX = target;
    }
  }

  // Expression ffmpeg : au-delà de ~70 segments, on fusionne les plus proches.
  let compact = keyframes;
  while (compact.length > maxKeyframes) {
    const next: CropKeyframe[] = [];
    for (let index = 0; index < compact.length; index += 1) {
      if (index % 2 === 0 || index === compact.length - 1) {
        next.push(compact[index]);
      } else {
        next[next.length - 1] = { ...next[next.length - 1], x: compact[index].x };
      }
    }
    compact = next;
  }

  return {
    keyframes: compact,
    confidence,
    usedTracking: compact.length > 1,
    reason:
      compact.length > 1
        ? `suivi du visage sur ${compact.length} keyframes`
        : 'visage stable : crop fixe',
  };
}

/**
 * Expression `x` du filtre crop : paliers successifs, évalués par frame.
 * `t` est le temps du clip (0 = début du clip).
 */
export function buildCropXExpression(keyframes: CropKeyframe[]): string {
  const sorted = [...keyframes]
    .filter((keyframe) => Number.isFinite(keyframe.t) && Number.isFinite(keyframe.x))
    .sort((a, b) => a.t - b.t);
  if (sorted.length === 0) return '0';
  if (sorted.length === 1) return String(Math.round(sorted[0].x));

  const normalized = sorted[0].t > 0 ? [{ t: 0, x: sorted[0].x }, ...sorted] : sorted;
  let expression = String(Math.round(normalized[normalized.length - 1].x));
  for (let index = normalized.length - 1; index >= 1; index -= 1) {
    const time = normalized[index].t.toFixed(2);
    const previousX = Math.round(normalized[index - 1].x);
    expression = `if(lt(t,${time}),${previousX},${expression})`;
  }
  return expression;
}

/** Centre du visage le plus probable dans une frame RGB brute. */
export function skinCentroid(
  frame: Uint8Array,
  width: number,
  height: number
): { cx: number | null; coverage: number } {
  let sumX = 0;
  let weightSum = 0;
  let count = 0;
  for (let y = 0; y < height; y += 1) {
    // Le bas de l'image (mains, bureau) pèse moins que le haut (visages).
    const verticalWeight = 0.25 + 0.75 * (1 - y / height);
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 3;
      const r = frame[offset];
      const g = frame[offset + 1];
      const b = frame[offset + 2];
      if (!isSkinPixel(r, g, b)) continue;
      sumX += x * verticalWeight;
      weightSum += verticalWeight;
      count += 1;
    }
  }
  return {
    cx: weightSum > 0 ? sumX / weightSum / width : null,
    coverage: count / (width * height),
  };
}

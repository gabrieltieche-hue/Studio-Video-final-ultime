/**
 * Cadrage plein écran 9:16 : plus jamais une vidéo 16:9 enfermée dans un
 * rectangle au milieu du vide. Chaque plan couvre 100 % du canvas.
 */
import { CLIP_CANVAS, type Rect } from './clipRules';

export type ClipFramingRequest =
  | 'auto'
  | 'solo-center'
  | 'solo-left'
  | 'solo-right'
  | 'duo-stack'
  | 'vertical';

export type ClipFramingMode = Exclude<ClipFramingRequest, 'auto'>;

export interface FramingPanel {
  /** Fenêtre découpée dans la source. */
  crop: Rect;
  /** Emplacement dans le canvas 1080×1920. */
  out: Rect;
}

export interface FramingPlan {
  mode: ClipFramingMode;
  panels: FramingPanel[];
  /** Part de l'écran couverte par la vidéo (doit valoir 1). */
  coverage: number;
  description: string;
}

export interface SourceSize {
  width: number;
  height: number;
}

function clampRect(rect: Rect, width: number, height: number): Rect {
  const w = Math.min(rect.w, width);
  const h = Math.min(rect.h, height);
  return {
    w,
    h,
    x: Math.max(0, Math.min(rect.x, width - w)),
    y: Math.max(0, Math.min(rect.y, height - h)),
  };
}

export function isVerticalSource(source: SourceSize): boolean {
  return source.height >= source.width * 1.02;
}

export function resolveFramingMode(
  source: SourceSize,
  requested: ClipFramingRequest
): ClipFramingMode {
  if (requested !== 'auto') return requested;
  if (isVerticalSource(source)) return 'vertical';
  // Un plan large 16:9 sans analyse de visages : le crop centré est le seul
  // choix qui ne coupe personne en deux. L'analyse Gemini affine ensuite.
  return 'solo-center';
}

/** Panneaux plein cadre : chaque zone de sortie est contiguë et couvre tout. */
export function planFraming(source: SourceSize, requested: ClipFramingRequest): FramingPlan {
  const mode = resolveFramingMode(source, requested);
  const { width: W, height: H } = source;
  const { width: CW, height: CH } = CLIP_CANVAS;

  if (mode === 'vertical') {
    return {
      mode,
      panels: [{ crop: { x: 0, y: 0, w: W, h: H }, out: { x: 0, y: 0, w: CW, h: CH } }],
      coverage: 1,
      description: 'Source verticale : plein écran direct.',
    };
  }

  if (mode === 'duo-stack') {
    // Deux intervenants côte à côte : on empile deux gros plans, chacun sur
    // une moitié d'écran. Les visages prennent toute la largeur.
    const slotH = Math.round(CH / 2);
    const cropW = Math.min(W, Math.round(H * (CW / slotH)));
    const cropH = H;
    const top = clampRect({ x: 0, y: 0, w: cropW, h: cropH }, W, H);
    const bottom = clampRect({ x: W - cropW, y: 0, w: cropW, h: cropH }, W, H);
    return {
      mode,
      panels: [
        { crop: top, out: { x: 0, y: 0, w: CW, h: slotH } },
        { crop: bottom, out: { x: 0, y: slotH, w: CW, h: CH - slotH } },
      ],
      coverage: 1,
      description: 'Split-screen vertical empilé : les deux visages en gros plan.',
    };
  }

  const cropW = Math.min(W, Math.max(1, Math.round(H * (CW / CH))));
  const cropH = H;
  const margin = Math.round(W * 0.04);
  const x =
    mode === 'solo-left'
      ? margin
      : mode === 'solo-right'
        ? W - cropW - margin
        : Math.round((W - cropW) / 2);

  return {
    mode,
    panels: [
      {
        crop: clampRect({ x, y: 0, w: cropW, h: cropH }, W, H),
        out: { x: 0, y: 0, w: CW, h: CH },
      },
    ],
    coverage: 1,
    description:
      mode === 'solo-left'
        ? 'Zoom plein écran sur l’intervenant de gauche.'
        : mode === 'solo-right'
          ? 'Zoom plein écran sur l’intervenant de droite.'
          : 'Zoom plein écran centré sur l’intervenant.',
  };
}

export function framingCoverage(plan: FramingPlan): number {
  const area = plan.panels.reduce((sum, panel) => sum + panel.out.w * panel.out.h, 0);
  return area / (CLIP_CANVAS.width * CLIP_CANVAS.height);
}

/**
 * Chaîne ffmpeg du cadrage. Le label d'entrée est toujours `0:v`.
 * Aucun `pad`, aucun fond : la vidéo remplit le cadre.
 */
export function buildFramingChain(
  plan: FramingPlan,
  options: { cropXExpression?: string } = {}
): string {
  const parts: string[] = [];
  if (plan.mode === 'vertical') {
    // 9:16 exact, 4:5, 1:1 : on remplit puis on recadre, jamais de bande.
    parts.push(
      `[0:v]scale=${CLIP_CANVAS.width}:${CLIP_CANVAS.height}:force_original_aspect_ratio=increase,` +
        `crop=${CLIP_CANVAS.width}:${CLIP_CANVAS.height},setsar=1,fps=30[base]`
    );
    return parts.join(';');
  }
  if (plan.panels.length === 1) {
    const { crop, out } = plan.panels[0];
    const x = options.cropXExpression
      ? `'${options.cropXExpression}'`
      : String(crop.x);
    parts.push(
      `[0:v]crop=${crop.w}:${crop.h}:${x}:${crop.y},` +
        `scale=${out.w}:${out.h}:flags=lanczos,setsar=1,fps=30[base]`
    );
  } else {
    const splitLabels = plan.panels.map((_, index) => `[src${index}]`).join('');
    parts.push(`[0:v]split=${plan.panels.length}${splitLabels}`);
    plan.panels.forEach((panel, index) => {
      parts.push(
        `[src${index}]crop=${panel.crop.w}:${panel.crop.h}:${panel.crop.x}:${panel.crop.y},` +
          `scale=${panel.out.w}:${panel.out.h}:flags=lanczos,setsar=1[p${index}]`
      );
    });
    parts.push(
      `${plan.panels.map((_, index) => `[p${index}]`).join('')}` +
        `vstack=inputs=${plan.panels.length}:shortest=0[base]`
    );
  }
  return parts.join(';');
}

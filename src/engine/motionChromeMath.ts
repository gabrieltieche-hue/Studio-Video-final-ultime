import { clamp, lerp, seg, smoothstep, spring } from './math';
import type { BrandLogoId } from '../types/batch';

export interface CursorWaypoint {
  /** Local beat time when cursor arrives at or stays at this point */
  t: number;
  /** Horizontal position in percent (0..100) relative to stage/card */
  x: number;
  /** Vertical position in percent (0..100) relative to stage/card */
  y: number;
  /** Optional click pulse trigger time */
  clickAt?: number;
}

export interface CursorState {
  x: number;
  y: number;
  visible: boolean;
  clicking: boolean;
  rippleProgress: number; // 0..1 while expanding after click, -1 when idle
  pressScale: number;
}

/**
 * Computes deterministic pointer coordinates, press scale, and click ripple
 * from an ordered list of keyframes.
 */
export function computeCursorTrajectory(t: number, waypoints: CursorWaypoint[]): CursorState {
  if (!waypoints || waypoints.length === 0) {
    return { x: 50, y: 50, visible: false, clicking: false, rippleProgress: -1, pressScale: 1 };
  }

  const first = waypoints[0];
  const fadeIn = seg(t, Math.max(0, first.t - 0.12), first.t + 0.14);
  if (t < Math.max(0, first.t - 0.12)) {
    return { x: first.x, y: first.y, visible: false, clicking: false, rippleProgress: -1, pressScale: 1 };
  }

  let x = first.x;
  let y = first.y;

  for (let i = 1; i < waypoints.length; i++) {
    const prev = waypoints[i - 1];
    const next = waypoints[i];
    if (t <= prev.t) break;
    const travelStart = prev.clickAt ? prev.clickAt + 0.14 : prev.t;
    const travelEnd = Math.max(travelStart + 0.08, next.t);
    const k = smoothstep(seg(t, travelStart, travelEnd));
    x = lerp(prev.x, next.x, k);
    y = lerp(prev.y, next.y, k);
  }

  let clicking = false;
  let rippleProgress = -1;
  let pressScale = 1;

  for (const wp of waypoints) {
    if (typeof wp.clickAt !== 'number') continue;
    const dt = t - wp.clickAt;
    if (dt >= 0 && dt <= 0.18) {
      clicking = true;
      pressScale = dt < 0.09 ? lerp(1, 0.82, dt / 0.09) : lerp(0.82, 1, (dt - 0.09) / 0.09);
    }
    if (dt >= 0.02 && dt <= 0.48) {
      rippleProgress = clamp((dt - 0.02) / 0.46, 0, 1);
    }
  }

  return {
    x: clamp(x, 2, 98),
    y: clamp(y, 2, 98),
    visible: fadeIn > 0.02,
    clicking,
    rippleProgress,
    pressScale,
  };
}

/**
 * Deterministic typewriter progression for terminal commands, search queries, and URL bars.
 */
export function computeTypewriter(
  fullText: string,
  t: number,
  startSec: number,
  endSec: number
): { visibleText: string; showCaret: boolean; progress: number } {
  const safe = String(fullText || '');
  if (!safe) return { visibleText: '', showCaret: false, progress: 0 };
  const progress = seg(t, startSec, Math.max(startSec + 0.1, endSec));
  const count = Math.round(safe.length * progress);
  const visibleText = safe.slice(0, count);
  const blink = Math.floor(t * 3.2) % 2 === 0;
  const showCaret = t >= startSec - 0.08 && (progress < 1 || blink);
  return { visibleText, showCaret, progress };
}

/**
 * Deterministic interpolated numeric display preserving suffix/prefix cleanly.
 */
export function computeRollingMetric(
  targetRaw: string,
  t: number,
  startSec = 0.08,
  endSec = 0.88
): string {
  const raw = String(targetRaw || '').trim();
  const match = raw.match(/^([^0-9+-]*)([+-]?\d+(?:[.,\s]\d+)*)(.*)$/);
  if (!match) return raw;

  const [, prefix, numBody, suffix] = match;
  const hasPlus = numBody.startsWith('+');
  const hasComma = numBody.includes(',');
  const hasDot = numBody.includes('.');
  const cleanDigits = numBody.replace(/\s+/g, '').replace(',', '.');
  const targetVal = Number(cleanDigits);
  if (!Number.isFinite(targetVal)) return raw;

  const fracLen = cleanDigits.includes('.') ? cleanDigits.split('.')[1].length : 0;
  const p = smoothstep(seg(t, startSec, endSec));
  const current = lerp(0, targetVal, p);

  let formatted: string;
  if (fracLen > 0) {
    formatted = current.toFixed(fracLen);
    if (hasComma && !hasDot) formatted = formatted.replace('.', ',');
  } else {
    const rounded = Math.round(current);
    formatted =
      Math.abs(rounded) >= 1000 && /\d\s\d{3}/.test(numBody)
        ? rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ' ')
        : String(rounded);
  }

  const plusSign = hasPlus && current >= 0 ? '+' : '';
  return `${prefix}${plusSign}${formatted}${suffix}`;
}

/**
 * Resolves a verified SVG icon slug from `/public/icons/<slug>.svg` based on text semantics.
 */
export function resolveVerifiedNotoSlug(hintText: string, iconKind?: string): string {
  const text = `${hintText || ''} ${iconKind || ''}`.toLowerCase();
  if (/temps|heure|horloge|chrono|minute|retard|delai|délai|attente/.test(text)) return 'clock';
  if (/calendrier|date|jour|mois|semaine|novembre|echéance|échéance/.test(text)) return 'calendar';
  if (/salaire|paie|euro|argent|budget|prix|banque|cout|coût|marge|credit|crédit|impot|impôt|decouvert|découvert/.test(text)) return 'money-bag';
  if (/etat|état|loi|parlement|senat|sénat|assemblee|assemblée|gouvernement|banque de france|regle|règle/.test(text)) return 'bank';
  if (/courbe|croissance|hausse|chiffre|stat|score|taux/.test(text)) return 'chart-increasing';
  if (/chute|baisse|effondre|chomage|chômage|couper/.test(text)) return 'chart-decreasing';
  if (/ia|robot|agent|modele|modèle|claude|openai|deepseek|llm/.test(text)) return 'robot';
  if (/code|terminal|cli|github|api|dev|app|bug|serveur/.test(text)) return 'code';
  if (/verrou|bloque|bloqué|interdit|piege|piège|securite|sécurité|censure/.test(text)) return 'locked';
  if (/alerte|attention|danger|urgent|risque|crise|choc/.test(text)) return 'warning';
  if (/recherche|analyse|audit|scan|filtre|detect|détect/.test(text)) return 'search';
  if (/reseau|réseau|monde|europe|france|australie|global|flux/.test(text)) return 'globe';
  if (/equipe|équipe|junior|senior|emploi|recrut|utilisateur|population|jeune/.test(text)) return 'users';
  if (/cerveau|attention|cognition|ecran|écran|sommeil|sante|santé/.test(text)) return 'brain';
  if (/balance|duel|compar|poids/.test(text)) return 'balance-scale';
  if (/serveur|cloud|base|donnee|donnée|stockage/.test(text)) return 'server';
  if (/etude|étude|rapport|article|presse|source|document|decret|décret/.test(text)) return 'newspaper';
  if (/cloche|notif|message|email|mail/.test(text)) return 'bell';
  if (/proteg|protég|bouclier|garde-fou|defend/.test(text)) return 'shield';
  if (/valide|reussi|réussi|solution|plan|action/.test(text)) return 'check';
  return 'bulb';
}

/**
 * Optionally detects a well-known tech/platform brand badge from beat copy.
 */
export function detectBrandBadgeFromText(hintText: string): BrandLogoId | null {
  const t = (hintText || '').toLowerCase();
  if (/\bclaude\b|\banthropic\b/.test(t)) return 'claude';
  if (/\bopenai\b|\bchatgpt\b|\bgpt\b/.test(t)) return 'openai';
  if (/\bdeepseek\b/.test(t)) return 'deepseek';
  if (/\bgithub\b/.test(t)) return 'github';
  if (/\binstagram\b|\breels\b/.test(t)) return 'instagram';
  if (/\btiktok\b/.test(t)) return 'tiktok';
  if (/\byoutube\b|\bshorts\b/.test(t)) return 'youtube';
  if (/\bapple\b|\biphone\b|\bmacos\b|\bsiri\b/.test(t)) return 'apple';
  if (/\bgoogle\b|\bgmail\b/.test(t)) return 'google';
  return null;
}

export function springLiftTransform(t: number, delay = 0, yOffset = 26, w = 15): {
  opacity: number;
  transform: string;
} {
  const p = spring(t - delay, w);
  return {
    opacity: clamp(p * 1.9, 0, 1),
    transform: `translate3d(0, ${(yOffset * (1 - p)).toFixed(1)}px, 0) scale(${(0.95 + 0.05 * p).toFixed(3)})`,
  };
}

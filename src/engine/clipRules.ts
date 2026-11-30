/**
 * Règles de production des clips verticaux — la source de vérité partagée par
 * l'app (section Clipping), le QC et le skill `clip-forge`.
 *
 * Tout est ici en dur, mesurable et testé : zones sûres des réseaux, seuils de
 * fraîcheur de la source, durée TikTok Rewards, censure de modération.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const CLIP_CANVAS = { width: 1080, height: 1920 } as const;

/**
 * L'UI de TikTok, Reels et Shorts recouvre le bas de l'écran (pseudo,
 * description, boutons) et le rail droit (like/commentaire/partage).
 * Ces valeurs sont les marges à ne JAMAIS franchir.
 */
export const CLIP_SAFE_ZONE = {
  top: 132,
  bottom: 450,
  left: 56,
  right: 140,
} as const;

export const CLIP_SAFE_BOX: Rect = {
  x: CLIP_SAFE_ZONE.left,
  y: CLIP_SAFE_ZONE.top,
  w: CLIP_CANVAS.width - CLIP_SAFE_ZONE.left - CLIP_SAFE_ZONE.right,
  h: CLIP_CANVAS.height - CLIP_SAFE_ZONE.top - CLIP_SAFE_ZONE.bottom,
};

/** Positions du design : tout doit rester dans CLIP_SAFE_BOX. */
export const CLIP_LAYOUT = {
  hook: { x: 56, y: 188, maxWidth: 880, maxLines: 2 },
  credit: { x: 56, y: 1168, maxWidth: 820 },
  // Centré sur la zone utile (56 → 940) : le rail de boutons à droite ne
  // recouvre jamais la fin d’une ligne.
  subtitles: { cx: 498, y: 1336, maxWidth: 880, maxWords: 3, maxChars: 18 },
  progress: { x: 56, y: 1450, width: 884, height: 6 },
  chip: { right: 940, y: 150 },
} as const;

export function rectInsideSafeZone(rect: Rect): boolean {
  return (
    rect.x >= CLIP_SAFE_ZONE.left &&
    rect.y >= CLIP_SAFE_ZONE.top &&
    rect.x + rect.w <= CLIP_CANVAS.width - CLIP_SAFE_ZONE.right &&
    rect.y + rect.h <= CLIP_CANVAS.height - CLIP_SAFE_ZONE.bottom
  );
}

export function safeZoneIssues(
  boxes: Array<{ name: string; rect: Rect }>
): string[] {
  return boxes
    .filter((box) => !rectInsideSafeZone(box.rect))
    .map((box) => `${box.name} sort de la zone sûre (${box.rect.x},${box.rect.y} ${box.rect.w}×${box.rect.h})`);
}

/** Estimation volontairement large de la hauteur d'une ligne de texte. */
export function verticalTextBand(centerY: number, fontSize: number): Rect {
  const h = Math.round(fontSize * 1.35);
  return {
    x: CLIP_SAFE_ZONE.left,
    y: Math.round(centerY - h / 2),
    w: CLIP_SAFE_BOX.w,
    h,
  };
}

/* ------------------------------------------------------------------ fraîcheur */

export type FreshnessLevel = 'fresh' | 'warm' | 'stale' | 'unknown';

export interface FreshnessReport {
  level: FreshnessLevel;
  ageHours: number | null;
  label: string;
  advice: string;
}

export const FRESHNESS_FRESH_HOURS = 48;
export const FRESHNESS_WARM_HOURS = 7 * 24;

export function normalizeUploadDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = String(raw).trim();
  if (!value) return null;
  if (/^\d{8}$/.test(value)) {
    return `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T00:00:00.000Z`;
  }
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return null;
  return new Date(parsed).toISOString();
}

/**
 * Un clip performe sur du contenu sorti dans les 24–48 h. Au-delà d'une
 * semaine, l'archive a déjà été découpée par tout le monde.
 */
export function assessFreshness(
  publishedAtIso: string | null | undefined,
  now: Date = new Date()
): FreshnessReport {
  const normalized = normalizeUploadDate(publishedAtIso);
  if (!normalized) {
    return {
      level: 'unknown',
      ageHours: null,
      label: 'Date de publication inconnue',
      advice: 'Vérifie la date à la main : un clip sur une archive de plus de 48 h part avec un handicap.',
    };
  }
  const ts = Date.parse(normalized);
  const ageHours = Math.max(0, (now.getTime() - ts) / 3_600_000);
  if (ageHours <= FRESHNESS_FRESH_HOURS) {
    return {
      level: 'fresh',
      ageHours,
      label: `Sorti il y a ${Math.round(ageHours)} h — fenêtre idéale`,
      advice: 'Fenêtre 24–48 h : l’algorithme pousse un sujet neuf.',
    };
  }
  if (ageHours <= FRESHNESS_WARM_HOURS) {
    return {
      level: 'warm',
      ageHours,
      label: `Sorti il y a ${Math.round(ageHours / 24)} j — encore exploitable`,
      advice: 'Prends un angle neuf, pas le passage que tout le monde a déjà repris.',
    };
  }
  return {
    level: 'stale',
    ageHours,
    label: `Archive de ${Math.round(ageHours / 24)} j — déjà sur-clippée`,
    advice: 'Portée réduite : préfère une sortie de moins de 48 h ou un angle inédit.',
  };
}

/* ------------------------------------------------------------------ durée */

/** TikTok Creator Rewards : la vidéo doit dépasser 60 s (marge de sécurité). */
export const TIKTOK_REWARDS_MIN_SEC = 61;
export const CLIP_MIN_SEC = 20;
export const CLIP_MAX_SEC = 95;

export function rewardsEligible(durationSec: number): boolean {
  return Number.isFinite(durationSec) && durationSec >= TIKTOK_REWARDS_MIN_SEC;
}

export interface ClipDurationPolicy {
  minSec: number;
  targetSec: number;
  maxSec: number;
  reason: string;
}

export function clipDurationPolicy(wantsTikTokRewards: boolean): ClipDurationPolicy {
  if (wantsTikTokRewards) {
    return {
      minSec: TIKTOK_REWARDS_MIN_SEC + 1,
      targetSec: 72,
      maxSec: CLIP_MAX_SEC,
      reason: 'TikTok Creator Rewards : > 60 s obligatoire pour être monétisable.',
    };
  }
  return {
    minSec: CLIP_MIN_SEC,
    targetSec: 42,
    maxSec: 60,
    reason: 'Format court classique : 20–60 s, une seule idée.',
  };
}

/* ------------------------------------------------------------------ modération */

/**
 * Termes qui déclenchent les filtres OCR / modération de TikTok, Instagram et
 * YouTube. On écrit avec une astérisque : le sens reste, le robot ne voit plus
 * le mot interdit.
 */
export const MODERATION_TERMS: readonly string[] = [
  'porno',
  'pornographie',
  'pornographique',
  'porn',
  'nsfw',
  'sexe',
  'sexuel',
  'sexuelle',
  'sex',
  'racisme',
  'raciste',
  'esclave',
  'esclaves',
  'esclavage',
  'viol',
  'viols',
  'violer',
  'drogue',
  'drogues',
  'suicide',
  'meurtre',
  'meurtres',
  'genocide',
  'nazi',
  'hitler',
  'pedophile',
  'inceste',
  'terroriste',
  'terrorisme',
];

function starOut(term: string): string {
  if (term.length <= 2) return `${term[0]}*`;
  return `${term[0]}*${term.slice(2)}`;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const CENSOR_PATTERNS = MODERATION_TERMS.map((term) => ({
  term,
  pattern: new RegExp(`(?<![\\p{L}\\p{N}])(${escapeRegExp(term)})(?![\\p{L}\\p{N}])`, 'giu'),
}));

export function censorForModeration(text: string): string {
  let out = text;
  for (const { pattern } of CENSOR_PATTERNS) {
    out = out.replace(pattern, (match) => {
      const replacement = starOut(match);
      return match === match.toUpperCase() && match !== match.toLowerCase()
        ? replacement.toUpperCase()
        : replacement;
    });
  }
  return out;
}

export function moderationHits(text: string): string[] {
  const hits: string[] = [];
  for (const { term, pattern } of CENSOR_PATTERNS) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) hits.push(term);
    pattern.lastIndex = 0;
  }
  return hits;
}

export type ModerationRisk = 'none' | 'low' | 'high';

export function moderationRisk(text: string): { level: ModerationRisk; hits: string[] } {
  const hits = moderationHits(text);
  if (hits.length === 0) return { level: 'none', hits };
  if (hits.length >= 3) return { level: 'high', hits };
  return { level: 'low', hits };
}

/** Hashtags qui font couper la portée, même quand le contenu est propre. */
export const BANNED_HASHTAGS: ReadonlySet<string> = new Set([
  'fyp',
  'pourtoi',
  'foryou',
  'viral',
  'shorts',
  'porno',
  'porn',
  'nsfw',
  'sex',
  'sexe',
  'racisme',
  'raciste',
  'esclave',
  'esclavage',
  'viol',
  'drogue',
  'suicide',
  'meurtre',
  'nazi',
  'hitler',
  'genocide',
  'terrorisme',
  'onlyfans',
  'xxx',
]);

export function normalizeHashtagKey(tag: string): string {
  return tag
    .replace(/^#+/, '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]/g, '')
    .toLowerCase();
}

export function isBannedHashtag(tag: string): boolean {
  return BANNED_HASHTAGS.has(normalizeHashtagKey(tag));
}

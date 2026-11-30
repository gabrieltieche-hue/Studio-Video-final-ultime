/**
 * QC bloquant d'un clip : les 7 portes que le rendu doit toutes passer.
 * Ce n'est pas un rapport décoratif, `passed` conditionne l'état « Prêt ».
 */
import type { FramingPlan } from './clipFraming';
import {
  CLIP_CANVAS,
  isBannedHashtag,
  moderationRisk,
  rewardsEligible,
  type FreshnessReport,
} from './clipRules';

export interface ClipQualityCheck {
  id:
    | 'freshness'
    | 'full_bleed'
    | 'safe_zones'
    | 'moderation'
    | 'duration'
    | 'subtitles'
    | 'audio_priority';
  label: string;
  passed: boolean;
  /** Une porte bloquante empêche le clip d'être marqué prêt. */
  blocking: boolean;
  details: string;
}

export interface ClipQualityReport {
  passed: boolean;
  score: number;
  maxScore: number;
  checks: ClipQualityCheck[];
  issues: string[];
}

export interface ClipQualityInput {
  freshness: FreshnessReport;
  framing: FramingPlan;
  durationSec: number;
  wantsTikTokRewards: boolean;
  subtitles: {
    maxWordsPerCue: number;
    singleLine: boolean;
    boxesInsideSafeZone: boolean;
  };
  hook: string;
  caption: string;
  hashtags: string[];
  /** Écart mesuré voix / musique en dB (p90 − p10). */
  voiceToMusicDb: number;
}

export const MIN_VOICE_MUSIC_DB = 12;

export function auditClipQuality(input: ClipQualityInput): ClipQualityReport {
  const checks: ClipQualityCheck[] = [];
  const issues: string[] = [];

  const fresh = input.freshness.level === 'fresh' || input.freshness.level === 'warm';
  checks.push({
    id: 'freshness',
    label: 'Source fraîche (≤ 7 j, idéal ≤ 48 h)',
    passed: fresh,
    blocking: false,
    details: input.freshness.label,
  });
  if (!fresh) issues.push(input.freshness.advice);

  const coverage = input.framing.coverage;
  checks.push({
    id: 'full_bleed',
    label: 'Vidéo plein cadre 9:16 (aucune bande vide)',
    passed: coverage >= 0.99,
    blocking: true,
    details: `${Math.round(coverage * 100)} % de l’écran couvert · ${input.framing.description}`,
  });
  if (coverage < 0.99) issues.push(`Cadrage : seulement ${Math.round(coverage * 100)} % de l’écran`);

  const safe = input.subtitles.boxesInsideSafeZone;
  checks.push({
    id: 'safe_zones',
    label: 'Textes hors zones d’UI (bas 450 px / rail droit 140 px)',
    passed: safe,
    blocking: true,
    details: safe
      ? 'Sous-titres, crédit, CTA et barre dans la zone visible'
      : 'Un élément sort de la zone sûre',
  });
  if (!safe) issues.push('Zones sûres : un texte passe sous l’interface');

  const hookRisk = moderationRisk(input.hook);
  const copyRisk = moderationRisk(input.caption);
  const banned = input.hashtags.filter(isBannedHashtag);
  // Un seul mot interdit visible suffit à déclencher l’OCR : on exige zéro.
  const moderationOk =
    hookRisk.level === 'none' && copyRisk.level === 'none' && banned.length === 0;
  checks.push({
    id: 'moderation',
    label: 'Écrits censurés et hashtags propres',
    passed: moderationOk,
    blocking: true,
    details: moderationOk
      ? 'Aucun mot à risque détecté en clair'
      : `Risque ${hookRisk.level}/${copyRisk.level}${banned.length ? ` · ${banned.join(' ')}` : ''}`,
  });
  if (!moderationOk) {
    issues.push('Modération : un mot interdit est resté en clair ou un hashtag est banni');
  }

  const durationOk = input.wantsTikTokRewards
    ? rewardsEligible(input.durationSec)
    : input.durationSec >= 20;
  checks.push({
    id: 'duration',
    label: input.wantsTikTokRewards ? 'Durée > 60 s (TikTok Rewards)' : 'Durée 20–95 s',
    passed: durationOk,
    blocking: input.wantsTikTokRewards,
    details: `${input.durationSec.toFixed(1)} s`,
  });
  if (!durationOk) issues.push('Durée sous le seuil de monétisation TikTok');

  const subtitlesOk =
    input.subtitles.maxWordsPerCue <= 3 &&
    input.subtitles.singleLine &&
    input.subtitles.boxesInsideSafeZone;
  checks.push({
    id: 'subtitles',
    label: 'Sous-titres 3 mots max, une ligne',
    passed: subtitlesOk,
    blocking: true,
    details: `Maximum ${input.subtitles.maxWordsPerCue} mots par bloc`,
  });
  if (!subtitlesOk) issues.push('Sous-titres : plus de 3 mots ou plusieurs lignes');

  const audioOk = input.voiceToMusicDb >= MIN_VOICE_MUSIC_DB;
  checks.push({
    id: 'audio_priority',
    label: 'Voix de la source dominante sur la musique',
    passed: audioOk,
    blocking: true,
    details: `${input.voiceToMusicDb.toFixed(1)} dB d’écart mesuré (cible ≥ ${MIN_VOICE_MUSIC_DB} dB)`,
  });
  if (!audioOk) issues.push('Audio : la musique couvre la voix');

  const blocking = checks.filter((check) => check.blocking);
  const passed = blocking.every((check) => check.passed);

  return {
    passed,
    score: checks.filter((check) => check.passed).length,
    maxScore: checks.length,
    checks,
    issues,
  };
}

/** Dimensions du canvas, réexportées pour les rapports. */
export const CLIP_OUTPUT_SIZE = { width: CLIP_CANVAS.width, height: CLIP_CANVAS.height };

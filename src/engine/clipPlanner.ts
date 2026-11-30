/**
 * Sélection des passages : une idée complète, un démarrage à froid, une fin
 * propre, et une durée qui passe la barre des 60 s pour TikTok Rewards.
 */
import { censorForModeration, clipDurationPolicy } from './clipRules';

export interface TranscriptCue {
  start: number;
  end: number;
  text: string;
}

export interface PlannedClip {
  index: number;
  start: number;
  end: number;
  duration: number;
  title: string;
  hookLines: string[];
  score: number;
  reasons: string[];
  text: string;
}

export interface PlanClipsOptions {
  count: number;
  wantsTikTokRewards: boolean;
  minSec?: number;
  maxSec?: number;
}

const ANCHORS = new Set([
  'donc',
  'alors',
  'voilà',
  'voila',
  'bref',
  'ensuite',
  'puis',
  'après',
  'apres',
  'car',
  'parce',
  'comme',
  'quand',
  'si',
  'ok',
  'oui',
  'non',
  'heu',
  'euh',
  'bah',
  'ben',
]);

const HOOK_MARKERS = [
  /[?]/,
  /[«»"]/,
  /\b\d/,
  /\b(jamais|personne|tout|rien|aucun|aucune|toujours|chaque)\b/i,
  /\b(erreur|mythe|faux|vrai|secret|règle|regle|problème|probleme)\b/i,
];

function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9']/g, '');
}

function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

/**
 * Regroupe les cues VTT en phrases : ponctuation forte, silence > 1,2 s ou
 * bloc trop long. Les timings restent ceux de la source.
 */
export function buildSentences(cues: TranscriptCue[]): TranscriptCue[] {
  const sorted = [...cues]
    .filter((cue) => cue && cue.text.trim() && cue.end > cue.start)
    .sort((a, b) => a.start - b.start);
  const out: TranscriptCue[] = [];
  let buffer: TranscriptCue | null = null;

  const flush = () => {
    if (!buffer) return;
    const text = buffer.text.replace(/\s+/g, ' ').trim();
    if (text) out.push({ ...buffer, text });
    buffer = null;
  };

  for (const cue of sorted) {
    if (!buffer) {
      buffer = { start: cue.start, end: cue.end, text: cue.text.trim() };
    } else if (cue.start - buffer.end > 1.2 || buffer.text.length > 240) {
      flush();
      buffer = { start: cue.start, end: cue.end, text: cue.text.trim() };
    } else {
      buffer = {
        start: buffer.start,
        end: cue.end,
        text: `${buffer.text} ${cue.text.trim()}`.replace(/\s+/g, ' '),
      };
    }
    if (/[.!?…]$/.test(buffer.text.trim())) {
      flush();
    }
  }
  flush();
  return out;
}

export function opensCold(text: string): boolean {
  const first = text.trim().split(/\s+/)[0] || '';
  return !ANCHORS.has(normalizeWord(first));
}

export function endsClean(text: string): boolean {
  return /[.!?…]["»]?\s*$/.test(text.trim());
}

export function hookStrength(text: string): number {
  return HOOK_MARKERS.reduce((score, marker) => (marker.test(text) ? score + 1 : score), 0);
}

function scoreCandidate(
  sentences: TranscriptCue[],
  from: number,
  to: number,
  targetSec: number
): { score: number; reasons: string[]; text: string } {
  const text = sentences
    .slice(from, to + 1)
    .map((sentence) => sentence.text)
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  const duration = sentences[to].end - sentences[from].start;
  const reasons: string[] = [];
  let score = 0;

  if (opensCold(sentences[from].text)) {
    score += 2;
    reasons.push('démarre à froid');
  }
  if (endsClean(sentences[to].text)) {
    score += 2;
    reasons.push('fin propre');
  } else {
    score -= 1;
  }

  const hook = hookStrength(sentences[from].text);
  if (hook > 0) {
    score += Math.min(2, hook * 0.75);
    reasons.push('accroche forte');
  }

  const words = countWords(text);
  const wps = duration > 0 ? words / duration : 0;
  if (wps >= 2 && wps <= 4.6) {
    score += 1;
    reasons.push('débit régulier');
  }

  const lengthFit = 1.6 * (1 - Math.min(1, Math.abs(duration - targetSec) / targetSec));
  score += lengthFit;
  if (Math.abs(duration - targetSec) <= 10) reasons.push('durée idéale');

  return { score: Math.round(score * 100) / 100, reasons, text };
}

const TRAILING_FILLERS = new Set([
  'et',
  'ou',
  'mais',
  'que',
  'qui',
  'car',
  'parce',
  'donc',
  'alors',
  'puis',
  'ensuite',
  'avec',
  'pour',
  'dans',
  'sur',
  'de',
  'du',
  'des',
  'le',
  'la',
  'les',
  'un',
  'une',
  'au',
  'aux',
  'en',
  'ce',
  'cette',
  'son',
  'sa',
  'ses',
  'mon',
  'ma',
  'ton',
  'ta',
]);

/** Titre court, lisible, sans amorce ni mot de liaison orphelin. */
export function buildClipTitle(text: string, fallback: string): string {
  const firstSentence = text.split(/(?<=[.!?…])\s+/)[0] || text;
  const tokens = censorForModeration(firstSentence)
    .replace(/[«»"]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .split(' ')
    .filter(Boolean);

  while (tokens.length > 3 && ANCHORS.has(normalizeWord(tokens[0]))) tokens.shift();

  const trimTail = (input: string[]): string[] => {
    const out = [...input];
    while (out.length > 3 && TRAILING_FILLERS.has(normalizeWord(out[out.length - 1]))) {
      out.pop();
    }
    return out;
  };

  let selected = trimTail(tokens.slice(0, 8));
  let title = selected.join(' ').replace(/[,;:]+$/, '').trim();
  if (title.length > 58) {
    selected = trimTail(tokens.slice(0, 7));
    title = selected.join(' ').replace(/[,;:]+$/, '').trim();
  }
  if (!title) return fallback;
  title = `${title.charAt(0).toUpperCase()}${title.slice(1)}`;
  return title.length >= 12 ? title : fallback;
}

/**
 * Hook : la phrase la plus forte du passage (question, chiffre, citation),
 * 2 lignes de 4 mots maximum, jamais d'amorce molle (« mais », « donc »).
 */
export function buildHookLines(text: string): string[] {
  const sentences = text
    .split(/(?<=[.!?…])\s+/)
    .map((sentence) => sentence.trim())
    .filter(Boolean)
    .slice(0, 8);

  const scored = sentences
    .map((sentence, order) => ({
      sentence,
      order,
      score:
        hookStrength(sentence) +
        (/\?/.test(sentence) ? 1.6 : 0) +
        (/[«»"]/.test(sentence) ? 0.6 : 0) -
        order * 0.15,
    }))
    .sort((a, b) => b.score - a.score || a.order - b.order);

  const best = scored[0]?.sentence || text;
  const tokens = censorForModeration(best)
    .replace(/[«»"]/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.toUpperCase().replace(/^[.,;:!?]+|[.,;:!?]+$/g, ''))
    .filter(Boolean);

  while (tokens.length > 2 && ANCHORS.has(normalizeWord(tokens[0]))) {
    tokens.shift();
  }

  const words = tokens.slice(0, 8);
  while (words.length > 2 && TRAILING_FILLERS.has(normalizeWord(words[words.length - 1]))) {
    words.pop();
  }
  if (words.length === 0) return ['CE PASSAGE'];
  if (words.length <= 4) return [words.join(' ')];
  return [words.slice(0, 4).join(' '), words.slice(4, 8).join(' ')];
}

/**
 * Choisit les meilleurs passages, sans chevauchement, puis les remet dans
 * l'ordre chronologique de la source.
 */
export function planClips(cues: TranscriptCue[], options: PlanClipsOptions): PlannedClip[] {
  const sentences = buildSentences(cues);
  if (sentences.length === 0) return [];

  const policy = clipDurationPolicy(options.wantsTikTokRewards);
  const minSec = Math.max(policy.minSec, Number(options.minSec) || 0);
  const maxSec = Math.max(minSec, Number(options.maxSec) || policy.maxSec);
  const targetSec = Math.min(maxSec, Math.max(minSec + 4, policy.targetSec));
  const totalDuration = sentences[sentences.length - 1].end - sentences[0].start;

  const candidates: Array<{
    start: number;
    end: number;
    from: number;
    to: number;
    score: number;
    reasons: string[];
    text: string;
  }> = [];

  for (let from = 0; from < sentences.length; from++) {
    for (let to = from; to < sentences.length; to++) {
      const start = sentences[from].start;
      const end = sentences[to].end;
      const duration = end - start;
      if (duration < minSec) continue;
      if (duration > maxSec) break;
      if (!endsClean(sentences[to].text)) continue;
      const scored = scoreCandidate(sentences, from, to, targetSec);
      candidates.push({ start, end, from, to, ...scored });
    }
  }

  const wanted = Math.max(1, Math.min(8, Math.round(options.count) || 3));

  if (candidates.length === 0) {
    // Source plus courte que le minimum : on livre le tout, sans mentir.
    const text = sentences.map((sentence) => sentence.text).join(' ');
    return [
      {
        index: 1,
        start: sentences[0].start,
        end: sentences[sentences.length - 1].end,
        duration: totalDuration,
        title: buildClipTitle(text, 'Passage complet'),
        hookLines: buildHookLines(text),
        score: 0,
        reasons: ['source plus courte que la durée cible'],
        text,
      },
    ];
  }

  const picked: typeof candidates = [];
  const sorted = [...candidates].sort((a, b) => b.score - a.score);
  for (const candidate of sorted) {
    if (picked.length >= wanted) break;
    const overlap = picked.some(
      (other) => candidate.start < other.end + 1.2 && candidate.end > other.start - 1.2
    );
    if (!overlap) picked.push(candidate);
  }

  picked.sort((a, b) => a.start - b.start);
  return picked.map((candidate, index) => ({
    index: index + 1,
    start: candidate.start,
    end: candidate.end,
    duration: candidate.end - candidate.start,
    title: buildClipTitle(candidate.text, `Passage ${index + 1}`),
    hookLines: buildHookLines(candidate.text),
    score: candidate.score,
    reasons: candidate.reasons,
    text: candidate.text,
  }));
}

/** Mots horodatés d'un passage, répartis proportionnellement dans chaque cue. */
export function wordsForRange(
  cues: TranscriptCue[],
  start: number,
  end: number
): Array<{ word: string; start: number; end: number }> {
  const out: Array<{ word: string; start: number; end: number }> = [];
  for (const cue of cues) {
    if (cue.end <= start + 0.05 || cue.start >= end - 0.05) continue;
    const tokens = cue.text.split(/\s+/).filter(Boolean);
    if (tokens.length === 0) continue;
    const total = tokens.reduce((sum, token) => sum + token.length + 1, 0);
    let acc = 0;
    for (const token of tokens) {
      const wordStart = cue.start + ((cue.end - cue.start) * acc) / total;
      acc += token.length + 1;
      const wordEnd = cue.start + ((cue.end - cue.start) * acc) / total;
      out.push({
        word: token,
        start: Math.max(start, wordStart),
        end: Math.min(end, Math.max(wordStart + 0.08, wordEnd)),
      });
    }
  }
  return out.sort((a, b) => a.start - b.start);
}

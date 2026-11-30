/**
 * Sous-titres ASS générés pour libass : 3 mots maximum, une seule ligne,
 * taille auto-ajustée, mot actif coloré et pop d'entrée.
 */
import {
  CLIP_LAYOUT,
  CLIP_SAFE_BOX,
  censorForModeration,
  verticalTextBand,
} from './clipRules';

export interface TimedWord {
  word: string;
  start: number;
  end: number;
}

export interface SubtitleCue {
  start: number;
  end: number;
  words: TimedWord[];
}

const NL = '\\N';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function cleanWord(raw: string): string {
  return raw
    .trim()
    .replace(/^[«»"“”']+|[«»"“”']+$/g, '')
    .replace(/^[-–—]+/, '')
    .toUpperCase();
}

function mergeElisions(words: TimedWord[]): TimedWord[] {
  const out: TimedWord[] = [];
  for (const entry of words) {
    const word = cleanWord(entry.word);
    if (!word) continue;
    const previous = out[out.length - 1];
    if (previous) {
      if (/^['’]/.test(word) && previous.word.length <= 3) {
        previous.word += word;
        previous.end = Math.max(previous.end, entry.end);
        continue;
      }
      if (/['’]$/.test(previous.word)) {
        previous.word += word;
        previous.end = Math.max(previous.end, entry.end);
        continue;
      }
      if (!/[0-9A-ZÀ-ÿ]/.test(word)) {
        previous.word += word;
        previous.end = Math.max(previous.end, entry.end);
        continue;
      }
    }
    out.push({ word, start: entry.start, end: entry.end });
  }
  return out;
}

/**
 * Découpe en blocs de 3 mots / 18 caractères. Un bloc = un plan de sous-titre.
 */
export function groupWordsIntoCues(
  rawWords: TimedWord[],
  clipStart: number,
  clipEnd: number
): SubtitleCue[] {
  const words = mergeElisions(
    rawWords
      .filter((word) => word.end > clipStart && word.start < clipEnd)
      .map((word) => ({
        word: word.word,
        // Les timings ASS sont relatifs au début du clip, pas à la source.
        start: Math.max(0, Math.max(clipStart, word.start) - clipStart),
        end: Math.max(0.08, Math.min(clipEnd, Math.max(word.start + 0.08, word.end)) - clipStart),
      }))
  );

  const cues: SubtitleCue[] = [];
  let buffer: TimedWord[] = [];

  const flush = () => {
    if (buffer.length === 0) return;
    cues.push({
      start: buffer[0].start,
      end: buffer[buffer.length - 1].end,
      words: buffer,
    });
    buffer = [];
  };

  for (const word of words) {
    if (buffer.length > 0) {
      const joined = `${buffer.map((item) => item.word).join(' ')} ${word.word}`;
      const span = word.start - buffer[0].start;
      const gap = word.start - buffer[buffer.length - 1].end;
      if (
        buffer.length >= CLIP_LAYOUT.subtitles.maxWords ||
        joined.length > CLIP_LAYOUT.subtitles.maxChars ||
        gap > 0.65 ||
        span > 2.2
      ) {
        flush();
      }
    }
    buffer.push(word);
  }
  flush();

  // Fin de bloc : juste avant le suivant, sinon +0,45 s.
  const clipLength = Math.max(0.2, clipEnd - clipStart);
  return cues.map((cue, index) => {
    const next = cues[index + 1];
    const end = next ? Math.max(cue.start + 0.12, next.start - 0.03) : cue.end + 0.45;
    return { ...cue, end: Math.min(end, clipLength) };
  });
}

export function estimateSubtitleFontSize(text: string): number {
  const perChar = 0.6;
  const size = Math.floor(CLIP_LAYOUT.subtitles.maxWidth / Math.max(1, text.length * perChar));
  return clamp(size, 58, 96);
}

export function estimateHookFontSize(lines: string[]): number {
  const longest = Math.max(1, ...lines.map((line) => line.length));
  const perChar = 0.52;
  return clamp(Math.floor(CLIP_LAYOUT.hook.maxWidth / (longest * perChar)), 52, 104);
}

export function assColor(hex: string, alpha = '00'): string {
  const clean = hex.replace('#', '');
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H${alpha}${b}${g}${r}`;
}

export function assTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  return `${hours}:${String(minutes).padStart(2, '0')}:${secs.toFixed(2).padStart(5, '0')}`;
}

export interface BuildAssOptions {
  clipDuration: number;
  cues: SubtitleCue[];
  hookLines: string[];
  accentHex: string;
  credit?: string;
  cta?: string;
}

/**
 * Le bloc de sous-titres est ancré à y=1336 : au-dessus des 450 px d'UI, dans
 * la zone sûre. Le hook reste sous les 132 px du haut.
 */
export function buildClipAss(options: BuildAssOptions): string {
  const accent = assColor(options.accentHex);
  const hookSize = estimateHookFontSize(options.hookLines);
  const hookY = CLIP_LAYOUT.hook.y;

  const lines: string[] = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    'YCbCr Matrix: TV.709',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Sub,Poppins ExtraBold,96,&H00FFFFFF,${accent},&H00000000,&H66000000,-1,0,0,0,100,100,0,0,1,10,3,5,0,0,0,1`,
    `Style: Hook,Anton,${hookSize},&H00FFFFFF,&H000000FF,&H00000000,&H66000000,-1,0,0,0,100,100,-1,0,1,7,2,7,56,56,0,1`,
    'Style: Meta,Poppins SemiBold,26,&H00FFFFFF,&H000000FF,&H00000000,&H99000000,0,0,0,0,100,100,1.2,0,1,5,2,7,56,56,0,1',
    'Style: Cta,Poppins SemiBold,30,&H00FFFFFF,&H000000FF,&H00000000,&H99000000,-1,0,0,0,100,100,1,0,1,6,2,5,0,0,0,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const hookText = options.hookLines.map((line) => censorForModeration(line)).join(`${NL}{\\c${accent}}`);
  lines.push(
    `Dialogue: 0,${assTime(0)},${assTime(Math.min(4.6, options.clipDuration))},Hook,,0,0,0,,` +
      `{\\pos(56,${hookY})\\fad(150,280)\\fscx94\\fscy94\\t(0,260,\\fscx100\\fscy100)}${hookText}`
  );

  if (options.credit) {
    const creditY = CLIP_LAYOUT.credit.y;
    lines.push(
      `Dialogue: 0,${assTime(0)},${assTime(options.clipDuration)},Meta,,0,0,0,,` +
        `{\\pos(56,${creditY})\\fad(200,200)\\alpha&H40&}${censorForModeration(options.credit)}`
    );
  }

  const white = '{\\c&H00FFFFFF&}';
  for (const cue of options.cues) {
    const text = cue.words.map((word) => word.word).join(' ');
    const size = estimateSubtitleFontSize(text);
    const base = `\\fs${size}\\pos(${CLIP_LAYOUT.subtitles.cx},${CLIP_LAYOUT.subtitles.y})`;
    const pop = `${base}\\fscx86\\fscy86\\t(0,110,\\fscx105\\fscy105)\\t(110,220,\\fscx100\\fscy100)`;

    cue.words.forEach((word, index) => {
      const start = index === 0 ? cue.start : word.start;
      const end =
        index + 1 < cue.words.length ? cue.words[index + 1].start : cue.end;
      if (end - start < 0.06) return;
      const tags =
        cue.words.length === 1 || index === 0
          ? `\\fad(45,0)${pop}`
          : index === cue.words.length - 1
            ? `\\fad(0,60)${base}`
            : base;
      const parts = cue.words.map((item, itemIndex) =>
        itemIndex === index ? `{\\c${accent}}${item.word}${white}` : item.word
      );
      lines.push(
        `Dialogue: 0,${assTime(start)},${assTime(end)},Sub,,0,0,0,,{${tags}}${parts.join(' ')}`
      );
    });
  }

  if (options.cta) {
    const ctaStart = Math.max(0, options.clipDuration - 3.4);
    lines.push(
      `Dialogue: 0,${assTime(ctaStart)},${assTime(options.clipDuration + 0.2)},Cta,,0,0,0,,` +
        `{\\pos(${CLIP_LAYOUT.subtitles.cx},1252)\\fad(280,220)}{\\c${accent}}●{\\c&H00FFFFFF&}  ${censorForModeration(options.cta)}`
    );
  }

  return `${lines.join('\n')}\n`;
}

/** Contrôle final : chaque bloc tient sur une ligne dans la zone sûre. */
export function subtitleAudit(cues: SubtitleCue[]): {
  maxWords: number;
  singleLine: boolean;
  boxesInsideSafeZone: boolean;
  issues: string[];
} {
  let maxWords = 0;
  const issues: string[] = [];
  let boxesInsideSafeZone = true;

  for (const cue of cues) {
    maxWords = Math.max(maxWords, cue.words.length);
    if (cue.words.length > CLIP_LAYOUT.subtitles.maxWords) {
      issues.push(`Bloc de ${cue.words.length} mots`);
    }
    const text = cue.words.map((word) => word.word).join(' ');
    const size = estimateSubtitleFontSize(text);
    const band = verticalTextBand(CLIP_LAYOUT.subtitles.y, size);
    if (band.y < CLIP_SAFE_BOX.y || band.y + band.h > CLIP_SAFE_BOX.y + CLIP_SAFE_BOX.h) {
      boxesInsideSafeZone = false;
    }
  }

  return {
    maxWords,
    singleLine: cues.every((cue) => cue.words.length <= CLIP_LAYOUT.subtitles.maxWords),
    boxesInsideSafeZone,
    issues,
  };
}

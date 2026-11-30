/**
 * Pipeline de clipping « one shot » : URL → probe → téléchargement →
 * transcription → sélection → rendu vertical → QC → bibliothèque.
 *
 * Aucune décision visuelle n'est laissée au hasard : cadrage plein écran,
 * zone sûre, censure et durée > 60 s sont appliqués par construction.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { planFraming, type ClipFramingRequest, type FramingPlan } from '../engine/clipFraming';
import {
  buildSentences,
  planClips,
  wordsForRange,
  type TranscriptCue,
} from '../engine/clipPlanner';
import { auditClipQuality, type ClipQualityReport } from '../engine/clipQuality';
import { buildCropXExpression, computeCropKeyframes } from '../engine/clipReframe';
import {
  assessFreshness,
  censorForModeration,
  clipDurationPolicy,
  type FreshnessReport,
} from '../engine/clipRules';
import { groupWordsIntoCues, subtitleAudit } from '../engine/clipSubtitles';
import { truncateForYouTubeTitle } from '../engine/socialCopy';
import { normalizeSlug } from '../engine/topicCsv';
import type {
  ClipItemRecord,
  ClipJobRecord,
  ClipSourceInfo,
  StartClipJobRequest,
} from '../types/clip';
import type { ShortProject } from '../types/studio';
import {
  createGeminiClient,
  extractJsonFromModelText,
  generateContentWithRetry,
  isGeminiConfigured,
} from './geminiClient';
import { sampleSkinCentroids } from './clipAutoFrame';
import { describeRender, renderClip } from './clipRenderer';
import { probeVideo } from './ffmpegEngine';
import {
  RENDERS_DIR,
  ROOT_DIR,
  STORAGE_DIR,
  saveProject,
} from './storageManager';

export const CLIPS_DIR = path.join(STORAGE_DIR, 'clips');
export const CLIP_JOBS_DIR = path.join(STORAGE_DIR, 'clip-jobs');
export const CLIP_SOURCES_DIR = path.join(STORAGE_DIR, 'clip-sources');

const FONTS_DIR = path.join(ROOT_DIR, 'public', 'fonts');
const MUSIC_DIR = path.join(ROOT_DIR, 'public', 'audio', 'music');
const SFX_DIR = path.join(ROOT_DIR, 'public', 'audio', 'sfx');

const ACCENTS = ['#FFC531', '#FF3D7F', '#29E0FF', '#FF7A2F', '#FF4D5E', '#7CFF6B'];

const activeCancelledClipIds = new Set<string>();

function ensureDirs() {
  for (const dir of [CLIPS_DIR, CLIP_JOBS_DIR, CLIP_SOURCES_DIR, RENDERS_DIR]) {
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

/* ------------------------------------------------------------------ persistance */

export function saveClipJob(job: ClipJobRecord): ClipJobRecord {
  ensureDirs();
  const next: ClipJobRecord = { ...job, updatedAt: nowIso() };
  fs.writeFileSync(
    path.join(CLIP_JOBS_DIR, `${next.id}.json`),
    JSON.stringify(next, null, 2),
    'utf-8'
  );
  return next;
}

export function getClipJob(jobId: string): ClipJobRecord | null {
  ensureDirs();
  const file = path.join(CLIP_JOBS_DIR, `${path.basename(jobId)}.json`);
  if (!fs.existsSync(file)) return null;
  try {
    return JSON.parse(fs.readFileSync(file, 'utf-8')) as ClipJobRecord;
  } catch {
    return null;
  }
}

export function listClipJobs(): ClipJobRecord[] {
  ensureDirs();
  const jobs: ClipJobRecord[] = [];
  for (const file of fs.readdirSync(CLIP_JOBS_DIR).filter((f) => f.endsWith('.json'))) {
    try {
      jobs.push(JSON.parse(fs.readFileSync(path.join(CLIP_JOBS_DIR, file), 'utf-8')) as ClipJobRecord);
    } catch {
      // fichier corrompu : on ignore
    }
  }
  return jobs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function deleteClipJob(jobId: string): boolean {
  const job = getClipJob(jobId);
  if (!job) return false;
  if (job.status === 'running') {
    throw new Error('Annule ce clipping avant de le supprimer.');
  }
  fs.rmSync(path.join(CLIP_JOBS_DIR, `${path.basename(jobId)}.json`), { force: true });
  fs.rmSync(path.join(CLIPS_DIR, path.basename(jobId)), { recursive: true, force: true });
  activeCancelledClipIds.delete(jobId);
  return true;
}

export function cancelClipJob(jobId: string): ClipJobRecord {
  const job = getClipJob(jobId);
  if (!job) throw new Error('Clipping introuvable.');
  activeCancelledClipIds.add(jobId);
  return job;
}

/* ------------------------------------------------------------------ outils */

function runCommand(
  command: string,
  args: string[],
  timeoutMs: number
): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => {
      child.kill('SIGKILL');
      reject(new Error(`${path.basename(command)} a dépassé ${Math.round(timeoutMs / 1000)} s.`));
    }, timeoutMs);
    child.stdout.on('data', (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on('data', (chunk) => {
      stderr += String(chunk);
    });
    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(`${path.basename(command)} a échoué (${code}) : ${stderr.slice(-1200)}`));
    });
  });
}

/** Les erreurs yt-dlp brutes sont illisibles : on traduit en action concrète. */
export function ytDlpErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/Sign in to confirm|not a bot|cookies/i.test(raw)) {
    return 'YouTube bloque ce serveur (vérification anti-bot). Ajoute un fichier de cookies via YTDLP_COOKIES_FILE, ou importe la vidéo en fichier avec ses sous-titres VTT.';
  }
  if (/Private video|Video unavailable|This video is not available/i.test(raw)) {
    return 'Vidéo privée ou indisponible : elle ne peut pas être clippée.';
  }
  if (/HTTP Error 40[13]|Forbidden|Unauthorized/i.test(raw)) {
    return 'La plateforme refuse l’accès à cette vidéo (403). Importe le fichier à la main.';
  }
  return `Lecture de la source impossible : ${raw.replace(/\s+/g, ' ').slice(0, 220)}`;
}

function ytDlpAuthArgs(): string[] {
  const args: string[] = [];
  const cookies = process.env.YTDLP_COOKIES_FILE;
  if (cookies && fs.existsSync(cookies)) args.push('--cookies', cookies);
  const proxy = process.env.YTDLP_PROXY;
  if (proxy) args.push('--proxy', proxy);
  return args;
}

export function resolveYtDlp(): string | null {
  const candidates = [
    process.env.YTDLP_PATH,
    '/usr/local/bin/yt-dlp',
    '/usr/bin/yt-dlp',
    path.join(ROOT_DIR, 'vendor', 'yt-dlp'),
  ].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function assertPublicUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Lien invalide : colle une URL YouTube complète.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Seules les URL http(s) sont acceptées.');
  }
  const host = parsed.hostname.toLowerCase();
  const blocked =
    host === 'localhost' ||
    host === '::1' ||
    host.endsWith('.local') ||
    /^127\./.test(host) ||
    /^10\./.test(host) ||
    /^192\.168\./.test(host) ||
    /^169\.254\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host);
  if (blocked) throw new Error('Adresse privée refusée.');
  return parsed;
}

/* ------------------------------------------------------------------ source */

interface YtDlpInfo {
  id?: string;
  title?: string;
  channel?: string;
  uploader?: string;
  duration?: number;
  upload_date?: string;
  view_count?: number;
  thumbnail?: string;
}

export function resolveLocalSource(
  rawRef: string
): { id: string; path: string } | null {
  const ref = rawRef.trim();
  if (!ref.startsWith('local:')) return null;
  const id = ref.slice('local:'.length).replace(/[^a-zA-Z0-9_-]/g, '');
  if (!id) return null;
  ensureDirs();
  const candidates = ['mp4', 'mov', 'mkv', 'webm']
    .map((extension) => path.join(CLIP_SOURCES_DIR, `${id}.${extension}`))
    .filter((candidate) => fs.existsSync(candidate));
  return candidates.length > 0 ? { id, path: candidates[0] } : null;
}

export async function probeClipSource(rawUrl: string): Promise<ClipSourceInfo> {
  const local = resolveLocalSource(rawUrl);
  if (local) {
    const media = probeVideo(local.path);
    let title = path.basename(local.path, path.extname(local.path));
    const metaPath = path.join(CLIP_SOURCES_DIR, `${local.id}.meta.json`);
    if (fs.existsSync(metaPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(metaPath, 'utf-8')) as { title?: string };
        if (meta.title) title = meta.title;
      } catch {
        // métadonnées illisibles : on garde le nom de fichier
      }
    }
    return {
      url: `local:${local.id}`,
      id: local.id,
      title,
      channel: 'Fichier importé',
      durationSec: media.duration,
      uploadDate: undefined,
      thumbnailUrl: undefined,
      isLocal: true,
      freshness: assessFreshness(undefined),
    };
  }
  assertPublicUrl(rawUrl);
  const ytDlp = resolveYtDlp();
  if (!ytDlp) {
    throw new Error(
      'yt-dlp est absent du serveur. Ajoute le binaire (Dockerfile) ou définis YTDLP_PATH.'
    );
  }
  let stdout = '';
  try {
    const result = await runCommand(
      ytDlp,
      [
        '--dump-single-json',
        '--no-warnings',
        '--skip-download',
        '--no-playlist',
        ...ytDlpAuthArgs(),
        rawUrl.trim(),
      ],
      180_000
    );
    stdout = result.stdout;
  } catch (err) {
    throw new Error(ytDlpErrorMessage(err));
  }
  const info = JSON.parse(stdout) as YtDlpInfo;
  const durationSec = Number(info.duration) || 0;
  if (!durationSec) throw new Error('Durée de la source illisible.');
  return {
    url: rawUrl.trim(),
    id: info.id,
    title: info.title || 'Source sans titre',
    channel: info.channel || info.uploader,
    durationSec,
    uploadDate: info.upload_date,
    viewCount: info.view_count,
    thumbnailUrl: info.thumbnail,
    isLocal: false,
    freshness: assessFreshness(info.upload_date),
  };
}

async function downloadSource(
  source: ClipSourceInfo,
  onProgress: (label: string) => void
): Promise<{ videoPath: string; vttPath: string | null }> {
  ensureDirs();
  const ytDlp = resolveYtDlp();
  if (!ytDlp) throw new Error('yt-dlp est absent du serveur.');
  const id = (source.id || normalizeSlug(source.title) || `clip-${Date.now()}`).replace(
    /[^a-zA-Z0-9_-]/g,
    ''
  );
  const videoPath = path.join(CLIP_SOURCES_DIR, `${id}.mp4`);
  const cached = fs.existsSync(videoPath) && fs.statSync(videoPath).size > 1024 * 512;

  if (source.isLocal) {
    const local = resolveLocalSource(source.url);
    if (!local) throw new Error('Le fichier importé est introuvable sur le serveur.');
    const vtt = fs
      .readdirSync(CLIP_SOURCES_DIR)
      .filter((file) => file.startsWith(`${local.id}.`) && file.endsWith('.vtt'))
      .sort((a, b) => (a.includes('.fr.') ? -1 : b.includes('.fr.') ? 1 : 0));
    return {
      videoPath: local.path,
      vttPath: vtt.length > 0 ? path.join(CLIP_SOURCES_DIR, vtt[0]) : null,
    };
  }

  if (!cached) {
    onProgress('Téléchargement de la source en 1080p…');
    try {
      await runCommand(
        ytDlp,
        [
        '-f',
        'bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080]/b',
        '--merge-output-format',
        'mp4',
        '--no-playlist',
        '--write-subs',
        '--write-auto-subs',
        '--sub-langs',
        'fr.*,en.*',
          '--sub-format',
          'vtt',
          ...ytDlpAuthArgs(),
          '-o',
          path.join(CLIP_SOURCES_DIR, `${id}.%(ext)s`),
          source.url,
        ],
        900_000
      );
    } catch (err) {
      throw new Error(ytDlpErrorMessage(err));
    }
  }

  if (!fs.existsSync(videoPath)) {
    const fallback = fs
      .readdirSync(CLIP_SOURCES_DIR)
      .filter((file) => file.startsWith(`${id}.`) && /\.(mp4|mkv|webm)$/.test(file))
      .map((file) => path.join(CLIP_SOURCES_DIR, file))
      .sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
    if (!fallback) throw new Error('Le téléchargement n’a produit aucun fichier vidéo.');
    fs.copyFileSync(fallback, videoPath);
  }

  const vttCandidates = fs
    .readdirSync(CLIP_SOURCES_DIR)
    .filter((file) => file.startsWith(`${id}.`) && file.endsWith('.vtt'))
    .sort((a, b) => (a.includes('.fr.') ? -1 : b.includes('.fr.') ? 1 : 0));
  return {
    videoPath,
    vttPath: vttCandidates.length > 0 ? path.join(CLIP_SOURCES_DIR, vttCandidates[0]) : null,
  };
}

/* ------------------------------------------------------------------ VTT */

function vttTime(raw: string): number {
  const cleaned = raw.trim().replace(',', '.');
  const parts = cleaned.split(':').map(Number);
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return Number(cleaned) || 0;
}

function cleanVttText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&nbsp;/g, ' ')
    .replace(/&#39;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

/** YouTube répète la ligne précédente dans chaque cue : on ne garde que le neuf. */
export function dedupeRollingCues(cues: TranscriptCue[]): TranscriptCue[] {
  const out: TranscriptCue[] = [];
  let lastText = '';
  for (const cue of cues) {
    const text = cue.text.trim();
    if (!text) continue;
    if (text === lastText) continue;
    if (lastText && text.startsWith(`${lastText} `)) {
      const suffix = text.slice(lastText.length).trim();
      if (suffix) out.push({ start: cue.start, end: cue.end, text: suffix });
      lastText = text;
      continue;
    }
    if (lastText && lastText.endsWith(text)) continue;
    out.push({ start: cue.start, end: cue.end, text });
    lastText = text;
  }
  return out;
}

export function parseVtt(content: string): TranscriptCue[] {
  const blocks = content.replace(/\r/g, '').split(/\n{2,}/);
  const cues: TranscriptCue[] = [];
  for (const block of blocks) {
    const lines = block.split('\n').filter((line) => line.trim().length > 0);
    if (lines.length === 0) continue;
    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex === -1) continue;
    const [rawStart, rawEnd] = lines[timingIndex].split('-->');
    const start = vttTime(rawStart);
    const end = vttTime((rawEnd || '').trim().split(/\s+/)[0] || '');
    if (!(end > start)) continue;
    const text = cleanVttText(lines.slice(timingIndex + 1).join(' '));
    if (!text) continue;
    cues.push({ start, end, text });
  }
  return dedupeRollingCues(cues.sort((a, b) => a.start - b.start));
}

/* ------------------------------------------------------------------ cadrage */

function frameImage(videoPath: string, atSec: number, outPath: string): Promise<void> {
  return runCommand(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-y',
      '-ss',
      atSec.toFixed(2),
      '-i',
      videoPath,
      '-frames:v',
      '1',
      '-vf',
      'scale=480:-2',
      '-q:v',
      '4',
      outPath,
    ],
    120_000
  ).then(() => undefined);
}

interface GeminiFramingAnswer {
  framing?: string;
  people?: number;
  layout?: string;
  reason?: string;
}

const FRAMING_VALUES = new Set([
  'solo-center',
  'solo-left',
  'solo-right',
  'duo-stack',
  'vertical',
]);

/**
 * Trois images suffisent à savoir si on a un seul intervenant ou deux.
 * Sans clé Gemini, on garde le crop centré (jamais de visage coupé en deux).
 */
export async function detectFramingMode(
  videoPath: string,
  durationSec: number,
  requested: ClipFramingRequest,
  outDir: string
): Promise<{ mode: ClipFramingRequest; reason: string }> {
  if (requested !== 'auto') return { mode: requested, reason: 'cadrage imposé' };
  if (!isGeminiConfigured()) {
    return { mode: 'auto', reason: 'pas de clé Gemini : crop centré par défaut' };
  }
  try {
    const frames: string[] = [];
    for (const ratio of [0.2, 0.5, 0.8]) {
      const framePath = path.join(outDir, `frame-${Math.round(ratio * 100)}.jpg`);
      await frameImage(videoPath, Math.max(0.4, durationSec * ratio), framePath);
      if (fs.existsSync(framePath)) frames.push(framePath);
    }
    if (frames.length === 0) return { mode: 'auto', reason: 'aucune image extraite' };

    const ai = createGeminiClient();
    const parts = frames.map((framePath) => ({
      inlineData: {
        mimeType: 'image/jpeg',
        data: fs.readFileSync(framePath).toString('base64'),
      },
    }));
    const response = await generateContentWithRetry(ai, {
      contents: [
        {
          role: 'user',
          parts: [
            ...parts,
            {
              text:
                'Ces images viennent d’une même vidéo horizontale. Choisis le cadrage vertical 9:16 ' +
                'qui met les visages le plus grand possible : "solo-center" si un seul intervenant ' +
                'centré, "solo-left"/"solo-right" si un seul intervenant sur un côté, ' +
                '"duo-stack" si deux intervenants côte à côte (on empile deux gros plans). ' +
                'Réponds uniquement en JSON: {"people": number, "framing": "solo-center|solo-left|solo-right|duo-stack", "reason": "court"}.',
            },
          ],
        },
      ],
      config: { responseMimeType: 'application/json', temperature: 0.1 },
    });
    const parsed = extractJsonFromModelText<GeminiFramingAnswer>(
      response.text,
      {} as GeminiFramingAnswer
    );
    const mode = String(parsed.framing || '');
    if (FRAMING_VALUES.has(mode)) {
      return { mode: mode as ClipFramingRequest, reason: parsed.reason || 'analyse Gemini' };
    }
    return { mode: 'auto', reason: 'réponse Gemini inexploitable' };
  } catch (err) {
    return {
      mode: 'auto',
      reason: `analyse Gemini indisponible (${err instanceof Error ? err.message.slice(0, 90) : 'erreur'})`,
    };
  } finally {
    for (const file of fs.existsSync(outDir) ? fs.readdirSync(outDir) : []) {
      if (file.startsWith('frame-') && file.endsWith('.jpg')) {
        fs.rmSync(path.join(outDir, file), { force: true });
      }
    }
  }
}

/* ------------------------------------------------------------------ copy */

function pickMusic(index: number): string | null {
  if (!fs.existsSync(MUSIC_DIR)) return null;
  const tracks = fs
    .readdirSync(MUSIC_DIR)
    .filter((file) => /\.(mp3|wav|m4a)$/i.test(file))
    .sort();
  if (tracks.length === 0) return null;
  return path.join(MUSIC_DIR, tracks[index % tracks.length]);
}

function pickSfx(name: string): string | undefined {
  const candidate = path.join(SFX_DIR, name);
  return fs.existsSync(candidate) ? candidate : undefined;
}

function formatClock(seconds: number): string {
  const safe = Math.max(0, Math.round(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

export function buildClipCopy(params: {
  hook: string;
  text: string;
  sourceTitle: string;
  channel?: string;
  sourceUrl: string;
  startSec: number;
  hashtags: string[];
}): { caption: string; title: string } {
  const cleanHook = censorForModeration(params.hook);
  const summary = censorForModeration(
    params.text.replace(/\s+/g, ' ').trim().slice(0, 190)
  );
  const isLocal = params.sourceUrl.startsWith('local:');
  const sourceLine = isLocal
    ? `Fichier importé — ${params.sourceTitle}`
    : params.channel
      ? `Extrait de « ${params.sourceTitle} » — ${params.channel}`
      : `Extrait de « ${params.sourceTitle} »`;
  const link = isLocal
    ? null
    : `${params.sourceUrl}${params.sourceUrl.includes('?') ? '&' : '?'}t=${Math.max(0, Math.round(params.startSec))}`;
  const summaryCut = Math.max(
    summary.lastIndexOf('.'),
    summary.lastIndexOf('?'),
    summary.lastIndexOf('!')
  );
  const cleanSummary = summaryCut > 80 ? summary.slice(0, summaryCut + 1) : summary;
  const caption = [
    cleanHook,
    '',
    cleanSummary,
    '',
    sourceLine,
    ...(link ? [`Épisode complet : ${link}`] : []),
    '',
    params.hashtags.join(' '),
  ].join('\n');
  const title = truncateForYouTubeTitle(
    params.channel ? `${cleanHook} | ${params.channel}` : cleanHook,
    60
  );
  return { caption, title };
}

function buildPostMarkdown(params: {
  title: string;
  hook: string;
  caption: string;
  hashtags: string[];
  source: ClipSourceInfo;
  startSec: number;
  durationSec: number;
  musicName: string;
  quality: ClipQualityReport;
  framing: FramingPlan;
}): string {
  const isLocal = params.source.url.startsWith('local:');
  const link = isLocal
    ? null
    : `${params.source.url}${params.source.url.includes('?') ? '&' : '?'}t=${Math.max(0, Math.round(params.startSec))}`;
  const checks = params.quality.checks
    .map((check) => `| ${check.passed ? '✅' : '⚠️'} | ${check.label} | ${check.details} |`)
    .join('\n');
  return [
    `# ${params.title}`,
    '',
    `**Hook** : ${params.hook}`,
    '',
    link
      ? `**Source** : [${params.source.title}](${link}) · ${params.source.channel || 'chaîne inconnue'}`
      : `**Source** : ${params.source.title} · ${params.source.channel || 'fichier importé'}`,
    `**Passage** : ${formatClock(params.startSec)} → ${formatClock(params.startSec + params.durationSec)} (${params.durationSec.toFixed(1)} s)`,
    `**Cadrage** : ${params.framing.description}`,
    `**Musique** : ${params.musicName} (bibliothèque du studio, duckée sous la voix)`,
    '',
    '## Légende prête à publier',
    '',
    '```text',
    params.caption,
    '```',
    '',
    '## Hashtags',
    '',
    params.hashtags.join(' '),
    '',
    '## QC',
    '',
    `Score : ${params.quality.score}/${params.quality.maxScore} · ${params.quality.passed ? 'prêt à publier' : 'à revoir'}`,
    '',
    '| OK | Porte | Détail |',
    '|---|---|---|',
    checks,
    '',
  ].join('\n');
}

/* ------------------------------------------------------------------ projet */

function registerClipProject(params: {
  slug: string;
  title: string;
  hook: string;
  caption: string;
  hashtags: string[];
  source: ClipSourceInfo;
  startSec: number;
  durationSec: number;
  socialPath: string;
  outputName: string;
  words: Array<{ word: string; start: number; end: number }>;
  framing: FramingPlan;
  musicName: string;
}): string {
  const projectId = `proj-${params.slug}`;
  const target = path.join(RENDERS_DIR, params.outputName);
  if (path.resolve(params.socialPath) !== path.resolve(target)) {
    fs.copyFileSync(params.socialPath, target);
  }
  const project: ShortProject = {
    id: projectId,
    slug: params.slug,
    title: params.title,
    topicCategory: 'Clipping',
    hookText: params.hook,
    mode: 'split_screen_clips',
    platform: 'youtube_shorts',
    status: 'ready',
    duration: params.durationSec,
    fps: 30,
    resolution: { width: 1080, height: 1920 },
    currentVersion: 'v1',
    versions: [
      {
        version: 'v1',
        createdAt: nowIso(),
        status: 'done',
        duration: params.durationSec,
        fps: 30,
        notes: `Clipping · ${params.framing.description}`,
        outputMp4: `/renders/${params.outputName}`,
        hasMp4: true,
      },
    ],
    transcript: params.words.map((word, index) => ({
      id: `w-${index}`,
      word: word.word,
      start: Math.max(0, word.start - params.startSec),
      end: Math.max(0.05, word.end - params.startSec),
      confidence: 0.9,
    })),
    motionTrack: [],
    layoutTrack: [],
    sfxTrack: [],
    musicTrack: { trackName: params.musicName, volume: 0.18, ducking: true },
    feedbacks: [],
    motionComponents: {},
    contactSheet: [],
    editSpec: {
      lookId: 'clip',
      speed: 1,
      hookText: params.hook,
      caption: params.caption,
      hashtags: params.hashtags,
      sources: params.source.url,
      beats: [],
      clip: {
        sourceUrl: params.source.url,
        sourceTitle: params.source.title,
        channel: params.source.channel,
        startSec: params.startSec,
        framingMode: params.framing.mode,
      },
    },
    styleProfile: {
      name: 'Clip vertical',
      fontFamily: 'Poppins',
      accentColor: '#FFC531',
      textColor: '#FFFFFF',
      cardBg: '#0B0B10',
      captionsPosition: 'bottom',
      visualBeatsTarget: 0,
    },
  };
  saveProject(project, { skipMirror: true });
  return projectId;
}

/* ------------------------------------------------------------------ pipeline */

async function runClipPipeline(jobId: string, request: StartClipJobRequest): Promise<void> {
  let job = getClipJob(jobId);
  if (!job) return;

  const update = (patch: Partial<ClipJobRecord>) => {
    job = saveClipJob({ ...(job as ClipJobRecord), ...patch });
  };

  try {
    update({ step: 'probing', currentStepLabel: 'Lecture des métadonnées de la source…' });
    const source = await probeClipSource(request.url);
    update({ source, platforms: request.platforms || ['youtube', 'tiktok', 'instagram'] });

    if (source.freshness.level === 'stale') {
      update({
        warnings: [
          ...job.warnings,
          `${source.freshness.label}. ${source.freshness.advice}`,
        ],
      });
    }

    update({ step: 'downloading', currentStepLabel: 'Téléchargement en 1080p…' });
    const { videoPath, vttPath } = await downloadSource(source, (label) =>
      update({ currentStepLabel: label })
    );

    update({ step: 'transcribing', currentStepLabel: 'Transcription et timings…' });
    if (!vttPath) {
      throw new Error(
        'Aucun sous-titre exploitable pour cette vidéo. Relance avec une vidéo qui a des sous-titres FR/EN.'
      );
    }
    const cues = parseVtt(fs.readFileSync(vttPath, 'utf-8'));
    if (cues.length === 0) throw new Error('Les sous-titres téléchargés sont vides.');
    buildSentences(cues);
    const media = probeVideo(videoPath);
    if (!media.hasAudio) throw new Error('La source n’a aucune piste audio exploitable.');

    update({ step: 'planning', currentStepLabel: 'Sélection des passages qui tiennent seuls…' });
    const wantsTikTokRewards = request.wantsTikTokRewards !== false;
    const policy = clipDurationPolicy(wantsTikTokRewards);
    const planned = planClips(cues, {
      count: Math.max(1, Math.min(8, Number(request.count) || 3)),
      wantsTikTokRewards,
      minSec: request.minDurationSec || policy.minSec,
    });
    if (planned.length === 0) throw new Error('Aucun passage complet trouvé dans la source.');

    const items: ClipItemRecord[] = planned.map((clip, index) => ({
      index: index + 1,
      slug: `clip-${(source.id || jobId).slice(0, 18)}-${String(index + 1).padStart(2, '0')}-${normalizeSlug(clip.title).slice(0, 32) || 'passage'}`,
      title: clip.title,
      hook: clip.hookLines.join(' '),
      start: clip.start,
      end: clip.end,
      duration: clip.duration,
      step: 'queued',
      score: clip.score,
      reasons: clip.reasons,
    }));
    update({
      items,
      totalCount: items.length,
      currentStepLabel: `${items.length} passage(s) sélectionné(s)`,
    });

    const jobDir = path.join(CLIPS_DIR, jobId);
    fs.mkdirSync(jobDir, { recursive: true });
    const framingDetection = await detectFramingMode(
      videoPath,
      source.durationSec,
      request.framingMode || 'auto',
      jobDir
    );
    update({
      warnings: [...job.warnings, `Cadrage : ${framingDetection.reason}`],
    });

    for (let index = 0; index < items.length; index += 1) {
      if (activeCancelledClipIds.has(jobId)) {
        const cancelledItems = [...job.items];
        for (let rest = index; rest < cancelledItems.length; rest += 1) {
          cancelledItems[rest] = { ...cancelledItems[rest], step: 'cancelled' };
        }
        update({
          items: cancelledItems,
          status: 'cancelled',
          step: 'cancelled',
          currentStepLabel: 'Clipping annulé.',
          completedAt: nowIso(),
        });
        return;
      }

      const clip = planned[index];
      const item = job.items[index];
      const accentHex = ACCENTS[index % ACCENTS.length];
      const itemDir = path.join(jobDir, item.slug);
      fs.mkdirSync(itemDir, { recursive: true });

      update({
        step: 'rendering',
        items: job.items.map((entry, position) =>
          position === index ? { ...entry, step: 'rendering' } : entry
        ),
        currentStepLabel: `Clip ${index + 1}/${items.length} · rendu vertical 1080×1920`,
      });

      const framing = planFraming(
        { width: media.width, height: media.height },
        framingDetection.mode
      );
      let cropXExpression: string | undefined;
      if (
        framing.mode === 'solo-center' ||
        framing.mode === 'solo-left' ||
        framing.mode === 'solo-right'
      ) {
        try {
          const samples = await sampleSkinCentroids(videoPath, clip.start, clip.end);
          const cropPlan = computeCropKeyframes(samples, {
            sourceWidth: media.width,
            cropWidth: framing.panels[0].crop.w,
          });
          cropXExpression = cropPlan.usedTracking
            ? buildCropXExpression(cropPlan.keyframes)
            : undefined;
          if (index === 0) {
            update({
              warnings: [
                ...job.warnings,
                `Cadrage : ${cropPlan.reason} (${Math.round(cropPlan.confidence * 100)} % de frames exploitables)`,
              ],
            });
          }
        } catch {
          cropXExpression = undefined;
        }
      }

      const words = wordsForRange(cues, clip.start, clip.end);
      const subtitleWords = groupWordsIntoCues(words, clip.start, clip.end);
      const subAudit = subtitleAudit(subtitleWords);
      const musicPath = pickMusic(index);
      const musicName = musicPath ? path.basename(musicPath) : 'aucune';
      const hook = clip.hookLines.join(' ');

      const rendered = await renderClip({
        sourcePath: videoPath,
        outDir: itemDir,
        slug: item.slug,
        start: clip.start,
        end: clip.end,
        framing,
        cues: subtitleWords,
        hookLines: clip.hookLines.map((line) => censorForModeration(line)),
        accentHex,
        credit: source.channel ? `EXTRAIT · ${source.channel.toUpperCase()}` : 'EXTRAIT',
        cta: 'ÉPISODE COMPLET EN DESCRIPTION',
        fontsDir: FONTS_DIR,
        musicPath: musicPath || undefined,
        impactPath: pickSfx('impact-boom.mp3'),
        whooshPath: pickSfx('riser.mp3') || pickSfx('zhhh.mp3'),
        cropXExpression,
      });

      const hashtags = ['#extrait', '#interview', '#france'];
      const copy = buildClipCopy({
        hook,
        text: clip.text,
        sourceTitle: source.title,
        channel: source.channel,
        sourceUrl: source.url,
        startSec: clip.start,
        hashtags,
      });

      const quality = auditClipQuality({
        freshness: source.freshness,
        framing,
        durationSec: rendered.durationSec,
        wantsTikTokRewards,
        subtitles: {
          maxWordsPerCue: subAudit.maxWords,
          singleLine: subAudit.singleLine,
          boxesInsideSafeZone: subAudit.boxesInsideSafeZone,
        },
        hook,
        caption: copy.caption,
        hashtags,
        voiceToMusicDb: Math.abs(rendered.voiceToMusicDb),
      });

      update({
        step: 'packaging',
        currentStepLabel: `Clip ${index + 1}/${items.length} · QC et packaging`,
      });

      const captionPath = path.join(itemDir, 'caption.txt');
      fs.writeFileSync(captionPath, `${copy.caption}\n`, 'utf-8');
      const postPath = path.join(itemDir, 'post.md');
      fs.writeFileSync(
        postPath,
        buildPostMarkdown({
          title: clip.title,
          hook,
          caption: copy.caption,
          hashtags,
          source,
          startSec: clip.start,
          durationSec: rendered.durationSec,
          musicName,
          quality,
          framing,
        }),
        'utf-8'
      );
      const qualityPath = path.join(itemDir, 'quality.json');
      fs.writeFileSync(
        qualityPath,
        JSON.stringify({ ...quality, render: { ...rendered, description: describeRender(rendered) } }, null, 2),
        'utf-8'
      );

      const projectId = registerClipProject({
        slug: item.slug,
        title: clip.title,
        hook,
        caption: copy.caption,
        hashtags,
        source,
        startSec: clip.start,
        durationSec: rendered.durationSec,
        socialPath: rendered.socialPath,
        outputName: `${item.slug}_v1.mp4`,
        words,
        framing,
        musicName,
      });

      const baseUrl = `/storage/clips/${jobId}/${item.slug}`;
      const nextItem: ClipItemRecord = {
        ...item,
        step: quality.passed ? 'done' : 'error',
        framingMode: framing.mode,
        outputUrl: `${baseUrl}/social.mp4`,
        coverUrl: `${baseUrl}/cover.jpg`,
        captionUrl: `${baseUrl}/caption.txt`,
        postUrl: `${baseUrl}/post.md`,
        projectId,
        quality,
        error: quality.passed ? undefined : quality.issues.join(' · '),
      };

      const nextItems = job.items.map((entry, position) =>
        position === index ? nextItem : entry
      );
      job = saveClipJob({
        ...job,
        items: nextItems,
        completedCount: nextItems.filter((entry) => entry.step === 'done').length,
        failedCount: nextItems.filter((entry) => entry.step === 'error').length,
      });
    }

    const completedCount = job.items.filter((item) => item.step === 'done').length;
    const failedCount = job.items.filter((item) => item.step === 'error').length;
    update({
      status: failedCount === 0 ? 'completed' : completedCount > 0 ? 'partial' : 'failed',
      step: 'done',
      completedCount,
      failedCount,
      currentStepLabel:
        failedCount === 0
          ? `${completedCount} clip(s) prêt(s) à publier`
          : `${completedCount} prêt(s) · ${failedCount} à revoir`,
      completedAt: nowIso(),
    });
  } catch (err) {
    update({
      status: 'failed',
      step: 'error',
      error: err instanceof Error ? err.message : 'Erreur inconnue pendant le clipping.',
      currentStepLabel: 'Échec du clipping',
      completedAt: nowIso(),
    });
  }
}

export async function startClipJob(request: StartClipJobRequest): Promise<ClipJobRecord> {
  ensureDirs();
  if (!resolveLocalSource(request.url)) assertPublicUrl(request.url);
  const jobId = `clip-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const job = saveClipJob({
    id: jobId,
    status: 'running',
    step: 'queued',
    currentStepLabel: 'Mise en file du clipping…',
    source: null,
    framingRequest: request.framingMode || 'auto',
    wantsTikTokRewards: request.wantsTikTokRewards !== false,
    platforms: request.platforms || ['youtube', 'tiktok', 'instagram'],
    accentHex: ACCENTS[0],
    totalCount: 0,
    completedCount: 0,
    failedCount: 0,
    items: [],
    warnings: [],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  });

  void runClipPipeline(jobId, request);
  return job;
}

/** Petit utilitaire pour les tests et l'UI : résumé d'une source fraîche. */
export function freshnessBadge(freshness: FreshnessReport): {
  tone: 'green' | 'amber' | 'red' | 'gray';
  label: string;
} {
  if (freshness.level === 'fresh') return { tone: 'green', label: freshness.label };
  if (freshness.level === 'warm') return { tone: 'amber', label: freshness.label };
  if (freshness.level === 'stale') return { tone: 'red', label: freshness.label };
  return { tone: 'gray', label: freshness.label };
}

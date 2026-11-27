import fs from 'node:fs';
import path from 'node:path';
import { LOOK_PRESETS } from '../data/shortSpec';
import {
  buildTimedProjectFromBeatAudios,
  computeStaggeredScheduleSlots,
  parseBulkTopicsInput,
  resolveBeatLayout,
  sanitizeScriptText,
} from '../engine/batchShortBuilder';
import { auditShortQuality } from '../engine/shortQualityChecklist';
import {
  computeCompositeViralScore,
  normalizeSlug,
} from '../engine/topicCsv';
import {
  readTopicsCsv,
  updateTopicStatus,
} from '../engine/topicResearchService';
import type {
  BatchAutoScheduleConfig,
  BatchJobItem,
  BatchJobRecord,
  StartBatchRequest,
} from '../types/batch';
import type { ShortProject, WhisperWord } from '../types/studio';
import {
  generateBatchTopicsWithGemini,
  generateScriptForBatchItem,
} from './batchGeminiPlanner';
import { renderDynamicProjectToMp4 } from './batchRenderer';
import { generateAiSocialCopy } from './socialPublisher';
import { createScheduledPostsForProject } from './socialRouter';
import {
  PROJECTS_DIR,
  ROOT_DIR,
  STORAGE_DIR,
  getAllProjects,
  saveProject,
} from './storageManager';
import { triggerAutoSyncInBackground } from './syncManager';
import { synthesizeVoiceoverByBeats, synthesizeVoiceoverUnified } from './voiceEngineService';

export { generateScriptForBatchItem };
export const BATCH_JOBS_DIR = path.join(STORAGE_DIR, 'batch-jobs');

const activeCancelledBatchIds = new Set<string>();

function ensureBatchDir() {
  if (!fs.existsSync(BATCH_JOBS_DIR)) {
    fs.mkdirSync(BATCH_JOBS_DIR, { recursive: true });
  }
}

export function saveBatchJob(job: BatchJobRecord): BatchJobRecord {
  ensureBatchDir();
  const next: BatchJobRecord = {
    ...job,
    updatedAt: new Date().toISOString(),
  };
  fs.writeFileSync(
    path.join(BATCH_JOBS_DIR, `${next.id}.json`),
    JSON.stringify(next, null, 2),
    'utf-8'
  );
  return next;
}

export function getBatchJob(batchId: string): BatchJobRecord | null {
  ensureBatchDir();
  const safeId = path.basename(batchId);
  const p = path.join(BATCH_JOBS_DIR, `${safeId}.json`);
  if (!fs.existsSync(p)) return null;
  try {
    return JSON.parse(fs.readFileSync(p, 'utf-8')) as BatchJobRecord;
  } catch {
    return null;
  }
}

export function listBatchJobs(): BatchJobRecord[] {
  ensureBatchDir();
  const files = fs.readdirSync(BATCH_JOBS_DIR).filter((f) => f.endsWith('.json'));
  const jobs: BatchJobRecord[] = [];
  for (const file of files) {
    try {
      const parsed = JSON.parse(
        fs.readFileSync(path.join(BATCH_JOBS_DIR, file), 'utf-8')
      ) as BatchJobRecord;
      jobs.push(parsed);
    } catch {
      // ignore corrupted file
    }
  }
  return jobs.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

export function deleteBatchJob(batchId: string): boolean {
  ensureBatchDir();
  const safeId = path.basename(batchId);
  const job = getBatchJob(safeId);
  if (!job) return false;
  if (job.status === 'running') {
    throw new Error('Annulez ce lot avant de le supprimer.');
  }
  const p = path.join(BATCH_JOBS_DIR, `${safeId}.json`);
  if (fs.existsSync(p)) {
    fs.unlinkSync(p);
  }
  activeCancelledBatchIds.delete(safeId);
  return true;
}

export async function synthesizeVoiceoverForProject(params: {
  projectDir: string;
  fullText: string;
  speed: number;
  voiceFilename?: string;
}): Promise<{
  providerUsed?: string;
  voiceUsed?: string;
  voiceMp3Path?: string;
  audioTrackUrl?: string;
  words: WhisperWord[];
  durationSec: number;
}> {
  return synthesizeVoiceoverUnified(params);
}

function buildUniqueProjectIdentifiers(baseTitle: string, existingProjects: ShortProject[]) {
  const existingSlugs = new Set(existingProjects.map((p) => p.slug));
  const existingIds = new Set(existingProjects.map((p) => p.id));

  let baseSlug = normalizeSlug(baseTitle).slice(0, 40) || `short-${Date.now()}`;
  if (baseSlug.length < 3) baseSlug = `short-${Date.now()}`;

  let slug = baseSlug;
  let n = 2;
  while (existingSlugs.has(slug) || existingIds.has(`proj-${slug}`)) {
    slug = `${baseSlug.slice(0, 35)}-${n}`;
    n += 1;
  }

  return {
    id: `proj-${slug}`,
    slug,
  };
}

async function runBatchPipeline(
  batchId: string,
  options: {
    lookId: StartBatchRequest['lookId'];
    musicTrack: StartBatchRequest['musicTrack'];
    speed: number;
    renderMp4: boolean;
    autoSchedule?: BatchAutoScheduleConfig;
  },
  port: number
) {
  let job = getBatchJob(batchId);
  if (!job) return;

  const scheduleSlots =
    options.autoSchedule?.enabled && options.autoSchedule.platforms.length > 0
      ? computeStaggeredScheduleSlots(
          job.items.length,
          options.autoSchedule.startAtIso,
          options.autoSchedule.intervalHours
        )
      : [];

  const lookPreset = LOOK_PRESETS[options.lookId] || LOOK_PRESETS.papier;
  const batchCooldownIds = new Set<string>();

  for (let i = 0; i < job.items.length; i++) {
    if (job.items[i].step === 'done') {
      continue;
    }

    if (activeCancelledBatchIds.has(batchId)) {
      for (let k = i; k < job.items.length; k++) {
        if (job.items[k].step === 'done') continue;
        job.items[k] = {
          ...job.items[k],
          step: 'cancelled',
          completedAt: new Date().toISOString(),
        };
      }
      job.status = 'cancelled';
      job.currentStepLabel = 'Lot annulé par l’utilisateur';
      job.completedAt = new Date().toISOString();
      job = saveBatchJob(job);
      return;
    }

    const item = job.items[i];
    try {
      // 1. Scripting strictly via Gemini (isolated per item — zero fallback leakage)
      job.items[i] = {
        ...item,
        step: 'scripting',
        progress: 12,
        error: undefined,
        startedAt: new Date().toISOString(),
      };
      job.currentStepLabel = `Short ${i + 1}/${job.totalCount} · Écriture & storyboard IA`;
      job = saveBatchJob(job);

      const script = await generateScriptForBatchItem({
        ...job.items[i],
        variationIndex: i,
        batchCooldownIds,
      });

      if (activeCancelledBatchIds.has(batchId)) continue;

      // 2. Beat-by-beat Voiceover Synthesis
      job.items[i] = {
        ...job.items[i],
        step: 'voiceover',
        progress: 34,
      };
      job.currentStepLabel = `Short ${i + 1}/${job.totalCount} · Voix FR beat par beat`;
      job = saveBatchJob(job);

      const existing = getAllProjects();
      const { id: projectId, slug } = buildUniqueProjectIdentifiers(item.theme, existing);
      const projectDir = path.join(PROJECTS_DIR, projectId);
      fs.mkdirSync(projectDir, { recursive: true });

      const clampedSpeed = Math.min(1.25, Math.max(0.95, Number(options.speed) || 1.10));
      const voice = await synthesizeVoiceoverByBeats({
        projectDir,
        beats: script.beats.map((b) => ({ id: b.id, spokenLine: b.spokenLine })),
        speed: clampedSpeed,
      });

      const timed = buildTimedProjectFromBeatAudios({
        beatsSpec: script.beats,
        beatWindows: voice.beatWindows,
        words: voice.words,
        totalDurationSec: voice.durationSec,
      });

      const layoutTrack: ShortProject['layoutTrack'] = timed.beats.map((b, bIdx) => ({
        id: `layout-${b.id}`,
        layout: resolveBeatLayout(b, bIdx, timed.beats.length),
        start: b.from,
        end: b.to,
      }));

      const project: ShortProject = {
        id: projectId,
        slug,
        title: sanitizeScriptText(item.theme),
        topicId: item.topicId,
        topicCategory: item.category,
        hookText: script.hookText,
        mode: 'faceless_explainer',
        platform: 'youtube_shorts',
        status: options.renderMp4 ? 'rendering' : 'ready',
        duration: timed.durationSec,
        fps: 25,
        resolution: { width: 1080, height: 1920 },
        audioTrackUrl: voice.audioTrackUrl,
        voiceProvider: voice.providerUsed,
        currentVersion: 'v1',
        versions: [
          {
            version: 'v1',
            createdAt: new Date().toISOString(),
            status: options.renderMp4 ? 'rendering' : 'done',
            duration: timed.durationSec,
            fps: 25,
            notes: `${script.archetypeLabel} · Look ${lookPreset.label}`,
            audioTrackUrl: voice.audioTrackUrl,
          },
        ],
        transcript: voice.words,
        motionTrack: timed.motionTrack,
        layoutTrack,
        sfxTrack: timed.sfxTrack,
        musicTrack: {
          trackName: options.musicTrack || 'upbeat',
          volume: 0.24,
          ducking: true,
        },
        feedbacks: [],
        motionComponents: {},
        contactSheet: [],
        editSpec: {
          lookId: options.lookId,
          speed: clampedSpeed,
          hookText: script.hookText,
          sources: item.sources || '',
          youtubeTitle: script.youtubeTitle,
          caption: script.caption,
          hashtags: script.hashtags,
          beats: timed.beats,
        },
        styleProfile: {
          name: lookPreset.label,
          fontFamily: lookPreset.fontDisplay.replace(/['"]/g, '').split(',')[0] || 'Bricolage Grotesque',
          accentColor: lookPreset.accent,
          textColor: lookPreset.ink,
          cardBg: lookPreset.sheet,
          captionsPosition: 'bottom',
          visualBeatsTarget: timed.beats.length,
        },
      };

      const qualityAudit = auditShortQuality(project);
      if (!qualityAudit.passed) {
        console.warn(`[quality-gate] ${project.slug}: ${qualityAudit.issues.join(' | ')}`);
      }
      saveProject(project);

      if (item.topicId) {
        try {
          updateTopicStatus(ROOT_DIR, item.topicId, 'Produit');
        } catch {
          // non-fatal if CSV row changed
        }
      }

      job.items[i] = {
        ...job.items[i],
        projectId: project.id,
        projectSlug: project.slug,
        version: 'v1',
        duration: timed.durationSec,
        beatsCount: timed.beats.length,
        progress: 50,
      };
      job = saveBatchJob(job);

      // 3. Render real 1080x1920 MP4
      if (options.renderMp4) {
        if (activeCancelledBatchIds.has(batchId)) continue;
        job.items[i] = {
          ...job.items[i],
          step: 'rendering',
          progress: 55,
        };
        job.currentStepLabel = `Short ${i + 1}/${job.totalCount} · Rendu MP4 1080×1920`;
        job = saveBatchJob(job);

        const rendered = await renderDynamicProjectToMp4({
          project,
          version: 'v1',
          lookId: options.lookId,
          port,
          voiceMp3Path: voice.voiceMp3Path,
          onProgress: (renderPct) => {
            const latest = getBatchJob(batchId);
            if (!latest) return;
            latest.items[i] = {
              ...latest.items[i],
              progress: Math.min(92, 52 + Math.round(renderPct * 0.4)),
            };
            saveBatchJob(latest);
          },
        });

        project.status = 'ready';
        project.duration = rendered.duration;
        project.versions[0] = {
          ...project.versions[0],
          status: 'done',
          duration: rendered.duration,
          outputMp4: rendered.outputMp4Url,
          contactSheetUrl: rendered.contactSheetUrl,
        };
        saveProject(project);

        job.items[i] = {
          ...job.items[i],
          duration: rendered.duration,
          outputMp4Url: rendered.outputMp4Url,
          thumbnailUrl: rendered.thumbnailUrl,
          progress: 92,
        };
        job = saveBatchJob(job);
      }

      // 4. Optional Auto-Schedule
      if (options.autoSchedule?.enabled && options.autoSchedule.platforms.length > 0 && scheduleSlots[i]) {
        job.items[i] = {
          ...job.items[i],
          step: 'scheduling',
          progress: 95,
        };
        job.currentStepLabel = `Short ${i + 1}/${job.totalCount} · Planification sociale`;
        job = saveBatchJob(job);

        const copy = await generateAiSocialCopy(project);
        const scheduledResult = await createScheduledPostsForProject({
          projectId: project.id,
          version: 'v1',
          platforms: options.autoSchedule.platforms,
          scheduledAt: scheduleSlots[i],
          youtubeTitle: copy.youtubeTitle || script.youtubeTitle,
          youtubeDescription: copy.youtubeDescription,
          caption: copy.caption || script.caption,
          tiktokCaption: copy.tiktokCaption,
          hashtags: copy.hashtags || script.hashtags,
          coverTimestampSec: copy.coverTimestampSec,
          privacy: options.autoSchedule.privacy || 'public',
        });

        job.items[i] = {
          ...job.items[i],
          scheduledCount: scheduledResult.jobs.length,
          scheduledAt: scheduleSlots[i],
        };
      }

      job.items[i] = {
        ...job.items[i],
        step: 'done',
        progress: 100,
        completedAt: new Date().toISOString(),
      };
      job.completedCount = job.items.filter((it) => it.step === 'done').length;
      job.failedCount = job.items.filter((it) => it.step === 'error').length;
      job = saveBatchJob(job);
      triggerAutoSyncInBackground(project.id);
    } catch (err) {
      job.items[i] = {
        ...job.items[i],
        step: 'error',
        error: err instanceof Error ? err.message : 'Erreur inconnue pendant la génération',
        completedAt: new Date().toISOString(),
      };
      job.completedCount = job.items.filter((it) => it.step === 'done').length;
      job.failedCount = job.items.filter((it) => it.step === 'error').length;
      job = saveBatchJob(job);
    }
  }

  job.completedCount = job.items.filter((it) => it.step === 'done').length;
  job.failedCount = job.items.filter((it) => it.step === 'error').length;
  job.status =
    job.failedCount === 0
      ? 'completed'
      : job.completedCount > 0
        ? 'partial'
        : 'failed';
  job.currentStepLabel =
    job.status === 'completed'
      ? `Lot terminé · ${job.completedCount}/${job.totalCount} vidéos prêtes`
      : `Lot terminé avec ${job.failedCount} erreur(s)`;
  job.completedAt = new Date().toISOString();
  saveBatchJob(job);
}

export async function startBatchJob(
  req: StartBatchRequest,
  port: number
): Promise<BatchJobRecord> {
  ensureBatchDir();

  let selectedItems: Array<{
    topicId?: string;
    category: string;
    theme: string;
    angle?: string;
    hookHint?: string;
    sources?: string;
  }> = [];

  if (req.sourceMode === 'custom') {
    const parsed = parseBulkTopicsInput((req.customTopics || []).join('\n'), 12);
    if (parsed.length === 0) {
      throw new Error('Ajoutez au moins un sujet de vidéo (1 par ligne).');
    }
    selectedItems = parsed.map((p) => ({
      category: p.category,
      theme: p.theme,
      angle: p.angle,
    }));
  } else if (req.sourceMode === 'csv') {
    const { rows } = readTopicsCsv(ROOT_DIR);
    if (req.topicIds && req.topicIds.length > 0) {
      const idSet = new Set(req.topicIds);
      selectedItems = rows
        .filter((r) => idSet.has(r.id))
        .map((r) => ({
          topicId: r.id,
          category: r.categorie,
          theme: r.theme,
          angle: r.angle_viral_fr,
          hookHint: r.hook_propose,
          sources: r.sources,
        }));
    } else {
      const limit = Math.max(1, Math.min(10, req.count || 3));
      const pool = [...rows]
        .filter((r) => r.statut !== 'Produit')
        .sort((a, b) => {
          if (a.statut === 'Retenu (Choix IA)' && b.statut !== 'Retenu (Choix IA)') return -1;
          if (b.statut === 'Retenu (Choix IA)' && a.statut !== 'Retenu (Choix IA)') return 1;
          return computeCompositeViralScore(b) - computeCompositeViralScore(a);
        });
      selectedItems = pool.slice(0, limit).map((r) => ({
        topicId: r.id,
        category: r.categorie,
        theme: r.theme,
        angle: r.angle_viral_fr,
        hookHint: r.hook_propose,
        sources: r.sources,
      }));
    }
    if (selectedItems.length === 0) {
      throw new Error('Aucun sujet disponible dans le CSV. Utilisez Recherche IA ou Liste personnalisée.');
    }
  } else {
    selectedItems = await generateBatchTopicsWithGemini(req.count || 3, req.focus);
  }

  const batchId = `batch-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`;
  const nowIso = new Date().toISOString();

  const items: BatchJobItem[] = selectedItems.map((src, idx) => ({
    index: idx + 1,
    topicId: src.topicId,
    category: src.category,
    theme: src.theme,
    angle: src.angle,
    hookHint: src.hookHint,
    sources: src.sources,
    step: 'queued',
    progress: 0,
  }));

  const clampedSpeed = Math.min(1.25, Math.max(0.95, Number(req.speed) || 1.10));
  const lookId = req.lookId || 'papier';
  const musicTrack = req.musicTrack || 'upbeat';
  const renderMp4 = req.renderMp4 !== false;

  const job = saveBatchJob({
    id: batchId,
    status: 'running',
    sourceMode: req.sourceMode,
    lookId,
    musicTrack,
    speed: clampedSpeed,
    renderMp4,
    autoSchedule: req.autoSchedule,
    currentStepLabel: `Initialisation du lot (${items.length} vidéos)...`,
    totalCount: items.length,
    completedCount: 0,
    failedCount: 0,
    items,
    createdAt: nowIso,
    updatedAt: nowIso,
  });

  void runBatchPipeline(
    batchId,
    { lookId, musicTrack, speed: clampedSpeed, renderMp4, autoSchedule: req.autoSchedule },
    port
  );
  return job;
}

export function retryBatchJob(batchId: string, port: number): BatchJobRecord {
  const job = getBatchJob(batchId);
  if (!job) {
    throw new Error(`Lot "${batchId}" introuvable.`);
  }
  if (job.status === 'running') {
    throw new Error('Ce lot est déjà en cours de production.');
  }

  const hasRetryableItems = job.items.some((it) => it.step !== 'done');
  if (!hasRetryableItems) {
    throw new Error('Toutes les vidéos de ce lot sont déjà terminées.');
  }

  activeCancelledBatchIds.delete(job.id);

  const resetItems: BatchJobItem[] = job.items.map((it) =>
    it.step === 'done'
      ? it
      : {
          ...it,
          step: 'queued',
          progress: 0,
          error: undefined,
          completedAt: undefined,
        }
  );

  const pendingCount = resetItems.filter((it) => it.step !== 'done').length;
  const updated = saveBatchJob({
    ...job,
    status: 'running',
    failedCount: 0,
    completedCount: resetItems.filter((it) => it.step === 'done').length,
    completedAt: undefined,
    currentStepLabel: `Relance du lot (${pendingCount} vidéo${pendingCount > 1 ? 's' : ''} restante${pendingCount > 1 ? 's' : ''})...`,
    items: resetItems,
  });

  void runBatchPipeline(
    updated.id,
    {
      lookId: updated.lookId,
      musicTrack: updated.musicTrack,
      speed: updated.speed,
      renderMp4: updated.renderMp4,
      autoSchedule: updated.autoSchedule,
    },
    port
  );

  return updated;
}

export function cancelBatchJob(batchId: string): BatchJobRecord {
  const job = getBatchJob(batchId);
  if (!job) {
    throw new Error(`Lot "${batchId}" introuvable.`);
  }
  activeCancelledBatchIds.add(batchId);
  return job;
}

export async function bulkScheduleBatchJob(
  batchId: string,
  config: Omit<BatchAutoScheduleConfig, 'enabled'>
): Promise<{ batch: BatchJobRecord; scheduledJobsCount: number }> {
  const job = getBatchJob(batchId);
  if (!job) {
    throw new Error(`Lot "${batchId}" introuvable.`);
  }
  const doneItems = job.items.filter((it) => it.step === 'done' && it.projectId);
  if (doneItems.length === 0) {
    throw new Error('Aucune vidéo terminée à programmer dans ce lot.');
  }
  const slots = computeStaggeredScheduleSlots(
    doneItems.length,
    config.startAtIso,
    config.intervalHours
  );

  let scheduledJobsCount = 0;
  for (let i = 0; i < doneItems.length; i++) {
    const item = doneItems[i];
    if (!item.projectId) continue;
    const result = await createScheduledPostsForProject({
      projectId: item.projectId,
      version: item.version || 'v1',
      platforms: config.platforms,
      scheduledAt: slots[i],
      privacy: config.privacy || 'public',
    });
    scheduledJobsCount += result.jobs.length;
    const idxInAll = job.items.findIndex((x) => x.index === item.index);
    if (idxInAll !== -1) {
      job.items[idxInAll] = {
        ...job.items[idxInAll],
        scheduledCount: (job.items[idxInAll].scheduledCount || 0) + result.jobs.length,
        scheduledAt: slots[i],
      };
    }
  }

  const saved = saveBatchJob(job);
  return { batch: saved, scheduledJobsCount };
}

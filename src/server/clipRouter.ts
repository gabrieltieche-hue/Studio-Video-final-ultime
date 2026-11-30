import fs from 'node:fs';
import path from 'node:path';
import express, { type Request, type Response } from 'express';
import type { ClipFramingRequest } from '../engine/clipFraming';
import type { SocialPlatform } from '../types/social';
import {
  CLIP_SOURCES_DIR,
  cancelClipJob,
  deleteClipJob,
  getClipJob,
  listClipJobs,
  probeClipSource,
  startClipJob,
} from './clipService';

const FRAMING: ClipFramingRequest[] = [
  'auto',
  'solo-center',
  'solo-left',
  'solo-right',
  'duo-stack',
  'vertical',
];

function safeUploadId(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 80);
}

const VIDEO_EXTENSIONS = new Set(['.mp4', '.mov', '.mkv', '.webm']);

export function createClipRouter(): express.Router {
  const router = express.Router();

  router.get('/api/clip/jobs', (_req: Request, res: Response) => {
    res.json({ jobs: listClipJobs() });
  });

  router.get('/api/clip/jobs/:id', (req: Request, res: Response) => {
    const job = getClipJob(req.params.id);
    if (!job) {
      res.status(404).json({ error: 'Clipping introuvable.' });
      return;
    }
    res.json({ job });
  });

  // Import d'un fichier quand YouTube bloque l'IP du serveur (bot check).
  router.post(
    '/api/clip/upload',
    express.raw({ type: 'application/octet-stream', limit: '400mb' }),
    async (req: Request, res: Response) => {
      try {
        const buffer = req.body;
        if (!Buffer.isBuffer(buffer) || buffer.length < 1024) {
          res.status(400).json({ error: 'Fichier vide ou illisible.' });
          return;
        }
        const original = String(req.query.name || 'source.mp4');
        const extension = path.extname(original).toLowerCase() || '.mp4';
        if (!VIDEO_EXTENSIONS.has(extension)) {
          res.status(400).json({ error: 'Formats acceptés : MP4, MOV, MKV, WebM.' });
          return;
        }
        fs.mkdirSync(CLIP_SOURCES_DIR, { recursive: true });
        const id = safeUploadId(`local-${Date.now()}`);
        const target = path.join(CLIP_SOURCES_DIR, `${id}${extension}`);
        fs.writeFileSync(target, buffer);
        const title = path.basename(original, extension).replace(/[_-]+/g, ' ').trim();
        fs.writeFileSync(
          path.join(CLIP_SOURCES_DIR, `${id}.meta.json`),
          JSON.stringify({ title: title || 'Fichier importé' }, null, 2),
          'utf-8'
        );
        const source = await probeClipSource(`local:${id}`);
        res.json({ source });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Import impossible.',
        });
      }
    }
  );

  // Sous-titres VTT/SRT optionnels pour un fichier importé.
  router.post(
    '/api/clip/upload-subtitles',
    express.text({ type: ['text/vtt', 'text/plain', 'application/octet-stream'], limit: '20mb' }),
    (req: Request, res: Response) => {
      try {
        const id = safeUploadId(String(req.query.video || ''));
        const raw = typeof req.body === 'string' ? req.body : '';
        if (!id || !raw.includes('-->')) {
          res.status(400).json({ error: 'Sous-titres VTT/SRT invalides.' });
          return;
        }
        fs.mkdirSync(CLIP_SOURCES_DIR, { recursive: true });
        fs.writeFileSync(path.join(CLIP_SOURCES_DIR, `${id}.fr.vtt`), raw, 'utf-8');
        res.json({ success: true, video: id });
      } catch (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : 'Import des sous-titres impossible.',
        });
      }
    }
  );

  router.post('/api/clip/probe', async (req: Request, res: Response) => {
    try {
      const url = String((req.body || {}).url || '').trim();
      if (!url) {
        res.status(400).json({ error: 'Colle un lien vidéo.' });
        return;
      }
      const source = await probeClipSource(url);
      res.json({ source });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Impossible de lire cette source.',
      });
    }
  });

  router.post('/api/clip/start', async (req: Request, res: Response) => {
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const url = String(body.url || '').trim();
      if (!url) {
        res.status(400).json({ error: 'Colle un lien vidéo.' });
        return;
      }
      const framingMode = FRAMING.includes(body.framingMode as ClipFramingRequest)
        ? (body.framingMode as ClipFramingRequest)
        : 'auto';
      const platforms = (Array.isArray(body.platforms) ? body.platforms : [])
        .filter(
          (platform): platform is SocialPlatform =>
            platform === 'youtube' || platform === 'instagram' || platform === 'tiktok'
        );

      const job = await startClipJob({
        url,
        count: Math.max(1, Math.min(8, Number(body.count) || 3)),
        wantsTikTokRewards: body.wantsTikTokRewards !== false,
        framingMode,
        platforms: platforms.length > 0 ? platforms : ['youtube', 'tiktok', 'instagram'],
        minDurationSec: Number(body.minDurationSec) || undefined,
      });
      res.json({ job });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Impossible de lancer le clipping.',
      });
    }
  });

  router.post('/api/clip/jobs/:id/cancel', (req: Request, res: Response) => {
    try {
      res.json({ job: cancelClipJob(req.params.id) });
    } catch (err) {
      res.status(404).json({
        error: err instanceof Error ? err.message : 'Clipping introuvable.',
      });
    }
  });

  router.delete('/api/clip/jobs/:id', (req: Request, res: Response) => {
    try {
      const deleted = deleteClipJob(req.params.id);
      if (!deleted) {
        res.status(404).json({ error: 'Clipping introuvable.' });
        return;
      }
      res.json({ success: true });
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Impossible de supprimer ce clipping.',
      });
    }
  });

  return router;
}

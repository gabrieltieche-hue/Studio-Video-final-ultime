import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BatchJobRecord } from '../types/batch';

const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'studio-batch-test-'));
process.env.STORAGE_DIR = path.join(tempRoot, 'storage');

const storage = await import('./storageManager');
storage.initStorage();
const batchService = await import('./batchService');

function makeJob(overrides: Partial<BatchJobRecord> = {}): BatchJobRecord {
  const now = new Date().toISOString();
  return {
    id: `batch-test-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
    status: 'failed',
    sourceMode: 'csv',
    lookId: 'papier',
    musicTrack: 'chill',
    speed: 1.1,
    renderMp4: false,
    currentStepLabel: 'Lot terminé avec 1 erreur(s)',
    totalCount: 2,
    completedCount: 1,
    failedCount: 1,
    items: [
      {
        index: 1,
        topicId: 'SH-001',
        theme: 'Sujet réussi',
        category: 'Tech',
        step: 'done',
        progress: 100,
        projectId: 'proj-ok',
      },
      {
        index: 2,
        topicId: 'SH-002',
        theme: 'Sujet échoué',
        category: 'IA',
        step: 'error',
        progress: 12,
        error: 'Erreur temporaire',
      },
    ],
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

test('batch job save, get, list, and delete lifecycle works cleanly', () => {
  const job = makeJob({ id: 'batch-lifecycle-1', status: 'completed', failedCount: 0, completedCount: 2 });
  job.items[1] = { ...job.items[1], step: 'done', progress: 100, error: undefined };

  batchService.saveBatchJob(job);
  const loaded = batchService.getBatchJob(job.id);
  assert.ok(loaded);
  assert.equal(loaded?.id, job.id);
  assert.equal(batchService.listBatchJobs().some((j) => j.id === job.id), true);

  const deleted = batchService.deleteBatchJob(job.id);
  assert.equal(deleted, true);
  assert.equal(batchService.getBatchJob(job.id), null);
  assert.equal(batchService.deleteBatchJob(job.id), false);
});

test('deleteBatchJob refuses to delete a running batch job', () => {
  const runningJob = makeJob({ id: 'batch-running-guard', status: 'running' });
  batchService.saveBatchJob(runningJob);

  assert.throws(
    () => batchService.deleteBatchJob(runningJob.id),
    /Annulez ce lot avant de le supprimer/
  );

  // Mark cancelled then delete cleanly
  batchService.saveBatchJob({ ...runningJob, status: 'cancelled' });
  assert.equal(batchService.deleteBatchJob(runningJob.id), true);
});

test('retryBatchJob validates completed jobs and non-existent jobs', () => {
  assert.throws(() => batchService.retryBatchJob('batch-missing', 3000), /introuvable/);

  const doneJob = makeJob({
    id: 'batch-all-done',
    status: 'completed',
    completedCount: 1,
    failedCount: 0,
    items: [
      {
        index: 1,
        topicId: 'SH-001',
        theme: 'Déjà fini',
        category: 'Tech',
        step: 'done',
        progress: 100,
      },
    ],
  });
  batchService.saveBatchJob(doneJob);

  assert.throws(() => batchService.retryBatchJob(doneJob.id, 3000), /déjà terminées/);
  batchService.deleteBatchJob(doneJob.id);
});

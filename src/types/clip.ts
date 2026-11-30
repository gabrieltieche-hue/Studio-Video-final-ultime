import type { ClipFramingMode, ClipFramingRequest } from '../engine/clipFraming';
import type { ClipQualityReport } from '../engine/clipQuality';
import type { FreshnessReport } from '../engine/clipRules';
import type { SocialPlatform } from './social';

export type ClipJobStatus = 'running' | 'completed' | 'partial' | 'failed' | 'cancelled';

export type ClipJobStep =
  | 'queued'
  | 'probing'
  | 'downloading'
  | 'transcribing'
  | 'planning'
  | 'rendering'
  | 'packaging'
  | 'done'
  | 'error'
  | 'cancelled';

export type ClipItemStep = 'queued' | 'rendering' | 'packaging' | 'done' | 'error' | 'cancelled';

export interface ClipSourceInfo {
  url: string;
  id?: string;
  title: string;
  channel?: string;
  durationSec: number;
  uploadDate?: string;
  viewCount?: number;
  thumbnailUrl?: string;
  isLocal: boolean;
  freshness: FreshnessReport;
}

export interface ClipItemRecord {
  index: number;
  slug: string;
  title: string;
  hook: string;
  start: number;
  end: number;
  duration: number;
  step: ClipItemStep;
  score?: number;
  reasons?: string[];
  framingMode?: ClipFramingMode;
  outputUrl?: string;
  coverUrl?: string;
  captionUrl?: string;
  postUrl?: string;
  projectId?: string;
  quality?: ClipQualityReport;
  error?: string;
}

export interface ClipJobRecord {
  id: string;
  status: ClipJobStatus;
  step: ClipJobStep;
  currentStepLabel: string;
  source: ClipSourceInfo | null;
  framingRequest: ClipFramingRequest;
  wantsTikTokRewards: boolean;
  platforms: SocialPlatform[];
  accentHex: string;
  totalCount: number;
  completedCount: number;
  failedCount: number;
  items: ClipItemRecord[];
  warnings: string[];
  error?: string;
  createdAt: string;
  updatedAt: string;
  completedAt?: string;
}

export interface StartClipJobRequest {
  url: string;
  count?: number;
  wantsTikTokRewards?: boolean;
  framingMode?: ClipFramingRequest;
  platforms?: SocialPlatform[];
  minDurationSec?: number;
}

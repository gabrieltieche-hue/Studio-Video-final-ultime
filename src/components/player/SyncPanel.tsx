import React from 'react';
import { Cloud, Loader2, RefreshCw, Settings2 } from 'lucide-react';

export interface SyncStatusState {
  githubRepo: string;
  githubConnected: boolean;
  githubTokenMasked: string | null;
  railwayUrl: string;
  railwayConnected: boolean;
  autoSync: boolean;
  lastSyncAt?: string;
  lastSyncSummary?: string;
}

export interface RailwayProbeState {
  railwayUrl: string;
  reachable: boolean;
  syncReady: boolean;
  remoteVersion?: string;
  error?: string;
  hint?: string;
}

interface SyncPanelProps {
  syncStatus: SyncStatusState | null;
  syncing: boolean;
  testingRailway: boolean;
  railwayProbe: RailwayProbeState | null;
  syncMsg: string | null;
  syncErr: string | null;
  showSyncSettings: boolean;
  railwayInput: string;
  githubRepoInput: string;
  githubTokenInput: string;
  onToggleSettings: () => void;
  onSyncNow: () => Promise<void>;
  onChangeRailwayInput: (val: string) => void;
  onChangeGithubRepoInput: (val: string) => void;
  onChangeGithubTokenInput: (val: string) => void;
  onTestRailway: () => Promise<unknown>;
  onPullRailway: () => Promise<void>;
  onSaveSettings: (e: React.FormEvent) => Promise<void>;
}

export const SyncPanel: React.FC<SyncPanelProps> = ({
  syncStatus,
  syncing,
  testingRailway,
  railwayProbe,
  syncMsg,
  syncErr,
  showSyncSettings,
  railwayInput,
  githubRepoInput,
  githubTokenInput,
  onToggleSettings,
  onSyncNow,
  onChangeRailwayInput,
  onChangeGithubRepoInput,
  onChangeGithubTokenInput,
  onTestRailway,
  onPullRailway,
  onSaveSettings,
}) => {
  return (
    <section
      data-testid="sync-panel"
      aria-label="Synchronisation GitHub et Railway"
      className="bg-[#FCFBF8] border border-[#E3DED3] rounded-2xl p-4 sm:p-5 space-y-3 shadow-xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold text-[#14161B]">
            <Cloud className="w-4 h-4 text-[#258EFF] shrink-0" aria-hidden="true" />
            <span>Synchronisation Studio · GitHub · Railway</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap text-[11px]">
            <span
              className={`px-2 py-0.5 rounded font-semibold whitespace-nowrap ${
                syncStatus?.githubConnected
                  ? 'bg-[#059669]/12 text-[#047857]'
                  : 'bg-[#EAE7DF] text-[#5C5F68]'
              }`}
            >
              GitHub :{' '}
              {syncStatus?.githubConnected
                ? syncStatus.githubRepo || 'Connecté'
                : 'À configurer'}
            </span>
            <span
              className={`px-2 py-0.5 rounded font-semibold whitespace-nowrap ${
                syncStatus?.railwayConnected
                  ? 'bg-[#258EFF]/12 text-[#1D4ED8]'
                  : 'bg-[#EAE7DF] text-[#5C5F68]'
              }`}
            >
              Railway : {syncStatus?.railwayConnected ? 'Connecté' : 'Optionnel'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0 flex-wrap">
          <button
            type="button"
            onClick={onToggleSettings}
            aria-expanded={showSyncSettings}
            className="h-9 px-3 rounded-xl border border-[#E3DED3] bg-white hover:border-[#14161B] text-xs font-semibold text-[#14161B] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Settings2 className="w-3.5 h-3.5" aria-hidden="true" />
            Configurer
          </button>

          <button
            type="button"
            data-testid="sync-now-btn"
            disabled={syncing}
            onClick={() => void onSyncNow()}
            className="h-9 px-3.5 rounded-xl bg-[#14161B] hover:bg-[#258EFF] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
          >
            {syncing ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            Synchroniser tout
          </button>
        </div>
      </div>

      {syncStatus?.lastSyncSummary && !syncMsg && !syncErr && (
        <p className="text-[11px] text-[#5C5F68] truncate">
          Dernière synchro : {syncStatus.lastSyncSummary}
        </p>
      )}

      {(syncMsg || syncErr) && (
        <div
          role="status"
          className={`px-3 py-2 rounded-xl text-xs font-semibold ${
            syncErr ? 'bg-[#DC2626]/10 text-[#DC2626]' : 'bg-[#059669]/10 text-[#047857]'
          }`}
        >
          {syncErr || syncMsg}
        </div>
      )}

      {showSyncSettings && (
        <form
          onSubmit={(e) => void onSaveSettings(e)}
          className="pt-3 border-t border-[#E3DED3] space-y-2.5 text-xs"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label
                htmlFor="sync-railway-url"
                className="block text-[11px] font-semibold text-[#5C5F68]"
              >
                URL publique Railway (pour envoi direct des vidéos)
              </label>
              <input
                id="sync-railway-url"
                type="url"
                value={railwayInput}
                onChange={(e) => onChangeRailwayInput(e.target.value)}
                placeholder="https://studio-video-....up.railway.app"
                className="w-full h-9 px-2.5 rounded-lg border border-[#E3DED3] bg-white font-mono text-[11px] text-[#14161B]"
              />
            </div>

            <div className="space-y-1">
              <label
                htmlFor="sync-github-repo"
                className="block text-[11px] font-semibold text-[#5C5F68]"
              >
                Dépôt GitHub (proprietaire/repo)
              </label>
              <input
                id="sync-github-repo"
                type="text"
                value={githubRepoInput}
                onChange={(e) => onChangeGithubRepoInput(e.target.value)}
                placeholder="gabrieltieche-hue/Studio-Video-final-ultime"
                className="w-full h-9 px-2.5 rounded-lg border border-[#E3DED3] bg-white font-mono text-[11px] text-[#14161B]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label
              htmlFor="sync-github-token"
              className="block text-[11px] font-semibold text-[#5C5F68]"
            >
              Token GitHub (PAT · laissé masqué, laissez vide pour conserver l&apos;actuel)
            </label>
            <input
              id="sync-github-token"
              type="password"
              value={githubTokenInput}
              onChange={(e) => onChangeGithubTokenInput(e.target.value)}
              placeholder={
                syncStatus?.githubTokenMasked
                  ? `Actuel : ${syncStatus.githubTokenMasked}`
                  : 'github_pat_...'
              }
              className="w-full h-9 px-2.5 rounded-lg border border-[#E3DED3] bg-white font-mono text-[11px] text-[#14161B]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="test-railway-btn"
                disabled={testingRailway || syncing || !railwayInput.trim()}
                onClick={() => void onTestRailway()}
                className="h-8 px-3 rounded-lg border border-[#E3DED3] bg-white hover:border-[#258EFF] disabled:opacity-50 text-[11px] font-semibold text-[#14161B] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {testingRailway && <Loader2 className="w-3 h-3 animate-spin" />}
                Tester Railway
              </button>

              <button
                type="button"
                disabled={syncing || !railwayInput.trim()}
                onClick={() => void onPullRailway()}
                className="h-8 px-3 rounded-lg border border-[#E3DED3] bg-white hover:border-[#258EFF] disabled:opacity-50 text-[11px] font-semibold text-[#14161B] cursor-pointer"
              >
                Importer depuis Railway
              </button>
            </div>

            <button
              type="submit"
              data-testid="save-sync-btn"
              className="h-8 px-4 rounded-lg bg-[#258EFF] hover:bg-[#14161B] text-white text-[11px] font-bold cursor-pointer"
            >
              Enregistrer
            </button>
          </div>

          {railwayProbe && (
            <div
              data-testid="railway-probe-status"
              className={`px-2.5 py-1.5 rounded-lg text-[11px] leading-snug ${
                railwayProbe.syncReady
                  ? 'bg-[#059669]/10 text-[#047857]'
                  : 'bg-[#D97706]/10 text-[#92400E]'
              }`}
            >
              <span className="font-bold">
                {railwayProbe.syncReady ? 'Railway prêt' : 'Mise à jour Railway requise'}
                {railwayProbe.remoteVersion ? ` (${railwayProbe.remoteVersion})` : ''} :
              </span>{' '}
              {railwayProbe.syncReady
                ? 'les routes de synchronisation directe répondent.'
                : railwayProbe.hint || railwayProbe.error}
            </div>
          )}
        </form>
      )}
    </section>
  );
};

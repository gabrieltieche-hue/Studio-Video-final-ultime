import React from 'react';
import { Download, Film, Layers, Loader2, Mic, Play } from 'lucide-react';
import type { ShortProject } from '../../types/studio';

interface SavedVideosShelfProps {
  projects: ShortProject[];
  activeProjectId?: string;
  renderingProjectId: string | null;
  synthesizingProjectId: string | null;
  onOpenBatch: () => void;
  onActivateProject: (projectId: string) => Promise<void>;
  onSynthesizeVoice: (projectId: string) => Promise<void>;
  onDownloadProject: (project: ShortProject) => Promise<void>;
  onRenderProjectMp4: (projectId: string) => Promise<void>;
  onOpenInStudio: (projectId: string) => Promise<void>;
}

export const SavedVideosShelf: React.FC<SavedVideosShelfProps> = ({
  projects,
  activeProjectId,
  renderingProjectId,
  synthesizingProjectId,
  onOpenBatch,
  onActivateProject,
  onSynthesizeVoice,
  onDownloadProject,
  onRenderProjectMp4,
  onOpenInStudio,
}) => {
  return (
    <section
      data-testid="saved-videos-shelf"
      aria-label="Mes vidéos sauvegardées"
      className="bg-[#FCFBF8] border border-[#E3DED3] rounded-2xl p-4 sm:p-5 space-y-3.5 shadow-xs"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2
            className="text-base sm:text-lg font-extrabold tracking-tight text-[#14161B]"
            style={{ fontFamily: '"Bricolage Grotesque", sans-serif' }}
          >
            Mes vidéos sauvegardées
          </h2>
          <p className="text-xs text-[#5C5F68]">
            {projects.length} Short(s) enregistré(s) · prêts à lire, télécharger ou publier
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenBatch}
          className="h-8 px-3 rounded-lg bg-[#258EFF] hover:bg-[#14161B] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 transition-colors"
        >
          <Layers className="w-3.5 h-3.5" aria-hidden="true" />
          + En masse
        </button>
      </div>

      {projects.length === 0 ? (
        <div className="p-6 rounded-xl border border-dashed border-[#E3DED3] text-center text-xs text-[#5C5F68]">
          Aucune vidéo sauvegardée pour l’instant. Lancez une création en masse pour générer vos premiers Shorts.
        </div>
      ) : (
        <div className="space-y-2.5">
          {projects.map((proj) => {
            const isActive = proj.id === activeProjectId;
            const verObj = (proj.versions || []).find((v) => v.version === proj.currentVersion);
            const mp4Ready = Boolean(proj.hasMp4 || verObj?.hasMp4 || proj.isFlagshipReactStage);
            const thumbUrl = verObj?.contactSheetUrl?.endsWith('_contact.jpg')
              ? verObj.contactSheetUrl.replace('_contact.jpg', '_thumb.jpg')
              : undefined;
            const isRenderingThis = renderingProjectId === proj.id;

            return (
              <div
                key={proj.id}
                data-testid={`saved-video-card-${proj.id}`}
                className={`p-3 rounded-xl border transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                  isActive
                    ? 'border-[#258EFF] bg-[#258EFF]/[0.04]'
                    : 'border-[#E3DED3] bg-white hover:border-[#14161B]/25'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-[70px] rounded-lg border border-[#E3DED3] bg-[#F1EEE6] overflow-hidden shrink-0 flex items-center justify-center">
                    {thumbUrl ? (
                      <img src={thumbUrl} alt={proj.title} className="w-full h-full object-cover" />
                    ) : (
                      <Film className="w-4 h-4 text-[#258EFF]" aria-hidden="true" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          mp4Ready
                            ? 'bg-[#059669]/12 text-[#047857]'
                            : 'bg-[#D97706]/12 text-[#B45309]'
                        }`}
                      >
                        {mp4Ready ? 'MP4 prêt' : 'MP4 à générer'}
                      </span>
                      {!proj.isFlagshipReactStage && (
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            proj.audioTrackUrl
                              ? 'bg-[#258EFF]/12 text-[#1D4ED8]'
                              : 'bg-[#EAE7DF] text-[#5C5F68]'
                          }`}
                        >
                          {proj.audioTrackUrl ? 'Voix FR' : 'Sans voix'}
                        </span>
                      )}
                      <span className="text-[11px] font-mono text-[#5C5F68] tabular-nums">
                        {proj.currentVersion} · {proj.duration.toFixed(1)} s
                      </span>
                    </div>
                    <div className="text-xs sm:text-sm font-bold text-[#14161B] truncate">
                      {proj.title}
                    </div>
                    <div className="text-[11px] text-[#5C5F68] truncate">
                      {proj.topicCategory || 'Short'} · 1080×1920
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0 flex-wrap">
                  <button
                    type="button"
                    onClick={() => void onActivateProject(proj.id)}
                    className={`h-8 px-2.5 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap ${
                      isActive
                        ? 'bg-[#14161B] text-white'
                        : 'border border-[#E3DED3] bg-[#FCFBF8] hover:border-[#258EFF] text-[#14161B]'
                    }`}
                  >
                    <Play className="w-3 h-3" aria-hidden="true" />
                    Lire
                  </button>

                  {!proj.isFlagshipReactStage && (
                    <button
                      type="button"
                      disabled={Boolean(synthesizingProjectId)}
                      onClick={() => void onSynthesizeVoice(proj.id)}
                      title="Générer ou régénérer la voix FR (VoiceStudio / Rémy Neural)"
                      className="h-8 px-2.5 rounded-lg border border-[#E3DED3] bg-[#FCFBF8] hover:border-[#258EFF] disabled:opacity-60 text-[11px] font-semibold text-[#14161B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {synthesizingProjectId === proj.id ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Mic className="w-3 h-3 text-[#258EFF]" aria-hidden="true" />
                      )}
                      {proj.audioTrackUrl ? 'Voix' : 'Générer voix'}
                    </button>
                  )}

                  {mp4Ready ? (
                    <button
                      type="button"
                      onClick={() => void onDownloadProject(proj)}
                      className="h-8 px-2.5 rounded-lg border border-[#E3DED3] bg-[#FCFBF8] hover:border-[#258EFF] text-[11px] font-semibold text-[#14161B] inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      <Download className="w-3 h-3" aria-hidden="true" />
                      MP4
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(renderingProjectId)}
                      onClick={() => void onRenderProjectMp4(proj.id)}
                      className="h-8 px-2.5 rounded-lg bg-[#258EFF] hover:bg-[#14161B] disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                    >
                      {isRenderingThis ? (
                        <Loader2 className="w-3 h-3 animate-spin" />
                      ) : (
                        <Film className="w-3 h-3" aria-hidden="true" />
                      )}
                      Générer MP4
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => void onOpenInStudio(proj.id)}
                    className="h-8 px-2.5 rounded-lg border border-[#E3DED3] bg-[#FCFBF8] hover:border-[#14161B] text-[11px] font-semibold text-[#5C5F68] hover:text-[#14161B] cursor-pointer whitespace-nowrap"
                  >
                    Studio
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};

import React, { useEffect } from 'react';
import { Loader2, RefreshCw, Volume2, X } from 'lucide-react';
import type { ShortProject } from '../../types/studio';

export interface VoiceConfigState {
  engine: 'auto' | 'voicestudio' | 'edge_neural' | 'elevenlabs';
  voicestudioUrl: string;
  voicestudioModel: string;
  voicestudioVoice: string;
  voicestudioLanguage: string;
  voicestudioInstruct: string;
  edgeVoice: string;
}

export interface VoiceProbeState {
  reachable: boolean;
  url: string;
  models: string[];
  voices: Array<{ id: string; name: string }>;
  profiles: Array<{ id: string; name: string }>;
  error?: string;
}

export interface EdgeVoiceOption {
  id: string;
  label: string;
  gender: string;
  description: string;
}

interface VoiceEngineModalProps {
  open: boolean;
  voiceConfig: VoiceConfigState;
  voiceProbe: VoiceProbeState | null;
  edgeVoices: EdgeVoiceOption[];
  voiceStatusLoading: boolean;
  voiceSaving: boolean;
  voicePreviewing: boolean;
  synthesizingProjectId: string | null;
  voiceSampleText: string;
  voicePreviewAudioUrl: string | null;
  voicePreviewMeta: string | null;
  voiceMsg: string | null;
  voiceErr: string | null;
  activeProject: ShortProject | null;
  isFlagshipReactPlayer: boolean;
  onClose: () => void;
  onRefreshStatus: () => Promise<void>;
  onChangeConfig: React.Dispatch<React.SetStateAction<VoiceConfigState>>;
  onChangeSampleText: (text: string) => void;
  onPreviewVoice: () => Promise<void>;
  onSaveConfig: (e?: React.FormEvent) => Promise<void>;
  onSynthesizeProjectVoice: (projectId: string) => Promise<void>;
}

const DEFAULT_EDGE_VOICES: Array<{ id: string; label: string; description: string }> = [
  {
    id: 'fr-FR-RemyMultilingualNeural',
    label: 'Rémy Neural FR',
    description: 'Voix masculine claire et naturelle',
  },
  {
    id: 'fr-FR-HenriNeural',
    label: 'Henri Neural FR',
    description: 'Voix masculine posée et grave',
  },
  {
    id: 'fr-FR-VivienneMultilingualNeural',
    label: 'Vivienne Neural FR',
    description: 'Voix féminine fluide',
  },
];

export const VoiceEngineModal: React.FC<VoiceEngineModalProps> = ({
  open,
  voiceConfig,
  voiceProbe,
  edgeVoices,
  voiceStatusLoading,
  voiceSaving,
  voicePreviewing,
  synthesizingProjectId,
  voiceSampleText,
  voicePreviewAudioUrl,
  voicePreviewMeta,
  voiceMsg,
  voiceErr,
  activeProject,
  isFlagshipReactPlayer,
  onClose,
  onRefreshStatus,
  onChangeConfig,
  onChangeSampleText,
  onPreviewVoice,
  onSaveConfig,
  onSynthesizeProjectVoice,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="voice-modal-title"
      data-testid="voice-engine-modal"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
    >
      <div className="w-full max-w-[640px] max-h-[90vh] overflow-y-auto bg-[#FCFBF8] border border-[#E3DED3] rounded-2xl shadow-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-[#258EFF]">
              MOTEUR VOCAL STUDIO · ZÉRO QUOTA
            </div>
            <h2
              id="voice-modal-title"
              className="text-lg sm:text-xl font-extrabold text-[#14161B]"
              style={{ fontFamily: '"Bricolage Grotesque", sans-serif' }}
            >
              VoiceStudio &amp; Voix Neuronale FR
            </h2>
          </div>
          <button
            type="button"
            aria-label="Fermer la fenêtre Voix FR"
            onClick={onClose}
            className="w-8 h-8 rounded-lg border border-[#E3DED3] bg-white hover:border-[#14161B] flex items-center justify-center text-[#5C5F68] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl border border-[#E3DED3] bg-[#F6F5F1] text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`px-2 py-0.5 rounded-md font-bold whitespace-nowrap shrink-0 ${
                voiceProbe?.reachable
                  ? 'bg-[#059669]/15 text-[#047857]'
                  : 'bg-[#258EFF]/12 text-[#1D4ED8]'
              }`}
            >
              {voiceStatusLoading
                ? 'Vérification…'
                : voiceProbe?.reachable
                  ? 'VoiceStudio connecté'
                  : 'Repli Rémy Neural FR actif'}
            </span>
            <span className="text-[#5C5F68] truncate font-mono text-[11px]">
              {voiceProbe?.reachable
                ? voiceProbe.url
                : 'Serveur VoiceStudio local non détecté · voix Edge FR active'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void onRefreshStatus()}
            disabled={voiceStatusLoading}
            className="px-2.5 py-1 rounded-lg border border-[#E3DED3] bg-white hover:border-[#258EFF] text-[11px] font-semibold text-[#14161B] cursor-pointer"
          >
            Actualiser
          </button>
        </div>

        <form onSubmit={(e) => void onSaveConfig(e)} className="space-y-4">
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-[#14161B]">
              Mode de synthèse vocale
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'auto', label: 'Auto (VoiceStudio → Neural FR)' },
                  { id: 'voicestudio', label: 'VoiceStudio uniquement' },
                  { id: 'edge_neural', label: 'Neural FR intégré' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeConfig((c) => ({ ...c, engine: opt.id }))}
                  className={`p-2 rounded-xl border text-left text-[11px] font-bold cursor-pointer ${
                    voiceConfig.engine === opt.id
                      ? 'border-[#258EFF] bg-[#258EFF]/8 text-[#14161B]'
                      : 'border-[#E3DED3] bg-white text-[#5C5F68]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-3.5 rounded-xl border border-[#E3DED3] bg-white space-y-2.5">
            <div className="text-xs font-bold text-[#14161B]">
              Serveur VoiceStudio (debpalash/voicestudio · OpenAI-compatible)
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label htmlFor="vs-url" className="block text-[11px] font-semibold text-[#5C5F68]">
                  URL VoiceStudio
                </label>
                <input
                  id="vs-url"
                  type="url"
                  value={voiceConfig.voicestudioUrl}
                  onChange={(e) =>
                    onChangeConfig((c) => ({ ...c, voicestudioUrl: e.target.value }))
                  }
                  placeholder="http://127.0.0.1:8787"
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E3DED3] bg-[#FCFBF8] font-mono text-xs text-[#14161B]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="vs-model" className="block text-[11px] font-semibold text-[#5C5F68]">
                  Modèle (omnivoice, voxcpm2, cosyvoice…)
                </label>
                <input
                  id="vs-model"
                  type="text"
                  value={voiceConfig.voicestudioModel}
                  onChange={(e) =>
                    onChangeConfig((c) => ({ ...c, voicestudioModel: e.target.value }))
                  }
                  placeholder="omnivoice"
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E3DED3] bg-[#FCFBF8] font-mono text-xs text-[#14161B]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="vs-voice" className="block text-[11px] font-semibold text-[#5C5F68]">
                  Profil / Voix clonée
                </label>
                <input
                  id="vs-voice"
                  type="text"
                  value={voiceConfig.voicestudioVoice}
                  onChange={(e) =>
                    onChangeConfig((c) => ({ ...c, voicestudioVoice: e.target.value }))
                  }
                  placeholder="default"
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E3DED3] bg-[#FCFBF8] font-mono text-xs text-[#14161B]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="vs-instruct" className="block text-[11px] font-semibold text-[#5C5F68]">
                  Direction de ton (instruct)
                </label>
                <input
                  id="vs-instruct"
                  type="text"
                  value={voiceConfig.voicestudioInstruct}
                  onChange={(e) =>
                    onChangeConfig((c) => ({ ...c, voicestudioInstruct: e.target.value }))
                  }
                  className="w-full h-9 px-2.5 rounded-lg border border-[#E3DED3] bg-[#FCFBF8] text-xs text-[#14161B]"
                />
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="edge-voice-select" className="block text-xs font-bold text-[#14161B]">
              Voix Neuronale FR intégrée (sans clé API)
            </label>
            <select
              id="edge-voice-select"
              value={voiceConfig.edgeVoice}
              onChange={(e) =>
                onChangeConfig((c) => ({ ...c, edgeVoice: e.target.value }))
              }
              className="w-full h-10 px-3 rounded-xl border border-[#E3DED3] bg-white text-xs font-semibold text-[#14161B]"
            >
              {(edgeVoices.length > 0 ? edgeVoices : DEFAULT_EDGE_VOICES).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.label} — {v.description}
                </option>
              ))}
            </select>
          </div>

          <div className="p-3.5 rounded-xl border border-[#E3DED3] bg-[#F6F5F1] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold text-[#14161B]">Test audio instantané</span>
              {voicePreviewMeta && (
                <span className="text-[11px] font-mono text-[#047857] font-semibold">
                  {voicePreviewMeta}
                </span>
              )}
            </div>
            <textarea
              rows={2}
              value={voiceSampleText}
              onChange={(e) => onChangeSampleText(e.target.value)}
              className="w-full p-2.5 rounded-lg border border-[#E3DED3] bg-white text-xs text-[#14161B]"
            />
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="voice-preview-btn"
                disabled={voicePreviewing}
                onClick={() => void onPreviewVoice()}
                className="h-9 px-3.5 rounded-xl bg-[#258EFF] hover:bg-[#14161B] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                {voicePreviewing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Volume2 className="w-3.5 h-3.5" />
                )}
                Écouter un extrait
              </button>
              {voicePreviewAudioUrl && (
                <audio controls autoPlay src={voicePreviewAudioUrl} className="h-9 flex-1 min-w-[200px]" />
              )}
            </div>
          </div>

          {(voiceMsg || voiceErr) && (
            <div
              role="status"
              className={`px-3 py-2 rounded-xl text-xs font-semibold ${
                voiceErr ? 'bg-[#DC2626]/10 text-[#DC2626]' : 'bg-[#059669]/10 text-[#047857]'
              }`}
            >
              {voiceErr || voiceMsg}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E3DED3]">
            {activeProject && !isFlagshipReactPlayer ? (
              <button
                type="button"
                disabled={Boolean(synthesizingProjectId)}
                onClick={() => void onSynthesizeProjectVoice(activeProject.id)}
                className="h-9 px-3.5 rounded-xl border border-[#E3DED3] bg-white hover:border-[#258EFF] disabled:opacity-60 text-xs font-bold text-[#14161B] inline-flex items-center gap-1.5 cursor-pointer"
              >
                {synthesizingProjectId === activeProject.id ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <RefreshCw className="w-3.5 h-3.5 text-[#258EFF]" />
                )}
                Régénérer la voix du Short actif
              </button>
            ) : (
              <span className="text-[11px] text-[#5C5F68]">
                Appliqué automatiquement aux prochains Shorts.
              </span>
            )}

            <button
              type="submit"
              data-testid="save-voice-config-btn"
              disabled={voiceSaving}
              className="h-9 px-4 rounded-xl bg-[#14161B] hover:bg-[#258EFF] disabled:opacity-60 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              {voiceSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Enregistrer
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

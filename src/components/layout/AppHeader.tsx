import React from 'react';
import {
  CalendarClock,
  Film,
  Layers,
  Mic,
  Scissors,
  SlidersHorizontal,
  Sparkles,
  Video,
} from 'lucide-react';

export type StudioViewMode =
  | 'player'
  | 'studio'
  | 'recorder'
  | 'research'
  | 'batch'
  | 'clip'
  | 'publish';

interface AppHeaderProps {
  viewMode: StudioViewMode;
  onSelectMode: (mode: StudioViewMode) => void;
  onOpenVoiceModal: () => void;
}

export const AppHeader: React.FC<AppHeaderProps> = ({
  viewMode,
  onSelectMode,
  onOpenVoiceModal,
}) => {
  return (
    <header className="w-full border-b border-[#E3DED3] bg-[#FCFBF8]">
      <div className="max-w-[1160px] mx-auto px-3 sm:px-6 py-2.5 md:py-0 md:h-14 flex flex-col md:flex-row md:items-center md:justify-between gap-2 md:gap-4">
        <div className="flex items-center justify-between md:contents">
          <span
            className="text-sm sm:text-base font-extrabold tracking-tight text-[#14161B] whitespace-nowrap shrink-0 md:order-1"
            style={{ fontFamily: '"Bricolage Grotesque", sans-serif' }}
          >
            Studio Short
          </span>

          <button
            type="button"
            data-testid="open-voice-modal-btn"
            onClick={onOpenVoiceModal}
            className="md:order-3 inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#E3DED3] bg-white hover:border-[#258EFF] text-xs font-bold text-[#14161B] cursor-pointer shrink-0 whitespace-nowrap transition-colors"
          >
            <Mic className="w-3.5 h-3.5 text-[#258EFF]" aria-hidden="true" />
            <span>Voix FR</span>
          </button>
        </div>

        <nav
          aria-label="Modes du studio"
          className="md:order-2 grid grid-cols-3 sm:grid-cols-7 md:inline-flex md:items-center gap-1 p-1 bg-[#EAE7DF] rounded-xl w-full md:w-auto"
        >
          <button
            type="button"
            onClick={() => onSelectMode('player')}
            aria-pressed={viewMode === 'player'}
            className={`inline-flex items-center justify-center gap-1.5 px-2 lg:px-3 py-1.5 rounded-lg text-[11px] lg:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'player'
                ? 'bg-[#FCFBF8] text-[#14161B] shadow-sm'
                : 'text-[#5C5F68] hover:text-[#14161B]'
            }`}
          >
            <Film className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">Lecteur</span>
            <span className="hidden lg:inline">Lecteur Short</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('studio')}
            aria-pressed={viewMode === 'studio'}
            className={`inline-flex items-center justify-center gap-1.5 px-2 lg:px-3 py-1.5 rounded-lg text-[11px] lg:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'studio'
                ? 'bg-[#14161B] text-white shadow-sm'
                : 'text-[#5C5F68] hover:text-[#14161B]'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">Studio</span>
            <span className="hidden lg:inline">Studio Feedback</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('recorder')}
            aria-pressed={viewMode === 'recorder'}
            className={`inline-flex items-center justify-center gap-1.5 px-2 lg:px-3 py-1.5 rounded-lg text-[11px] lg:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'recorder'
                ? 'bg-[#FCFBF8] text-[#14161B] shadow-sm'
                : 'text-[#5C5F68] hover:text-[#14161B]'
            }`}
          >
            <Video className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Prompteur</span>
          </button>

          <button
            type="button"
            onClick={() => onSelectMode('research')}
            aria-pressed={viewMode === 'research'}
            className={`inline-flex items-center justify-center gap-1.5 px-2 lg:px-3 py-1.5 rounded-lg text-[11px] lg:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'research'
                ? 'bg-[#258EFF] text-white shadow-sm'
                : 'text-[#5C5F68] hover:text-[#14161B]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">Veille</span>
            <span className="hidden lg:inline">Veille &amp; CSV</span>
          </button>

          <button
            type="button"
            data-testid="nav-batch-tab"
            onClick={() => onSelectMode('batch')}
            aria-pressed={viewMode === 'batch'}
            className={`inline-flex items-center justify-center gap-1.5 px-2 lg:px-3 py-1.5 rounded-lg text-[11px] lg:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'batch'
                ? 'bg-[#258EFF] text-white shadow-sm'
                : 'text-[#5C5F68] hover:text-[#14161B]'
            }`}
          >
            <Layers className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">Masse</span>
            <span className="hidden lg:inline">En masse</span>
          </button>

          <button
            type="button"
            data-testid="nav-clip-tab"
            onClick={() => onSelectMode('clip')}
            aria-pressed={viewMode === 'clip'}
            className={`inline-flex items-center justify-center gap-1.5 px-2 lg:px-3 py-1.5 rounded-lg text-[11px] lg:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'clip'
                ? 'bg-[#14161B] text-white shadow-sm'
                : 'text-[#5C5F68] hover:text-[#14161B]'
            }`}
          >
            <Scissors className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Clipping</span>
          </button>

          <button
            type="button"
            data-testid="nav-publish-tab"
            onClick={() => onSelectMode('publish')}
            aria-pressed={viewMode === 'publish'}
            className={`inline-flex items-center justify-center gap-1.5 px-2 lg:px-3 py-1.5 rounded-lg text-[11px] lg:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              viewMode === 'publish'
                ? 'bg-[#059669] text-white shadow-sm'
                : 'text-[#5C5F68] hover:text-[#14161B]'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span className="lg:hidden">Publier</span>
            <span className="hidden lg:inline">Publication</span>
          </button>
        </nav>
      </div>
    </header>
  );
};

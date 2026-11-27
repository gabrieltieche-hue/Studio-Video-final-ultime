import React from 'react';
import { CAPTION_CHUNKS, CAPTION_HIDE_SPANS, LookPreset } from '../../data/shortSpec';
import { getActiveCaptionChunk, type CaptionChunk } from '../../engine/math';

interface CaptionOverlayProps {
  chunk: CaptionChunk | null;
  seam: number;
  testId?: string;
}

/**
 * Single unified phrase capsule (@melvynx.dev & short-editing SKILL compliance):
 * - Always ONE unified horizontal rounded container for 2-4 words (never separate boxes per word)
 * - Active spoken word gets vivid #007AFF electric highlight inside the capsule
 * - Zero CSS transitions (100% deterministic frame rendering at 25fps)
 */
const ShortCaptionWord: React.FC<{
  text: string;
  isActive: boolean;
  isPast: boolean;
  isEmph?: boolean;
}> = ({ text, isActive, isPast, isEmph }) => {
  const color = isActive
    ? '#FFFFFF'
    : isEmph
      ? '#60A5FA'
      : isPast
        ? '#FFFFFF'
        : 'rgba(255, 255, 255, 0.88)';

  return (
    <span
      className="relative inline-flex items-center justify-center uppercase font-black leading-[1.06] tracking-[-0.015em] whitespace-nowrap rounded-[11px]"
      style={{
        fontFamily: '"Archivo Black", "Bricolage Grotesque", "Inter", sans-serif',
        fontSize: '43px',
        color,
        backgroundColor: isActive ? '#007AFF' : 'transparent',
        padding: isActive ? '3px 13px' : '3px 4px',
        boxShadow: isActive ? '0 4px 14px rgba(0, 122, 255, 0.45)' : 'none',
      }}
    >
      {text}
    </span>
  );
};

export const ShortCaptionOverlay: React.FC<CaptionOverlayProps> = ({
  chunk,
  seam,
  testId = 'short-captions',
}) => {
  if (!chunk) return null;

  // Position cleanly right above paper/photo seam in split, or comfortably above 420px bottom safe zone in fullscreen
  let topY = 1082;
  if (seam >= 1650) topY = 1385;
  else if (seam <= 300) topY = 1230;
  else topY = seam - 58;

  return (
    <div
      className="absolute inset-x-0 flex justify-center items-center px-[48px] pointer-events-none"
      style={{
        top: `${topY.toFixed(1)}px`,
        transform: 'translate3d(0, -50%, 0)',
        willChange: 'transform',
        zIndex: 35,
      }}
      data-testid={testId}
    >
      <div
        className="inline-flex flex-wrap items-center justify-center gap-x-[10px] gap-y-[6px] max-w-[960px] px-[22px] py-[10px] rounded-[20px] border text-center"
        style={{
          backgroundColor: 'rgba(17, 19, 25, 0.94)',
          borderColor: 'rgba(255, 255, 255, 0.16)',
          boxShadow:
            '0 18px 40px -6px rgba(10, 12, 18, 0.46), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
        }}
      >
        {chunk.words.map((word, idx) => (
          <ShortCaptionWord
            key={`${word.text}-${idx}`}
            text={word.text}
            isActive={idx === chunk.activeIndex}
            isPast={idx < chunk.activeIndex}
            isEmph={Boolean(word.emph)}
          />
        ))}
      </div>
    </div>
  );
};

interface ShortCaptionsProps {
  t: number;
  seam: number;
  look: LookPreset;
}

export const ShortCaptions: React.FC<ShortCaptionsProps> = ({ t, seam }) => {
  const chunk = getActiveCaptionChunk(t, CAPTION_CHUNKS, CAPTION_HIDE_SPANS);
  return <ShortCaptionOverlay chunk={chunk} seam={seam} testId="short-captions" />;
};

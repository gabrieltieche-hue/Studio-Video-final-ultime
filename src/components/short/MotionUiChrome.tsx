import React from 'react';
import type { LookPreset } from '../../data/shortSpec';
import { clamp, lerp, seg, smoothstep, spring } from '../../engine/math';
import {
  computeCursorTrajectory,
  computeRollingMetric,
  computeTypewriter,
  detectBrandBadgeFromText,
  resolveVerifiedNotoSlug,
  type CursorWaypoint,
} from '../../engine/motionChromeMath';
import type { DynamicBeat } from '../../engine/transcriptUtils';
import { BrandLogoBadge, NotoSvgIcon } from './BrandAndNotoIcons';

export const MELVYNX_BLUE = '#007AFF';
export const MELVYNX_INK = '#111827';
export const MELVYNX_BORDER = 'rgba(17, 24, 39, 0.10)';
export const MELVYNX_SHADOW =
  '0 28px 58px -18px rgba(17, 24, 39, 0.20), 0 6px 16px -4px rgba(17, 24, 39, 0.07), inset 0 1px 0 rgba(255, 255, 255, 0.9)';

export function buildCleanDomainUrl(source: string, pathSuffix = 'rapport'): string {
  const ascii = String(source || 'source')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  const parts = ascii.split('-').filter((w) => w && !/^\d{4}$/.test(w));
  const domainCore = (parts.slice(0, 2).join('-') || 'source').slice(0, 18).replace(/-+$/g, '');
  const cleanSuffix = pathSuffix.replace(/^\/+/, '').slice(0, 12);
  return `${domainCore}.org/${cleanSuffix}`;
}

/**
 * Renders either a real recognized Brand SVG badge or a verified Noto SVG icon.
 */
export const SmartDomainIcon: React.FC<{
  hintText: string;
  iconKind?: string;
  size?: number;
}> = ({ hintText, iconKind, size = 48 }) => {
  const brand = detectBrandBadgeFromText(hintText);
  if (brand) {
    return <BrandLogoBadge brand={brand} size={size} />;
  }
  const slug = resolveVerifiedNotoSlug(hintText, iconKind);
  return (
    <div
      className="rounded-[14px] flex items-center justify-center shrink-0 bg-[#F3F4F6] border border-black/10"
      style={{ width: `${size}px`, height: `${size}px` }}
    >
      <NotoSvgIcon name={slug} size={Math.round(size * 0.68)} />
    </div>
  );
};

/**
 * Crisp macOS Safari / desktop card window chrome matching @melvynx.dev aesthetics.
 */
export const MacWindowFrame: React.FC<{
  url?: string;
  titleBadge?: string;
  t: number;
  typingStart?: number;
  typingEnd?: number;
  dark?: boolean;
  maxWidthClass?: string;
  rightBadge?: React.ReactNode;
  children: React.ReactNode;
}> = ({
  url,
  titleBadge,
  t,
  typingStart = 0.08,
  typingEnd = 0.72,
  dark = false,
  maxWidthClass = 'max-w-[880px]',
  rightBadge,
  children,
}) => {
  const p = spring(t, 15);
  const typedUrl = url ? computeTypewriter(url, t, typingStart, typingEnd) : null;

  return (
    <div
      className={`relative w-full ${maxWidthClass} rounded-[30px] overflow-hidden border ${
        dark
          ? 'bg-[#12141B] text-white border-white/15'
          : 'bg-[#FFFFFF] text-[#111827] border-[#D6D3CB]'
      }`}
      style={{
        boxShadow: dark
          ? '0 28px 64px -12px rgba(10, 12, 18, 0.45), inset 0 1px 0 rgba(255,255,255,0.08)'
          : MELVYNX_SHADOW,
        opacity: clamp(p * 1.9, 0, 1),
        transform: `translate3d(0, ${(28 * (1 - p)).toFixed(1)}px, 0) scale(${(0.955 + 0.045 * p).toFixed(3)})`,
      }}
    >
      {/* Top macOS Chrome Bar */}
      <div
        className={`flex items-center justify-between gap-[14px] px-[24px] py-[14px] border-b ${
          dark ? 'bg-[#1A1D26] border-white/10' : 'bg-[#F8F7F4] border-[#E5E2DA]'
        }`}
      >
        <div className="flex items-center gap-[9px] shrink-0">
          <span className="w-[13px] h-[13px] rounded-full bg-[#FF5F56]" />
          <span className="w-[13px] h-[13px] rounded-full bg-[#FFBD2E]" />
          <span className="w-[13px] h-[13px] rounded-full bg-[#27C93F]" />
        </div>

        {url ? (
          <div
            className={`flex-1 max-w-[580px] mx-auto px-[16px] py-[6px] rounded-[11px] flex items-center justify-center gap-[8px] border font-semibold tracking-[-0.01em] ${
              url.length > 30 ? 'text-[17px]' : 'text-[19px]'
            } ${
              dark
                ? 'bg-[#0F1117] border-white/10 text-white/85'
                : 'bg-white border-[#E5E2DA] text-[#374151]'
            }`}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" className="opacity-60 shrink-0">
              <rect x="4" y="11" width="16" height="10" rx="2" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
            <span className="font-mono whitespace-nowrap overflow-hidden">
              {typedUrl?.visibleText || url}
              {typedUrl && typedUrl.progress < 1 && typedUrl.showCaret && (
                <span className="inline-block w-[2px] h-[18px] bg-[#007AFF] ml-[2px] align-middle" />
              )}
            </span>
          </div>
        ) : (
          <div
            className={`text-[19px] font-extrabold uppercase tracking-[0.06em] ${
              dark ? 'text-white/75' : 'text-[#6B7280]'
            }`}
          >
            {titleBadge || 'APERÇU'}
          </div>
        )}

        <div className="shrink-0 flex items-center justify-end min-w-[64px]">
          {rightBadge || (
            <span
              className={`text-[16px] font-mono font-bold uppercase px-[10px] py-[3px] rounded-[8px] ${
                dark ? 'bg-white/10 text-white/70' : 'bg-[#EEF2FF] text-[#1D4ED8]'
              }`}
            >
              {titleBadge && url ? titleBadge : 'LIVE'}
            </span>
          )}
        </div>
      </div>

      {/* Main Window Body */}
      <div className="relative">{children}</div>
    </div>
  );
};

/**
 * Deterministic macOS cursor arrow + blue click ripple layered directly over cards/windows.
 */
export const AnimatedMouseCursor: React.FC<{
  waypoints: CursorWaypoint[];
  t: number;
}> = ({ waypoints, t }) => {
  const c = computeCursorTrajectory(t, waypoints);
  if (!c.visible) return null;

  return (
    <div
      className="absolute pointer-events-none z-40"
      style={{
        left: `${c.x.toFixed(2)}%`,
        top: `${c.y.toFixed(2)}%`,
        transform: `translate(-4px, -4px) scale(${c.pressScale.toFixed(3)})`,
      }}
    >
      {c.rippleProgress >= 0 && (
        <div
          className="absolute -left-[18px] -top-[18px] w-[42px] h-[42px] rounded-full border-[3px] border-[#007AFF]"
          style={{
            transform: `scale(${lerp(0.45, 2.05, c.rippleProgress).toFixed(3)})`,
            opacity: (1 - c.rippleProgress) * 0.9,
          }}
        />
      )}
      <svg
        width="44"
        height="44"
        viewBox="0 0 28 28"
        fill="none"
        style={{ filter: 'drop-shadow(0 6px 12px rgba(17, 24, 39, 0.34))' }}
      >
        <path
          d="M5.5 3.5L22.5 14.2L14.2 16.3L10.4 24.2L5.5 3.5Z"
          fill={c.clicking ? '#007AFF' : '#111827'}
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinejoin="round"
        />
      </svg>
    </div>
  );
};

export const RollingMetricText: React.FC<{
  value: string;
  t: number;
  startSec?: number;
  endSec?: number;
}> = ({ value, t, startSec = 0.0, endSec = 0.68 }) => {
  return <span className="tabular-nums">{computeRollingMetric(value, t, startSec, endSec)}</span>;
};

export const TypewriterPromptLine: React.FC<{
  text: string;
  t: number;
  startSec?: number;
  endSec?: number;
  caretColor?: string;
}> = ({ text, t, startSec = 0.12, endSec = 1.05, caretColor = '#007AFF' }) => {
  const { visibleText, showCaret } = computeTypewriter(text, t, startSec, endSec);
  return (
    <span>
      {visibleText}
      {showCaret && (
        <span
          className="inline-block w-[3px] h-[1em] ml-[3px] align-text-bottom rounded-full"
          style={{ backgroundColor: caretColor }}
        />
      )}
    </span>
  );
};

export const EditorialHighlighterSpan: React.FC<{
  text: string;
  t: number;
  startSec?: number;
  endSec?: number;
  color?: string;
}> = ({ text, t, startSec = 0.25, endSec = 1.0, color = '#FDE047' }) => {
  const markP = smoothstep(seg(t, startSec, endSec));
  return (
    <span className="relative inline-block px-[6px] mx-[1px]">
      <span
        className="absolute inset-y-[3px] left-0 rounded-[7px]"
        style={{
          backgroundColor: color,
          width: `${(markP * 100).toFixed(1)}%`,
          zIndex: 0,
        }}
      />
      <span className="relative z-10 font-black text-[#111827]">{text}</span>
    </span>
  );
};

export const AnimatedStrikeSpan: React.FC<{
  text: string;
  t: number;
  startSec?: number;
  endSec?: number;
  strikeColor?: string;
}> = ({ text, t, startSec = 0.22, endSec = 0.72, strikeColor = '#DC2626' }) => {
  const p = smoothstep(seg(t, startSec, endSec));
  return (
    <span className="relative inline-block">
      <span>{text}</span>
      <span
        className="absolute left-[-4px] right-[-4px] top-[52%] h-[4px] rounded-full origin-left"
        style={{
          backgroundColor: strikeColor,
          transform: `scaleX(${p.toFixed(3)})`,
        }}
      />
    </span>
  );
};

/**
 * Fullscreen lower telemetry bar (renders below primary schematic when layout === 'fullscreen')
 * so full-stage scenes mirror Beat5ScreenTimeBars density and balance cleanly above captions.
 */
export const FullscreenTelemetryFooter: React.FC<{
  beat: DynamicBeat;
  t: number;
  look: LookPreset;
}> = ({ beat, t, look }) => {
  const items: Array<{ label: string; value: string; accent?: boolean }> = [];

  if (beat.leftCard?.label && beat.leftCard?.value) {
    items.push({ label: beat.leftCard.label, value: beat.leftCard.value });
  } else if (beat.comparisonLeft?.label && beat.comparisonLeft?.value) {
    items.push({ label: beat.comparisonLeft.label, value: beat.comparisonLeft.value });
  }

  if (beat.statValue && beat.statLabel) {
    items.push({ label: beat.statLabel, value: beat.statValue, accent: true });
  } else if (beat.multiplierBadge) {
    items.push({ label: 'Écart mesuré', value: beat.multiplierBadge, accent: true });
  }

  if (beat.rightCard?.label && beat.rightCard?.value) {
    items.push({ label: beat.rightCard.label, value: beat.rightCard.value });
  } else if (beat.comparisonRight?.label && beat.comparisonRight?.value) {
    items.push({ label: beat.comparisonRight.label, value: beat.comparisonRight.value });
  }

  // Fallback to source + 2 concise points if numeric pair wasn't attached
  const trimmed = items.slice(0, 3);
  if (trimmed.length === 0 && !beat.sourceLabel) return null;

  const p = spring(t - 0.35, 14);

  return (
    <div
      className="w-full max-w-[880px] mt-[22px]"
      style={{
        opacity: clamp(p * 1.8, 0, 1),
        transform: `translate3d(0, ${(18 * (1 - p)).toFixed(1)}px, 0)`,
      }}
    >
      {trimmed.length >= 2 ? (
        <div className="grid gap-[14px]" style={{ gridTemplateColumns: `repeat(${trimmed.length}, minmax(0, 1fr))` }}>
          {trimmed.map((item, idx) => (
            <div
              key={idx}
              className={`rounded-[20px] px-[20px] py-[16px] border ${
                item.accent
                  ? 'bg-[#12141B] text-white border-[#12141B]'
                  : 'bg-white text-[#111827] border-[#D6D3CB]'
              }`}
              style={{ boxShadow: '0 10px 26px -10px rgba(17, 24, 39, 0.12)' }}
            >
              <div
                className={`text-[18px] font-bold uppercase tracking-[0.04em] ${
                  item.accent ? 'text-[#60A5FA]' : 'text-[#6B7280]'
                }`}
              >
                {item.label}
              </div>
              <div
                className="mt-[4px] text-[34px] font-black leading-[1.1] tabular-nums"
                style={{
                  fontFamily: look.fontDisplay,
                  color: item.accent ? '#FFFFFF' : '#111827',
                }}
              >
                {item.value}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      <div className="mt-[14px] rounded-[18px] bg-[#12141B] text-white px-[24px] py-[15px] flex items-center justify-between gap-[14px]">
        <div className="flex items-center gap-[10px]">
          <span className="w-[10px] h-[10px] rounded-full bg-[#007AFF] shrink-0" />
          <span className="text-[20px] font-extrabold tracking-[0.02em] text-white/95">
            {beat.sourceLabel
              ? `Source · ${beat.sourceLabel}`
              : beat.statLabel || beat.shortLabel || 'Indicateur vérifié'}
          </span>
        </div>
        <span className="text-[18px] font-mono font-bold text-[#60A5FA] uppercase shrink-0">
          {beat.dateBadge || beat.screenLabel || 'DONNÉES VÉRIFIÉES'}
        </span>
      </div>
    </div>
  );
};

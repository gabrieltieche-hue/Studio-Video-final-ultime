import React from 'react';
import { CREATOR_PROFILE, type LookPreset } from '../../data/shortSpec';
import { clamp, lerp, seg, smoothstep, spring } from '../../engine/math';
import { normalizeToUniversalPrimitive } from '../../engine/shortPrimitivesSchema';
import type { DynamicBeat } from '../../engine/transcriptUtils';
import type { UniversalPrimitiveType } from '../../types/batch';
import { NotoSvgIcon } from './BrandAndNotoIcons';
import {
  AnimatedMouseCursor,
  AnimatedStrikeSpan,
  EditorialHighlighterSpan,
  FullscreenTelemetryFooter,
  MELVYNX_BLUE,
  MELVYNX_BORDER,
  MELVYNX_INK,
  MELVYNX_SHADOW,
  MacWindowFrame,
  RollingMetricText,
  SmartDomainIcon,
  TypewriterPromptLine,
  buildCleanDomainUrl,
} from './MotionUiChrome';

export interface PrimitiveRenderProps {
  beat: DynamicBeat;
  t: number; // local time inside beat (0..beatSpan)
  span: number;
  look: LookPreset;
  layout: 'split' | 'fullscreen';
}

const BLUE = MELVYNX_BLUE;
const INK = MELVYNX_INK;
const BORDER = MELVYNX_BORDER;
const CARD_SHADOW = MELVYNX_SHADOW;

/**
 * Shared @melvynx.dev headline renderer:
 * Bold dark display typography with 1 key phrase inside a #007AFF blue pill
 * or animated red strikeWord. Adaptive sizing, ZERO CSS truncate, ZERO ellipsis.
 */
export const MelvynxHeadline: React.FC<{
  title: string;
  highlightWord?: string;
  strikeWord?: string;
  t: number;
  look: LookPreset;
  compact?: boolean;
}> = ({ title, highlightWord, strikeWord, t, look, compact }) => {
  const cleanTitle = (title || '').trim();
  if (!cleanTitle) return null;

  const p = spring(t, 16);
  const len = cleanTitle.length;
  const fontSize = compact
    ? len > 32 ? 32 : len > 22 ? 36 : 42
    : len > 34 ? 36 : len > 24 ? 42 : 48;

  const renderSegments = () => {
    const hw = highlightWord?.trim();
    const sw = strikeWord?.trim();

    if (hw) {
      const idx = cleanTitle.toLowerCase().indexOf(hw.toLowerCase());
      if (idx !== -1) {
        const before = cleanTitle.slice(0, idx);
        const match = cleanTitle.slice(idx, idx + hw.length);
        const after = cleanTitle.slice(idx + hw.length);
        return (
          <>
            {before && <span>{before}</span>}
            <span
              className="inline-block px-[16px] py-[2px] mx-[4px] rounded-[14px] text-white"
              style={{
                backgroundColor: BLUE,
                boxShadow: '0 8px 20px -6px rgba(0, 122, 255, 0.45)',
              }}
            >
              {match}
            </span>
            {after && <span>{after}</span>}
          </>
        );
      }
    }

    if (sw) {
      const idx = cleanTitle.toLowerCase().indexOf(sw.toLowerCase());
      if (idx !== -1) {
        const before = cleanTitle.slice(0, idx);
        const match = cleanTitle.slice(idx, idx + sw.length);
        const after = cleanTitle.slice(idx + sw.length);
        return (
          <>
            {before && <span>{before}</span>}
            <span className="relative inline-block mx-[4px] text-[#DC2626] opacity-90">
              <span>{match}</span>
              <span
                className="absolute left-0 right-0 top-[52%] h-[5px] bg-[#DC2626] rounded-full origin-left"
                style={{ transform: `scaleX(${spring(t - 0.1, 14).toFixed(2)})` }}
              />
            </span>
            {after && <span>{after}</span>}
          </>
        );
      }
    }

    const words = cleanTitle.split(/\s+/);
    if (words.length >= 2) {
      const idxNum = words.findIndex((w) => /\d|%|\$|€/.test(w));
      const targetIdx = idxNum >= 0 ? idxNum : words.length - 1;
      return words.map((w, i) =>
        i === targetIdx ? (
          <span
            key={i}
            className="inline-block px-[15px] py-[2px] mx-[4px] rounded-[14px] text-white"
            style={{ backgroundColor: BLUE }}
          >
            {w}
          </span>
        ) : (
          <span key={i} className="mx-[4px]">
            {w}
          </span>
        )
      );
    }
    return cleanTitle;
  };

  return (
    <div
      className="w-full text-center mb-[18px] px-[8px]"
      style={{
        opacity: clamp(p * 1.8, 0, 1),
        transform: `translate3d(0, ${(16 * (1 - p)).toFixed(1)}px, 0)`,
      }}
    >
      <h2
        className="font-extrabold leading-[1.15] tracking-[-0.03em] break-words"
        style={{
          fontFamily: look.fontDisplay,
          fontSize: `${fontSize}px`,
          color: look.id === 'poster' ? '#FFFFFF' : INK,
        }}
      >
        {renderSegments()}
      </h2>
    </div>
  );
};

// 1. Metric Shock Hook (macOS / Safari Telemetry Hero Card + Rolling Counter + Stamp + Cursor)
const MetricShockHook: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const pStamp = spring(t - 0.42, 18);
  const metric = beat.statValue || beat.shortLabel || '100 %';
  const sub = beat.statLabel || beat.quoteText || beat.spokenLine.slice(0, 68);
  const stamp = beat.stampWord || beat.dateBadge;
  const metricSize = metric.length > 9 ? 66 : metric.length > 5 ? 86 : 108;
  const subStats = (beat.subStats || []).slice(0, 2);

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} strikeWord={beat.strikeWord} t={t} look={look} />
      <MacWindowFrame
        url={beat.uiUrl || (beat.sourceLabel ? buildCleanDomainUrl(beat.sourceLabel, 'data') : undefined)}
        titleBadge={beat.screenLabel || 'SIGNAL CHOC'}
        t={t}
        maxWidthClass="max-w-[850px]"
        rightBadge={
          stamp ? (
            <span
              className="px-[14px] py-[4px] rounded-[10px] border-2 border-[#DC2626] bg-[#FEF2F2] text-[#DC2626] text-[18px] font-black uppercase tracking-[0.04em]"
              style={{
                transform: `scale(${lerp(1.35, 1, pStamp).toFixed(3)}) rotate(-3deg)`,
                opacity: clamp(pStamp * 2, 0, 1),
              }}
            >
              {stamp}
            </span>
          ) : undefined
        }
      >
        <div className="relative px-[38px] py-[34px] text-center">
          <div className="flex items-center justify-center gap-[14px] mb-[12px]">
            <SmartDomainIcon hintText={`${beat.title} ${beat.sourceLabel || ''} ${sub}`} iconKind={beat.iconKind} size={50} />
            {beat.sourceLabel && (
              <span className="px-[16px] py-[6px] rounded-[12px] bg-[#F3F4F6] border border-black/10 text-[20px] font-bold text-[#374151]">
                {beat.sourceLabel}
              </span>
            )}
          </div>

          <div
            className="font-black tracking-[-0.04em] leading-none"
            style={{
              fontFamily: look.fontDisplay,
              fontSize: `${metricSize}px`,
              color: BLUE,
            }}
          >
            <RollingMetricText value={metric} t={t} startSec={0.08} endSec={0.78} />
          </div>

          <div className="mt-[16px] text-[30px] font-extrabold leading-[1.24] text-[#111827]">
            {sub}
          </div>

          {subStats.length > 0 && (
            <div className="mt-[20px] grid grid-cols-2 gap-[14px]">
              {subStats.map((st, idx) => {
                const sp = spring(t - (0.3 + idx * 0.14), 16);
                return (
                  <div
                    key={idx}
                    className="rounded-[18px] bg-[#F8FAFC] border border-[#E2E8F0] px-[18px] py-[12px] text-left"
                    style={{
                      opacity: clamp(sp * 2, 0, 1),
                      transform: `translate3d(0, ${(12 * (1 - sp)).toFixed(1)}px, 0)`,
                    }}
                  >
                    <div className="text-[28px] font-black text-[#111827]" style={{ fontFamily: look.fontDisplay }}>
                      <RollingMetricText value={st.value} t={t} startSec={0.28 + idx * 0.12} endSec={0.95} />
                    </div>
                    <div className="text-[19px] font-semibold text-[#4B5563]">{st.label}</div>
                  </div>
                );
              })}
            </div>
          )}

          <AnimatedMouseCursor
            t={t}
            waypoints={[
              { t: 0.18, x: 78, y: 74 },
              { t: 0.62, x: 54, y: 42, clickAt: 0.62 },
              { t: 1.35, x: 64, y: 50 },
            ]}
          />
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 2. Dot Population Scale (100 crisp dots + animated cursor glide + magnifying callout)
const DotPopulationScale: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const pct = clamp(Number(beat.matrixHighlightPct ?? 20), 2, 98);
  const totalDots = 100;
  const activeCount = Math.max(1, Math.round((pct / 100) * totalDots));
  const fillP = seg(t, 0.1, 1.05);
  const currentLit = Math.round(activeCount * smoothstep(fillP));
  const lensP = spring(t - 0.45, 15);
  const callout = beat.matrixCalloutLabel || `${pct} %`;
  const activeRow = Math.min(9, Math.floor(Math.max(0, currentLit - 1) / 10));
  const activeCol = Math.max(0, currentLit - 1) % 10;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div
        className="relative w-full max-w-[850px] rounded-[34px] bg-white px-[36px] py-[32px] border"
        style={{ borderColor: BORDER, boxShadow: CARD_SHADOW }}
      >
        <div className="flex items-center justify-between mb-[18px] pb-[14px] border-b border-[#E5E7EB]">
          <div className="flex items-center gap-[12px]">
            <SmartDomainIcon hintText={`${beat.title} ${callout}`} iconKind="users" size={44} />
            <span className="text-[22px] font-black uppercase tracking-[0.04em] text-[#374151]">
              {beat.screenLabel || 'ÉCHANTILLON 100 UNITÉS'}
            </span>
          </div>
          <span className="px-[14px] py-[5px] rounded-[10px] bg-[#EFF6FF] text-[#007AFF] text-[22px] font-black tabular-nums">
            {currentLit} / {totalDots}
          </span>
        </div>

        <div className="relative grid grid-cols-10 gap-[14px] place-items-center py-[6px]">
          {Array.from({ length: totalDots }, (_, i) => {
            const isLit = i < currentLit;
            const isFrontier = i === currentLit - 1 && fillP < 0.99;
            return (
              <span
                key={i}
                className="w-[24px] h-[24px] rounded-full"
                style={{
                  backgroundColor: isLit ? BLUE : '#E5E7EB',
                  boxShadow: isFrontier ? '0 0 0 5px rgba(0,122,255,0.28)' : 'none',
                  transform: `scale(${isFrontier ? 1.24 : isLit ? 1.1 : 0.92})`,
                }}
              />
            );
          })}

          <AnimatedMouseCursor
            t={t}
            waypoints={[
              { t: 0.08, x: 10, y: 12 },
              { t: 0.72, x: 14 + activeCol * 7.8, y: 12 + activeRow * 8.2, clickAt: 0.72 },
              { t: 1.4, x: 76, y: 84 },
            ]}
          />
        </div>

        <div
          className="mt-[22px] flex items-center justify-between rounded-[22px] px-[24px] py-[16px]"
          style={{
            backgroundColor: '#EFF6FF',
            border: '2px solid rgba(0, 122, 255, 0.28)',
            opacity: clamp(lensP * 1.8, 0, 1),
            transform: `translate3d(0, ${(16 * (1 - lensP)).toFixed(1)}px, 0)`,
          }}
        >
          <div className="flex items-center gap-[12px]">
            <NotoSvgIcon name="search" size={34} />
            <span className="text-[28px] font-extrabold text-[#111827]">{callout}</span>
          </div>
          <span className="text-[44px] font-black tabular-nums" style={{ color: BLUE, fontFamily: look.fontDisplay }}>
            <RollingMetricText value={`${pct} %`} t={t} startSec={0.2} endSec={1.0} />
          </span>
        </div>
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 3. Paper Receipt / Payslip (Serrated Thermal Paper + Animated Highlight / Strike + Rolling Total)
const PaperReceiptPayslip: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const items =
    beat.receiptItems && beat.receiptItems.length > 0
      ? beat.receiptItems
      : [
          { label: beat.leftCard?.label || 'Montant brut', amount: beat.leftCard?.value || '—', tone: 'neutral' as const },
          { label: beat.rightCard?.label || 'Impact net', amount: beat.rightCard?.value || beat.statValue || '—', highlight: true, tone: 'positive' as const },
        ];
  const cardP = spring(t, 15);
  const totalP = spring(t - 0.55, 14);
  const totalValue = beat.receiptTotalValue || beat.statValue;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div
        className="relative w-full max-w-[780px] bg-[#FFFDF8] px-[38px] pt-[30px] pb-[40px] border-2"
        style={{
          borderColor: 'rgba(17, 24, 39, 0.16)',
          borderRadius: '26px 26px 8px 8px',
          boxShadow: CARD_SHADOW,
          opacity: clamp(cardP * 1.8, 0, 1),
          transform: `translate3d(0, ${(28 * (1 - cardP)).toFixed(1)}px, 0)`,
        }}
      >
        <div className="flex items-center justify-between pb-[14px] border-b-2 border-dashed border-[#D1D5DB]">
          <div className="flex items-center gap-[12px]">
            <SmartDomainIcon hintText={`${beat.screenLabel || ''} ${beat.sourceLabel || ''}`} iconKind="bank" size={40} />
            <span className="text-[22px] font-black tracking-[0.06em] uppercase text-[#4B5563]">
              {beat.screenLabel || 'RELEVÉ DÉTAILLÉ'}
            </span>
          </div>
          <span className="px-[12px] py-[4px] rounded-[8px] bg-[#F3F4F6] font-mono text-[20px] font-bold text-[#111827]">
            {beat.sourceLabel || beat.dateBadge || '2026'}
          </span>
        </div>

        <div className="divide-y divide-dashed divide-[#E5E7EB] my-[6px]">
          {items.slice(0, 5).map((row, idx) => {
            const rowP = spring(t - idx * 0.13, 16);
            const isNeg = row.tone === 'negative';
            const color = isNeg ? '#DC2626' : row.tone === 'positive' ? '#059669' : INK;
            return (
              <div
                key={idx}
                className="flex items-center justify-between py-[14px] gap-[18px]"
                style={{
                  opacity: clamp(rowP * 2, 0, 1),
                  transform: `translate3d(${(-16 * (1 - rowP)).toFixed(1)}px, 0, 0)`,
                }}
              >
                <span className="text-[27px] font-bold text-[#1F2937] leading-[1.22]">
                  {row.highlight ? (
                    <EditorialHighlighterSpan text={row.label} t={t} startSec={0.28 + idx * 0.12} endSec={0.85 + idx * 0.12} />
                  ) : isNeg ? (
                    <AnimatedStrikeSpan text={row.label} t={t} startSec={0.35 + idx * 0.12} endSec={0.82 + idx * 0.12} />
                  ) : (
                    row.label
                  )}
                </span>
                <span className="text-[32px] font-black shrink-0 tabular-nums" style={{ color, fontFamily: look.fontDisplay }}>
                  <RollingMetricText value={row.amount} t={t} startSec={0.14 + idx * 0.1} endSec={0.78 + idx * 0.1} />
                </span>
              </div>
            );
          })}
        </div>

        {(totalValue || beat.receiptTotalLabel) && (
          <div
            className="mt-[12px] rounded-[18px] px-[24px] py-[16px] flex items-center justify-between"
            style={{
              backgroundColor: BLUE,
              color: '#FFFFFF',
              opacity: clamp(totalP * 2, 0, 1),
              transform: `scale(${(0.94 + 0.06 * totalP).toFixed(3)})`,
              boxShadow: '0 14px 30px -10px rgba(0, 122, 255, 0.45)',
            }}
          >
            <span className="text-[28px] font-extrabold">{beat.receiptTotalLabel || 'Total réel'}</span>
            <span className="text-[38px] font-black tabular-nums" style={{ fontFamily: look.fontDisplay }}>
              <RollingMetricText value={totalValue || '—'} t={t} startSec={0.5} endSec={1.25} />
            </span>
          </div>
        )}

        {/* Serrated receipt bottom edge */}
        <div
          className="absolute left-0 right-0 -bottom-[10px] h-[12px] pointer-events-none"
          style={{
            background:
              'linear-gradient(135deg, #FFFDF8 50%, transparent 50%) -8px 0/16px 12px repeat-x, linear-gradient(225deg, #FFFDF8 50%, transparent 50%) -8px 0/16px 12px repeat-x',
          }}
        />
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 4. Countdown Calendar Stamp (Weekly Header + Padlocks + Cursor Clicking Deadline + Stamp Slam)
const CountdownCalendarStamp: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const month = beat.calendarMonth || beat.dateBadge || 'ÉCHÉANCE';
  const year = beat.calendarYear || '2026';
  const marked = new Set(beat.calendarDaysMarked || [1, 8, 15, 22]);
  const hiDay = beat.calendarHighlightDay || 20;
  const cardP = spring(t, 15);
  const stampP = spring(t - 0.56, 20);
  const stamp = beat.stampWord || 'VERROUILLÉ';

  const hiCol = (hiDay - 1) % 7;
  const hiRow = Math.floor((hiDay - 1) / 7);
  const clickHit = t >= 0.48;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div
        className="relative w-full max-w-[820px] rounded-[32px] bg-white p-[30px] border"
        style={{
          borderColor: BORDER,
          boxShadow: CARD_SHADOW,
          opacity: clamp(cardP * 1.8, 0, 1),
          transform: `translate3d(0, ${(24 * (1 - cardP)).toFixed(1)}px, 0)`,
        }}
      >
        <div className="flex items-center justify-between pb-[14px] border-b border-[#E5E7EB]">
          <div className="flex items-center gap-[12px]">
            <NotoSvgIcon name="calendar" size={38} />
            <span className="text-[32px] font-black uppercase tracking-[-0.02em] text-[#111827]">
              {month} {year}
            </span>
          </div>
          <span
            className="px-[18px] py-[6px] rounded-[12px] text-[24px] font-black text-white"
            style={{ backgroundColor: BLUE }}
          >
            JOUR {hiDay}
          </span>
        </div>

        <div className="grid grid-cols-7 gap-[8px] mt-[14px] text-center">
          {['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((wd, idx) => (
            <span key={idx} className="text-[18px] font-black text-[#6B7280] uppercase">
              {wd}
            </span>
          ))}
        </div>

        <div className="relative grid grid-cols-7 gap-[10px] mt-[8px]">
          {Array.from({ length: 28 }, (_, i) => {
            const d = i + 1;
            const isHi = d === hiDay;
            const isMarked = marked.has(d);
            const dayAppear = spring(t - i * 0.014, 18);
            const activePress = isHi && t >= 0.44 && t <= 0.62 ? 0.92 : 1;
            return (
              <div
                key={d}
                className="relative h-[54px] rounded-[14px] flex items-center justify-center text-[24px] font-extrabold border"
                style={{
                  backgroundColor: isHi ? (clickHit ? BLUE : '#DBEAFE') : isMarked ? '#FEF2F2' : '#F9FAFB',
                  borderColor: isHi ? BLUE : isMarked ? '#FCA5A5' : '#E5E7EB',
                  color: isHi ? (clickHit ? '#FFFFFF' : BLUE) : isMarked ? '#DC2626' : '#374151',
                  opacity: clamp(dayAppear * 2, 0, 1),
                  transform: `scale(${activePress})`,
                }}
              >
                {d}
                {isMarked && !isHi && (
                  <span className="absolute -top-[6px] -right-[6px] w-[20px] h-[20px] rounded-full bg-white border border-[#FCA5A5] flex items-center justify-center">
                    <NotoSvgIcon name="locked" size={12} />
                  </span>
                )}
              </div>
            );
          })}

          <AnimatedMouseCursor
            t={t}
            waypoints={[
              { t: 0.14, x: 18, y: 20 },
              { t: 0.48, x: 9 + hiCol * 13.8, y: 14 + hiRow * 24, clickAt: 0.48 },
              { t: 1.4, x: 84, y: 92 },
            ]}
          />
        </div>

        <div className="mt-[18px] flex items-center justify-between gap-[16px]">
          <span className="text-[25px] font-bold text-[#374151]">
            {beat.calendarNote || beat.statLabel || beat.shortLabel}
          </span>
          <span
            className="px-[22px] py-[8px] rounded-[12px] border-2 text-[25px] font-black uppercase shrink-0"
            style={{
              backgroundColor: '#FEF2F2',
              borderColor: '#DC2626',
              color: '#DC2626',
              opacity: clamp(stampP * 2, 0, 1),
              transform: `scale(${lerp(1.42, 1, stampP).toFixed(3)}) rotate(-4deg)`,
            }}
          >
            {stamp}
          </span>
        </div>
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 5. Balance Scale Duel (Dynamic SVG Fulcrum + Suspension Cables + Weighted Rolling Metric Cards)
const BalanceScaleDuel: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const left = beat.leftCard || beat.comparisonLeft || { label: 'Côté A', value: '—', sub: '' };
  const right = beat.rightCard || beat.comparisonRight || { label: 'Côté B', value: '—', sub: '' };
  const p = spring(t, 14);
  const tiltDir = beat.scaleTilt === 'left' ? -11 : beat.scaleTilt === 'balanced' ? 0 : 11;
  const angleDeg = lerp(0, tiltDir, spring(t - 0.25, 11));
  const rad = (angleDeg * Math.PI) / 180;
  const dyLeft = Math.sin(-rad) * 26;
  const dyRight = Math.sin(rad) * 26;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div
        className="w-full max-w-[880px] rounded-[34px] bg-white p-[34px] border"
        style={{
          borderColor: BORDER,
          boxShadow: CARD_SHADOW,
          opacity: clamp(p * 1.8, 0, 1),
        }}
      >
        <div className="flex justify-center mb-[12px]">
          <svg width="560" height="106" viewBox="0 0 560 106" className="overflow-visible">
            {/* Fulcrum pedestal */}
            <polygon points="280,44 252,96 308,96" fill="#111827" />
            <rect x="234" y="92" width="92" height="10" rx="5" fill="#111827" />
            {/* Tilting beam + suspension cords */}
            <g transform={`rotate(${angleDeg.toFixed(2)} 280 44)`}>
              <line x1="76" y1="44" x2="76" y2="86" stroke="#DC2626" strokeWidth="4" strokeDasharray="5 4" />
              <line x1="484" y1="44" x2="484" y2="86" stroke="#007AFF" strokeWidth="4" strokeDasharray="5 4" />
              <rect x="52" y="36" width="456" height="16" rx="8" fill="#111827" />
              <circle cx="76" cy="44" r="14" fill="#DC2626" stroke="#FFFFFF" strokeWidth="4" />
              <circle cx="484" cy="44" r="14" fill="#007AFF" stroke="#FFFFFF" strokeWidth="4" />
            </g>
            <circle cx="280" cy="44" r="11" fill="#F59E0B" stroke="#FFFFFF" strokeWidth="3" />
          </svg>
        </div>

        <div className="grid grid-cols-2 gap-[22px]">
          <div
            className="rounded-[24px] bg-[#FEF2F2] border-2 border-[#FCA5A5] p-[26px]"
            style={{ transform: `translate3d(0, ${dyLeft.toFixed(1)}px, 0)` }}
          >
            <div className="flex items-center justify-between gap-[10px]">
              <span className="text-[23px] font-extrabold text-[#991B1B] uppercase">{left.label}</span>
              <SmartDomainIcon hintText={`${left.label} risque`} iconKind="warning" size={38} />
            </div>
            <div className="mt-[8px] text-[48px] font-black text-[#DC2626] tabular-nums" style={{ fontFamily: look.fontDisplay }}>
              <RollingMetricText value={left.value} t={t} startSec={0.14} endSec={0.88} />
            </div>
            {'sub' in left && left.sub && (
              <div className="mt-[8px] text-[23px] font-semibold text-[#7F1D1D]">{left.sub}</div>
            )}
          </div>
          <div
            className="rounded-[24px] bg-[#EFF6FF] border-2 border-[#93C5FD] p-[26px]"
            style={{ transform: `translate3d(0, ${dyRight.toFixed(1)}px, 0)` }}
          >
            <div className="flex items-center justify-between gap-[10px]">
              <span className="text-[23px] font-extrabold text-[#1E3A8A] uppercase">{right.label}</span>
              <SmartDomainIcon hintText={`${right.label} gain`} iconKind="shield" size={38} />
            </div>
            <div className="mt-[8px] text-[48px] font-black tabular-nums" style={{ color: BLUE, fontFamily: look.fontDisplay }}>
              <RollingMetricText value={right.value} t={t} startSec={0.18} endSec={0.92} />
            </div>
            {'sub' in right && right.sub && (
              <div className="mt-[8px] text-[23px] font-semibold text-[#1E40AF]">{right.sub}</div>
            )}
          </div>
        </div>
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 6. Trap & Barrier Alert (Dark Security Window + Animated Hazard Stripes + Lock Snap)
const TrapBarrierAlert: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const badge = beat.barrierBadge || beat.stampWord || 'BLOCAGE';
  const ruleText = beat.barrierRuleText || beat.quoteText || beat.statLabel || beat.spokenLine.slice(0, 78);
  const bullets = (beat.bullets || []).slice(0, 3);
  const lockDrop = spring(t - 0.18, 18);
  const stripeOffset = (t * 48) % 32;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <MacWindowFrame
        dark
        titleBadge={beat.screenLabel || 'ALERTE SYSTÈME'}
        t={t}
        maxWidthClass="max-w-[850px]"
        rightBadge={
          <span className="px-[14px] py-[4px] rounded-[9px] bg-[#DC2626] text-white text-[18px] font-black uppercase">
            {badge}
          </span>
        }
      >
        {/* Animated diagonal warning barrier bar */}
        <div
          className="h-[14px] w-full"
          style={{
            backgroundImage:
              'repeating-linear-gradient(-45deg, #DC2626 0px, #DC2626 16px, #1F2937 16px, #1F2937 32px)',
            backgroundPosition: `${stripeOffset.toFixed(1)}px 0`,
          }}
        />

        <div className="relative p-[34px]">
          <div className="flex items-center justify-between gap-[16px] pb-[18px] border-b border-white/15">
            <div className="flex items-center gap-[14px]">
              <div
                className="w-[56px] h-[56px] rounded-[16px] bg-[#DC2626] flex items-center justify-center shrink-0"
                style={{ transform: `scale(${lerp(1.25, 1, lockDrop).toFixed(3)})` }}
              >
                <NotoSvgIcon name="locked" size={32} />
              </div>
              <div>
                <div className="text-[18px] font-bold uppercase tracking-[0.06em] text-[#FCA5A5]">
                  Protection active
                </div>
                <div className="text-[28px] font-black tracking-[0.04em] uppercase text-white">
                  {badge}
                </div>
              </div>
            </div>
            {beat.dateBadge && (
              <span className="px-[14px] py-[6px] rounded-[10px] bg-white/10 text-[22px] font-bold text-white/85">
                {beat.dateBadge}
              </span>
            )}
          </div>

          <div className="mt-[20px] text-[33px] font-extrabold leading-[1.28] text-white">
            {ruleText}
          </div>

          {bullets.length > 0 && (
            <div className="mt-[20px] space-y-[10px]">
              {bullets.map((b, i) => {
                const bp = spring(t - (0.28 + i * 0.14), 16);
                return (
                  <div
                    key={i}
                    className="flex items-center gap-[12px] text-[24px] font-semibold text-white/90"
                    style={{
                      opacity: clamp(bp * 2, 0, 1),
                      transform: `translate3d(${(-12 * (1 - bp)).toFixed(1)}px, 0, 0)`,
                    }}
                  >
                    <NotoSvgIcon name="warning" size={24} />
                    <span>{b}</span>
                  </div>
                );
              })}
            </div>
          )}

          <AnimatedMouseCursor
            t={t}
            waypoints={[
              { t: 0.2, x: 75, y: 78 },
              { t: 0.65, x: 86, y: 12, clickAt: 0.65 },
            ]}
          />
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 7. Hydraulic Compressor (Physical Piston Beam Crushing Before Card + Rolling Target Value)
const HydraulicCompressor: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const fromVal = beat.compressorFrom || beat.leftCard?.value || '100 %';
  const toVal = beat.compressorTo || beat.rightCard?.value || beat.statValue || '20 %';
  const unitLabel = beat.compressorUnitLabel || beat.statLabel || beat.shortLabel;
  const pressP = seg(t, 0.18, 0.96);
  const crush = smoothstep(pressP);

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div
        className="w-full max-w-[850px] rounded-[34px] bg-white p-[34px] border"
        style={{ borderColor: BORDER, boxShadow: CARD_SHADOW }}
      >
        <div className="flex items-center justify-between mb-[16px]">
          <span className="text-[24px] font-black uppercase tracking-[0.04em] text-[#4B5563]">
            {unitLabel}
          </span>
          <span className="px-[14px] py-[4px] rounded-[10px] bg-[#111827] text-white font-mono text-[19px] font-bold">
            COMPRESSION {(crush * 100).toFixed(0)}%
          </span>
        </div>

        <div className="relative rounded-[24px] bg-[#F3F4F6] p-[26px] border border-[#E5E7EB] flex flex-col items-center overflow-hidden">
          {/* Dual vertical hydraulic rods */}
          <div className="w-full flex justify-between px-[68px]">
            <div className="w-[18px] bg-[#9CA3AF] rounded-t-[4px]" style={{ height: `${(12 + crush * 28).toFixed(1)}px` }} />
            <div className="w-[18px] bg-[#9CA3AF] rounded-t-[4px]" style={{ height: `${(12 + crush * 28).toFixed(1)}px` }} />
          </div>

          <div
            className="w-full h-[30px] rounded-[12px] bg-[#14161B] mb-[18px] flex items-center justify-center border border-white/10"
            style={{ boxShadow: '0 8px 18px rgba(17,24,39,0.25)' }}
          >
            <div className="w-[140px] h-[8px] rounded-full" style={{ backgroundColor: BLUE }} />
          </div>

          <div className="w-full flex items-center justify-around gap-[22px] py-[10px]">
            <div
              className="rounded-[22px] bg-[#FEE2E2] border-2 border-[#EF4444] px-[30px] py-[18px] text-center origin-bottom"
              style={{
                transform: `scaleY(${lerp(1.06, 0.78, crush).toFixed(3)}) scaleX(${lerp(1, 1.06, crush).toFixed(3)})`,
                opacity: lerp(1, 0.68, crush),
              }}
            >
              <div className="text-[21px] font-extrabold text-[#991B1B] uppercase">Avant</div>
              <div className="text-[52px] font-black text-[#DC2626]" style={{ fontFamily: look.fontDisplay }}>
                <AnimatedStrikeSpan text={fromVal} t={t} startSec={0.35} endSec={0.88} />
              </div>
            </div>

            <div className="text-[46px] font-black" style={{ color: BLUE }}>→</div>

            <div
              className="rounded-[22px] px-[36px] py-[22px] text-center text-white"
              style={{
                backgroundColor: BLUE,
                transform: `scale(${lerp(0.88, 1.08, crush).toFixed(3)})`,
                boxShadow: '0 20px 42px -10px rgba(0, 122, 255, 0.5)',
              }}
            >
              <div className="text-[21px] font-extrabold uppercase opacity-90">Réel</div>
              <div className="text-[62px] font-black tabular-nums" style={{ fontFamily: look.fontDisplay }}>
                <RollingMetricText value={toVal} t={t} startSec={0.22} endSec={0.95} />
              </div>
            </div>
          </div>
        </div>
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 8. Scrolling Checklist Spotlight (Reference Video 5: Rolling Index 01/XX + Cursor + Floating Spotlight Card)
const ScrollingChecklistSpotlight: React.FC<PrimitiveRenderProps> = ({ beat, t, span, look, layout }) => {
  const items = (beat.bullets && beat.bullets.length > 0 ? beat.bullets : beat.steps || [beat.shortLabel]).slice(0, 5);
  const progress = clamp(t / Math.max(1, span - 0.3), 0, 0.999);
  const activeIdx = Math.min(items.length - 1, Math.floor(progress * items.length));
  const targetY = 14 + (activeIdx / Math.max(1, items.length - 1)) * 72;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <MacWindowFrame
        url={beat.uiUrl}
        titleBadge={beat.screenLabel || 'CHECKLIST LIVE'}
        t={t}
        maxWidthClass="max-w-[900px]"
        rightBadge={
          <span className="px-[12px] py-[4px] rounded-[9px] bg-[#EFF6FF] text-[#007AFF] font-mono text-[19px] font-black">
            0{activeIdx + 1} / 0{items.length}
          </span>
        }
      >
        <div className="relative p-[28px] grid grid-cols-12 gap-[22px] items-stretch">
          <div className="col-span-7 space-y-[10px]">
            {items.map((txt, idx) => {
              const isActive = idx === activeIdx;
              const isDone = idx < activeIdx;
              return (
                <div
                  key={idx}
                  className="rounded-[16px] px-[18px] py-[13px] flex items-center gap-[14px] border"
                  style={{
                    backgroundColor: isActive ? '#EFF6FF' : isDone ? '#F0FDF4' : '#F9FAFB',
                    borderColor: isActive ? BLUE : isDone ? '#86EFAC' : '#E5E7EB',
                    transform: isActive ? 'translate3d(8px, 0, 0)' : 'none',
                  }}
                >
                  <span
                    className="w-[38px] h-[38px] rounded-[11px] flex items-center justify-center text-[20px] font-black shrink-0"
                    style={{
                      backgroundColor: isActive ? BLUE : isDone ? '#10B981' : '#E5E7EB',
                      color: isActive || isDone ? '#FFFFFF' : '#4B5563',
                    }}
                  >
                    {isDone ? '✓' : `0${idx + 1}`}
                  </span>
                  <span className="text-[24px] font-bold leading-[1.22] text-[#111827]">{txt}</span>
                </div>
              );
            })}
          </div>

          <div className="col-span-5 rounded-[24px] bg-[#12141B] text-white p-[26px] flex flex-col justify-between min-h-[290px]">
            <div className="flex items-center justify-between gap-[10px]">
              <span className="text-[21px] font-black tracking-[0.06em] uppercase text-[#60A5FA]">
                POINT 0{activeIdx + 1} / 0{items.length}
              </span>
              <SmartDomainIcon hintText={items[activeIdx] || beat.title} size={42} />
            </div>
            <div className="text-[31px] font-extrabold leading-[1.24] my-[14px]">
              {items[activeIdx]}
            </div>
            <div>
              <div className="h-[10px] w-full rounded-full bg-white/15 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(((activeIdx + 1) / items.length) * 100).toFixed(0)}%`,
                    backgroundColor: BLUE,
                  }}
                />
              </div>
              {beat.sourceLabel && (
                <div className="mt-[10px] text-[18px] font-semibold text-white/60">{beat.sourceLabel}</div>
              )}
            </div>
          </div>

          <AnimatedMouseCursor
            t={t}
            waypoints={[
              { t: 0.08, x: 26, y: 18 },
              { t: span * 0.45, x: 34, y: targetY, clickAt: span * 0.45 },
              { t: span * 0.82, x: 42, y: targetY },
            ]}
          />
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 9. Radial Mindmap Hub (Glowing Hub + Dashed Splines + Traveling Data Pulses + Peripheral Cards)
const RadialMindmapHub: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const center = beat.mindmapCenter || beat.shortLabel || 'CŒUR';
  const nodes: Array<{ label: string; detail?: string }> =
    beat.mindmapNodes && beat.mindmapNodes.length > 0
      ? beat.mindmapNodes.slice(0, 4)
      : (beat.bullets || []).slice(0, 4).map((b) => ({ label: b }));
  const p = spring(t, 14);
  const pulseFrac = (t * 0.85) % 1;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div
        className="w-full max-w-[880px] rounded-[34px] bg-white p-[32px] border flex flex-col items-center"
        style={{ borderColor: BORDER, boxShadow: CARD_SHADOW, opacity: clamp(p * 1.8, 0, 1) }}
      >
        <div
          className="px-[30px] py-[16px] rounded-[22px] text-[32px] font-black text-white flex items-center gap-[14px]"
          style={{
            backgroundColor: BLUE,
            fontFamily: look.fontDisplay,
            boxShadow: '0 16px 34px -8px rgba(0, 122, 255, 0.5)',
          }}
        >
          <SmartDomainIcon hintText={`${center} ${beat.title}`} iconKind="brain" size={44} />
          <span>{center}</span>
        </div>

        <svg width="700" height="72" viewBox="0 0 700 72" className="overflow-visible">
          {nodes.map((_, i) => {
            const count = nodes.length;
            const targetX = count === 1 ? 350 : 72 + (i / (count - 1)) * 556;
            const lineP = smoothstep(seg(t, 0.12 + i * 0.1, 0.42 + i * 0.1));
            const dotT = clamp((pulseFrac - i * 0.08 + 1) % 1, 0, 1);
            const omt = 1 - dotT;
            // Cubic Bezier evaluation for P0(350,0), P1(350,36), P2(targetX,34), P3(targetX,72)
            const cx =
              omt * omt * omt * 350 +
              3 * omt * omt * dotT * 350 +
              3 * omt * dotT * dotT * targetX +
              dotT * dotT * dotT * targetX;
            const cy =
              3 * omt * omt * dotT * 36 +
              3 * omt * dotT * dotT * 34 +
              dotT * dotT * dotT * 72;

            return (
              <g key={i}>
                <path
                  d={`M 350 0 C 350 36, ${targetX.toFixed(0)} 34, ${targetX.toFixed(0)} 72`}
                  fill="none"
                  stroke="#BFDBFE"
                  strokeWidth="4"
                  strokeDasharray="8 6"
                />
                <path
                  d={`M 350 0 C 350 36, ${targetX.toFixed(0)} 34, ${targetX.toFixed(0)} 72`}
                  fill="none"
                  stroke={BLUE}
                  strokeWidth="4.5"
                  strokeDasharray="360"
                  strokeDashoffset={(360 * (1 - lineP)).toFixed(1)}
                />
                {lineP > 0.7 && (
                  <circle cx={cx} cy={cy} r="6.5" fill="#111827" stroke={BLUE} strokeWidth="3" />
                )}
              </g>
            );
          })}
        </svg>

        <div
          className="grid gap-[14px] w-full"
          style={{ gridTemplateColumns: `repeat(${Math.max(2, nodes.length)}, minmax(0, 1fr))` }}
        >
          {nodes.map((n, i) => {
            const np = spring(t - (0.18 + i * 0.12), 16);
            return (
              <div
                key={i}
                className="rounded-[22px] bg-[#F8FAFC] border border-[#CBD5E1] p-[18px] text-center flex flex-col items-center"
                style={{
                  opacity: clamp(np * 2, 0, 1),
                  transform: `translate3d(0, ${(16 * (1 - np)).toFixed(1)}px, 0)`,
                }}
              >
                <div className="mb-[8px]">
                  <SmartDomainIcon hintText={`${n.label} ${n.detail || ''}`} size={36} />
                </div>
                <div className="text-[24px] font-extrabold text-[#111827] leading-[1.2]">{n.label}</div>
                {n.detail && (
                  <div className="mt-[6px] text-[20px] font-bold" style={{ color: BLUE }}>
                    {n.detail}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 10. Audit Table Detector (MacWindowFrame + Laser Scan + Cursor + Animated Strike / Green Check)
const AuditTableDetector: React.FC<PrimitiveRenderProps> = ({ beat, t, span, look, layout }) => {
  const rows =
    beat.auditRows && beat.auditRows.length > 0
      ? beat.auditRows.slice(0, 4)
      : (beat.bullets || []).slice(0, 3).map((b, i) => ({
          label: b,
          detail: '',
          status: (i === 0 ? 'alert' : 'ok') as 'alert' | 'ok',
          badge: i === 0 ? 'ALERTE' : 'VALIDÉ',
        }));

  const scanP = seg(t, 0.12, Math.min(1.5, span * 0.68));
  const alertCount = rows.filter((r) => r.status === 'alert').length;
  const isFull = layout === 'fullscreen';

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <MacWindowFrame
        url={beat.uiUrl || 'audit.systeme.fr/scan'}
        titleBadge={beat.screenLabel || 'INSPECTION'}
        t={t}
        maxWidthClass="max-w-[880px]"
        rightBadge={
          <span
            className="px-[14px] py-[5px] rounded-[10px] text-[18px] font-black uppercase"
            style={{
              backgroundColor: alertCount > 0 ? '#FEF2F2' : '#ECFDF5',
              color: alertCount > 0 ? '#DC2626' : '#059669',
            }}
          >
            {alertCount > 0 ? `${alertCount} alerte` : 'Conforme'}
          </span>
        }
      >
        <div className={`relative ${isFull ? 'p-[30px] space-y-[15px]' : 'p-[24px] space-y-[12px]'}`}>
          {scanP < 0.99 && (
            <div
              className="absolute inset-x-0 h-[4px] bg-[#007AFF] pointer-events-none z-20"
              style={{
                top: `${(8 + scanP * 84).toFixed(1)}%`,
                boxShadow: '0 0 18px rgba(0, 122, 255, 0.78)',
              }}
            />
          )}

          {rows.map((r, idx) => {
            const rp = spring(t - idx * 0.16, 16);
            const isAlert = r.status === 'alert';
            const isRemoved = r.status === 'removed';
            const bg = isAlert ? '#FEF2F2' : isRemoved ? '#F3F4F6' : '#ECFDF5';
            const fg = isAlert ? '#DC2626' : isRemoved ? '#4B5563' : '#059669';
            return (
              <div
                key={idx}
                className={`rounded-[20px] px-[22px] border flex items-center justify-between gap-[16px] ${isFull ? 'py-[19px]' : 'py-[15px]'}`}
                style={{
                  backgroundColor: '#FFFFFF',
                  borderColor: isAlert ? '#FCA5A5' : '#E5E7EB',
                  opacity: clamp(rp * 2, 0, 1),
                  transform: `translate3d(0, ${(14 * (1 - rp)).toFixed(1)}px, 0)`,
                }}
              >
                <div className="flex items-center gap-[14px] min-w-0">
                  <NotoSvgIcon name={isAlert ? 'warning' : isRemoved ? 'cross' : 'check'} size={30} />
                  <div className="min-w-0">
                    <div className={`text-[28px] font-extrabold leading-[1.2] ${isRemoved ? 'text-[#6B7280]' : 'text-[#111827]'}`}>
                      {isRemoved ? (
                        <AnimatedStrikeSpan text={r.label} t={t} startSec={0.28 + idx * 0.14} endSec={0.78 + idx * 0.14} />
                      ) : (
                        r.label
                      )}
                    </div>
                    {r.detail && <div className="text-[21px] font-medium text-[#6B7280] mt-[2px]">{r.detail}</div>}
                  </div>
                </div>
                <span
                  className="px-[18px] py-[8px] rounded-[12px] text-[20px] font-black uppercase shrink-0"
                  style={{ backgroundColor: bg, color: fg }}
                >
                  {r.badge}
                </span>
              </div>
            );
          })}

          <AnimatedMouseCursor
            t={t}
            waypoints={[
              { t: 0.14, x: 24, y: 20 },
              { t: 0.62, x: 64, y: 36, clickAt: 0.62 },
              { t: 1.28, x: 72, y: 74 },
            ]}
          />
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 11. Profile Objection Deck (Crisp Profile Cards + SVG Domain Icons + Rolling Metrics + Cursor)
const ProfileObjectionDeck: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const isFull = layout === 'fullscreen';
  const cards =
    beat.profileCards && beat.profileCards.length > 0
      ? beat.profileCards.slice(0, 3)
      : [
          {
            name: beat.leftCard?.label || 'Cas 1',
            role: beat.leftCard?.sub || '',
            metric: beat.leftCard?.value || '—',
            quote: beat.quoteText || '',
          },
          {
            name: beat.rightCard?.label || 'Cas 2',
            role: beat.rightCard?.sub || '',
            metric: beat.rightCard?.value || '—',
            quote: '',
          },
        ];

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div className={`relative w-full max-w-[870px] ${isFull ? 'space-y-[18px]' : 'space-y-[14px]'}`}>
        {cards.map((c, idx) => {
          const cp = spring(t - idx * 0.15, 15);
          const isWinner = idx === cards.length - 1;
          return (
            <div
              key={idx}
              className={`rounded-[26px] bg-white px-[28px] border flex items-center justify-between gap-[18px] ${isFull ? 'py-[24px]' : 'py-[19px]'}`}
              style={{
                borderColor: isWinner ? BLUE : BORDER,
                borderWidth: isWinner ? '2px' : '1px',
                boxShadow: CARD_SHADOW,
                opacity: clamp(cp * 2, 0, 1),
                transform: `translate3d(0, ${(20 * (1 - cp)).toFixed(1)}px, 0)`,
              }}
            >
              <div className="flex items-center gap-[18px]">
                <SmartDomainIcon hintText={`${c.name} ${c.role}`} iconKind="users" size={64} />
                <div>
                  <div className="text-[28px] font-black text-[#111827] leading-[1.15]">{c.name}</div>
                  {c.role && <div className="text-[21px] font-semibold text-[#6B7280]">{c.role}</div>}
                  {c.quote && <div className="text-[22px] font-medium text-[#374151] mt-[3px]">“{c.quote}”</div>}
                </div>
              </div>
              <div
                className="text-[42px] font-black shrink-0 tabular-nums"
                style={{ color: isWinner ? BLUE : '#111827', fontFamily: look.fontDisplay }}
              >
                <RollingMetricText value={c.metric} t={t} startSec={0.18 + idx * 0.14} endSec={0.85 + idx * 0.14} />
              </div>
            </div>
          );
        })}

        <AnimatedMouseCursor
          t={t}
          waypoints={[
            { t: 0.22, x: 40, y: 28 },
            { t: 0.85, x: 64, y: 78, clickAt: 0.85 },
          ]}
        />
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 12. Notification Explosion Stamp (iOS/macOS Floating Toasts + Bell SVG + Count Pill + Verdict Slam)
const NotificationExplosionStamp: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const notifs =
    beat.notifItems && beat.notifItems.length > 0
      ? beat.notifItems.slice(0, 3)
      : [{ sender: beat.screenLabel || 'ALERTE', message: beat.statLabel || beat.spokenLine.slice(0, 56), time: 'Maintenant' }];
  const count = beat.notifCount || 'x99+';
  const stamp = beat.stampWord || 'SATURÉ';
  const stampP = spring(t - 0.52, 19);

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div className="relative w-full max-w-[840px] space-y-[12px]">
        <div className="flex items-center justify-between mb-[4px]">
          <span className="px-[16px] py-[6px] rounded-[12px] bg-[#12141B] text-white text-[19px] font-bold uppercase tracking-[0.04em]">
            {beat.screenLabel || 'CENTRE DE NOTIFICATIONS'}
          </span>
          <span className="px-[20px] py-[6px] rounded-full bg-[#DC2626] text-white text-[26px] font-black shadow-lg">
            {count}
          </span>
        </div>

        {notifs.map((n, i) => {
          const np = spring(t - i * 0.13, 16);
          return (
            <div
              key={i}
              className="rounded-[24px] bg-white px-[26px] py-[19px] border flex items-center justify-between gap-[16px]"
              style={{
                borderColor: BORDER,
                boxShadow: CARD_SHADOW,
                opacity: clamp(np * 2, 0, 1),
                transform: `translate3d(0, ${(22 * (1 - np)).toFixed(1)}px, 0) scale(${(0.95 + 0.05 * np).toFixed(3)})`,
              }}
            >
              <div className="flex items-center gap-[16px]">
                <SmartDomainIcon hintText={`${n.sender} ${n.message}`} iconKind="bell" size={48} />
                <div>
                  <div className="text-[23px] font-black text-[#111827]">{n.sender}</div>
                  <div className="text-[25px] font-semibold text-[#374151] mt-[2px]">{n.message}</div>
                </div>
              </div>
              <span className="text-[20px] font-bold text-[#9CA3AF] shrink-0">{n.time || '1m'}</span>
            </div>
          );
        })}

        <div className="pt-[8px] flex justify-end">
          <div
            className="px-[26px] py-[9px] rounded-[16px] border-4 border-[#DC2626] bg-[#FEF2F2] text-[#DC2626] text-[32px] font-black uppercase tracking-[0.06em]"
            style={{
              opacity: clamp(stampP * 2.4, 0, 1),
              transform: `scale(${lerp(1.42, 1, stampP).toFixed(3)}) rotate(-3deg)`,
              fontFamily: look.fontDisplay,
              boxShadow: '0 16px 32px rgba(220, 38, 38, 0.2)',
            }}
          >
            {stamp}
          </div>
        </div>

        <AnimatedMouseCursor
          t={t}
          waypoints={[
            { t: 0.18, x: 48, y: 34 },
            { t: 0.72, x: 68, y: 66, clickAt: 0.72 },
          ]}
        />
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 13. Segmented Quota Slider (Reference Video 4: Progress Track + Draggable Knob + Cursor + Segmented Columns)
const SegmentedQuotaSlider: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const pct = clamp(Number(beat.gaugePct ?? 75), 5, 99);
  const actual = beat.quotaActualLabel || `${pct} % Réel`;
  const planned = beat.quotaPlannedLabel || 'Objectif prévu';
  const bars =
    beat.quotaBars && beat.quotaBars.length > 0
      ? beat.quotaBars
      : [
          { label: 'P1', pct: Math.max(15, pct - 20) },
          { label: 'P2', pct: Math.max(25, pct - 8) },
          { label: 'P3', pct },
          { label: 'P4', pct: Math.min(98, pct + 10) },
        ];
  const sweep = smoothstep(seg(t, 0.12, 1.0));
  const currentSliderPct = clamp(pct * sweep, 2, 99);

  const isFull = layout === 'fullscreen';

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div
        className={`relative w-full max-w-[860px] rounded-[34px] bg-white border ${isFull ? 'p-[36px]' : 'p-[30px]'}`}
        style={{ borderColor: BORDER, boxShadow: CARD_SHADOW }}
      >
        <div className="flex items-center justify-between mb-[14px]">
          <span className="text-[26px] font-bold text-[#6B7280]">{planned}</span>
          <span className="text-[34px] font-black tabular-nums" style={{ color: BLUE, fontFamily: look.fontDisplay }}>
            <RollingMetricText value={actual} t={t} startSec={0.0} endSec={0.85} />
          </span>
        </div>

        {/* Continuous horizontal track + sliding thumb */}
        <div className="relative w-full h-[38px] rounded-full bg-[#F3F4F6] p-[4px] mb-[24px] border border-[#E5E7EB]">
          <div
            className="h-full rounded-full"
            style={{
              width: `${currentSliderPct.toFixed(1)}%`,
              background: pct > 75 ? 'linear-gradient(90deg, #007AFF, #DC2626)' : BLUE,
            }}
          />
          <div
            className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-[44px] h-[44px] rounded-full bg-white border-4 border-[#111827]"
            style={{
              left: `${currentSliderPct.toFixed(1)}%`,
              boxShadow: '0 6px 14px rgba(17,24,39,0.28)',
            }}
          />
        </div>

        {/* Segmented vertical columns */}
        <div className="grid gap-[14px]" style={{ gridTemplateColumns: `repeat(${bars.length}, minmax(0, 1fr))` }}>
          {bars.map((b, i) => {
            const fill = clamp(b.pct * sweep, 0, 100);
            const barColor = b.pct > 80 ? '#DC2626' : b.pct > 55 ? '#F59E0B' : '#10B981';
            return (
              <div key={i} className="rounded-[18px] bg-[#F9FAFB] p-[14px] border border-[#E5E7EB] text-center">
                <div className={`${isFull ? 'h-[124px]' : 'h-[100px]'} flex items-end justify-center mb-[8px]`}>
                  <div
                    className="w-[46px] rounded-t-[10px]"
                    style={{ height: `${Math.max(12, fill)}%`, backgroundColor: barColor }}
                  />
                </div>
                <div className="text-[24px] font-black text-[#111827] tabular-nums">{Math.round(fill)} %</div>
                <div className="text-[19px] font-semibold text-[#6B7280]">{b.label}</div>
              </div>
            );
          })}
        </div>

        <AnimatedMouseCursor
          t={t}
          waypoints={[
            { t: 0.08, x: 14, y: 31 },
            { t: 1.0, x: 4.5 + currentSliderPct * 0.91, y: 31, clickAt: 1.0 },
          ]}
        />
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 14. Hand-Drawn Marker Highlight (Safari Source Window + Yellow Highlighter Sweep + Cursor)
const HandDrawnMarkerHighlight: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const quote = beat.quoteText || beat.newsHeadline || beat.spokenLine;
  const hi = beat.quoteHighlight || beat.newsHighlightPhrase || '';
  const source = beat.sourceLabel || beat.newsPublication || 'Document officiel';

  const renderHighlightedText = () => {
    if (!hi || !quote.toLowerCase().includes(hi.toLowerCase())) {
      return quote;
    }
    const idx = quote.toLowerCase().indexOf(hi.toLowerCase());
    const before = quote.slice(0, idx);
    const match = quote.slice(idx, idx + hi.length);
    const after = quote.slice(idx + hi.length);

    return (
      <>
        {before}
        <EditorialHighlighterSpan text={match} t={t} startSec={0.28} endSec={1.08} />
        {after}
      </>
    );
  };

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <MacWindowFrame
        url={beat.uiUrl || buildCleanDomainUrl(source, 'rapport')}
        titleBadge={source}
        t={t}
        maxWidthClass="max-w-[850px]"
        rightBadge={
          beat.dateBadge ? (
            <span className="px-[12px] py-[4px] rounded-[9px] bg-[#FEF3C7] text-[#92400E] text-[18px] font-black">
              {beat.dateBadge}
            </span>
          ) : undefined
        }
      >
        <div className="relative bg-[#FFFDF9] p-[34px]">
          <div className="flex items-center gap-[12px] pb-[14px] border-b border-[#E5E7EB] mb-[18px]">
            <SmartDomainIcon hintText={`${source} ${quote}`} iconKind="newspaper" size={42} />
            <span className="text-[23px] font-black uppercase tracking-[0.04em]" style={{ color: BLUE }}>
              {source}
            </span>
          </div>
          <div className="text-[35px] font-bold leading-[1.35] text-[#1F2937]">
            “{renderHighlightedText()}”
          </div>

          <AnimatedMouseCursor
            t={t}
            waypoints={[
              { t: 0.24, x: 24, y: 62 },
              { t: 1.05, x: 76, y: 68 },
            ]}
          />
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 15. Before -> After Morph (Safari UI Diff + Animated Strikethrough + Cursor Clicking Toggle)
const BeforeAfterMorph: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const before = beat.beforeBadText || beat.leftCard?.label || 'Approche subie';
  const after = beat.afterGoodText || beat.rightCard?.label || 'Méthode calibrée';
  const morphP = smoothstep(seg(t, 0.35, 1.05));
  const switched = t >= 0.65;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <MacWindowFrame
        url={beat.uiUrl || 'diff.atelier-short.fr/v2'}
        titleBadge={beat.screenLabel || 'AVANT / APRÈS'}
        t={t}
        maxWidthClass="max-w-[870px]"
        rightBadge={
          <span
            className="px-[14px] py-[4px] rounded-[9px] text-[18px] font-black uppercase text-white"
            style={{ backgroundColor: switched ? BLUE : '#DC2626' }}
          >
            {switched ? 'OPTIMISÉ' : 'OBSÈLETE'}
          </span>
        }
      >
        <div className="relative p-[26px] grid grid-cols-1 gap-[16px]">
          <div
            className="rounded-[24px] bg-[#FEF2F2] border-2 border-dashed border-[#EF4444] px-[28px] py-[20px] flex items-center justify-between gap-[14px]"
            style={{
              opacity: lerp(1, 0.56, morphP),
              transform: `scale(${lerp(1, 0.96, morphP).toFixed(3)})`,
            }}
          >
            <div>
              <div className="text-[20px] font-black uppercase text-[#DC2626]">✕ Avant</div>
              <div className="text-[29px] font-bold text-[#7F1D1D] mt-[3px]">
                <AnimatedStrikeSpan text={before} t={t} startSec={0.28} endSec={0.78} />
              </div>
            </div>
            {beat.leftCard?.value && (
              <span className="text-[32px] font-black text-[#DC2626] shrink-0">{beat.leftCard.value}</span>
            )}
          </div>

          <div
            className="rounded-[26px] bg-white border-2 px-[30px] py-[24px] flex items-center justify-between gap-[14px]"
            style={{
              borderColor: BLUE,
              boxShadow: '0 18px 38px -12px rgba(0, 122, 255, 0.25)',
              transform: `scale(${lerp(0.95, 1.02, morphP).toFixed(3)})`,
            }}
          >
            <div className="flex items-center gap-[16px]">
              <NotoSvgIcon name="check" size={38} />
              <div>
                <div className="text-[21px] font-black uppercase" style={{ color: BLUE }}>
                  ✓ Après
                </div>
                <div className="text-[34px] font-black text-[#111827] mt-[2px]" style={{ fontFamily: look.fontDisplay }}>
                  {after}
                </div>
              </div>
            </div>
            {beat.rightCard?.value && (
              <span className="text-[38px] font-black shrink-0 tabular-nums" style={{ color: BLUE, fontFamily: look.fontDisplay }}>
                <RollingMetricText value={beat.rightCard.value} t={t} startSec={0.42} endSec={1.08} />
              </span>
            )}
          </div>

          <AnimatedMouseCursor
            t={t}
            waypoints={[
              { t: 0.18, x: 24, y: 26 },
              { t: 0.65, x: 52, y: 74, clickAt: 0.65 },
            ]}
          />
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 16. Animated Data Chart (MacWindowFrame + Gradient Area Fill + Smooth Draw + Inflection Callout)
const AnimatedDataChart: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const pts =
    beat.chartPoints && beat.chartPoints.length >= 2
      ? beat.chartPoints
      : [
          { label: 'T1', value: 40 },
          { label: 'T2', value: 62 },
          { label: 'T3', value: 94, highlight: true },
        ];
  const unit = beat.chartUnit || '';
  const values = pts.map((p) => p.value);
  const minV = Math.min(...values);
  const maxV = Math.max(...values);
  const range = Math.max(1, maxV - minV);
  const drawP = smoothstep(seg(t, 0.12, 1.15));

  const coords = pts.map((pt, idx) => {
    const x = 64 + (idx / Math.max(1, pts.length - 1)) * 632;
    const y = 232 - ((pt.value - minV) / range) * 155;
    return { ...pt, x, y };
  });
  const pathD = coords.map((c, i) => `${i === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(' ');
  const areaD = `${pathD} L ${coords[coords.length - 1].x.toFixed(1)} 250 L ${coords[0].x.toFixed(1)} 250 Z`;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <MacWindowFrame
        url={beat.uiUrl}
        titleBadge={beat.screenLabel || 'COURBE DYNAMIQUE'}
        t={t}
        maxWidthClass="max-w-[870px]"
        rightBadge={
          beat.sourceLabel ? (
            <span className="text-[18px] font-bold text-[#4B5563]">{beat.sourceLabel}</span>
          ) : undefined
        }
      >
        <div className="p-[28px]">
          <svg viewBox="0 0 760 296" className="w-full h-[278px] overflow-visible">
            <defs>
              <linearGradient id="chartBlueGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={BLUE} stopOpacity="0.28" />
                <stop offset="100%" stopColor={BLUE} stopOpacity="0.0" />
              </linearGradient>
              <clipPath id="chartRevealClip">
                <rect x="0" y="0" width={64 + drawP * 696} height="296" />
              </clipPath>
            </defs>

            {[64, 124, 184, 244].map((gy) => (
              <line key={gy} x1="40" y1={gy} x2="720" y2={gy} stroke="#E5E7EB" strokeWidth="2" strokeDasharray="6 6" />
            ))}

            <path d={areaD} fill="url(#chartBlueGrad)" clipPath="url(#chartRevealClip)" />

            <path
              d={pathD}
              fill="none"
              stroke={BLUE}
              strokeWidth="7.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray="1100"
              strokeDashoffset={(1100 * (1 - drawP)).toFixed(1)}
            />

            {coords.map((c, idx) => {
              const pointVis = seg(drawP, idx / coords.length, (idx + 0.55) / coords.length);
              return (
                <g key={idx} style={{ opacity: pointVis }}>
                  {c.highlight && (
                    <circle cx={c.x} cy={c.y} r="22" fill="rgba(220, 38, 38, 0.16)" />
                  )}
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={c.highlight ? 12 : 9}
                    fill={c.highlight ? '#DC2626' : BLUE}
                    stroke="#FFFFFF"
                    strokeWidth="4"
                  />
                  <text
                    x={c.x}
                    y={c.y - 22}
                    textAnchor="middle"
                    fontSize="24"
                    fontWeight="900"
                    fill={c.highlight ? '#DC2626' : INK}
                  >
                    {c.value}{unit}
                  </text>
                  <text x={c.x} y="282" textAnchor="middle" fontSize="22" fontWeight="700" fill="#6B7280">
                    {c.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 17. Split Comparison Window (MacWindowFrame + Animated Progress Bars + Rolling Numbers + Écart Badge)
const SplitComparisonWindow: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const left = beat.comparisonLeft || { label: beat.leftCard?.label || 'Option A', value: beat.leftCard?.value || '—', ratio: 0.78 };
  const right = beat.comparisonRight || { label: beat.rightCard?.label || 'Option B', value: beat.rightCard?.value || '—', ratio: 0.34 };
  const fillP = smoothstep(seg(t, 0.08, 0.92));
  const isFull = layout === 'fullscreen';

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <MacWindowFrame
        url={beat.uiUrl}
        titleBadge={beat.screenLabel || 'COMPARATIF'}
        t={t}
        maxWidthClass="max-w-[870px]"
      >
        <div className={isFull ? 'p-[36px] space-y-[26px]' : 'p-[28px] space-y-[20px]'}>
          <div>
            <div className="flex justify-between items-center mb-[10px]">
              <div className="flex items-center gap-[10px]">
                <SmartDomainIcon hintText={left.label} size={38} />
                <span className="text-[27px] font-extrabold text-[#111827]">{left.label}</span>
              </div>
              <span className="text-[36px] font-black text-[#DC2626] tabular-nums" style={{ fontFamily: look.fontDisplay }}>
                <RollingMetricText value={left.value} t={t} startSec={0.0} endSec={0.62} />
              </span>
            </div>
            <div className={`${isFull ? 'h-[50px]' : 'h-[42px]'} rounded-[15px] bg-[#FEE2E2] overflow-hidden`}>
              <div
                className="h-full rounded-[15px] bg-[#DC2626]"
                style={{ width: `${(clamp(left.ratio, 0.1, 1) * 100 * fillP).toFixed(1)}%` }}
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-[10px]">
              <div className="flex items-center gap-[10px]">
                <SmartDomainIcon hintText={right.label} size={38} />
                <span className="text-[27px] font-extrabold text-[#111827]">{right.label}</span>
              </div>
              <span className="text-[36px] font-black tabular-nums" style={{ color: BLUE, fontFamily: look.fontDisplay }}>
                <RollingMetricText value={right.value} t={t} startSec={0.0} endSec={0.68} />
              </span>
            </div>
            <div className={`${isFull ? 'h-[50px]' : 'h-[42px]'} rounded-[15px] bg-[#DBEAFE] overflow-hidden`}>
              <div
                className="h-full rounded-[15px]"
                style={{ width: `${(clamp(right.ratio, 0.1, 1) * 100 * fillP).toFixed(1)}%`, backgroundColor: BLUE }}
              />
            </div>
          </div>

          {beat.multiplierBadge && (
            <div className="pt-[6px] flex justify-center">
              <span
                className="px-[26px] py-[10px] rounded-[16px] bg-[#12141B] text-white text-[29px] font-black"
                style={{ fontFamily: look.fontDisplay }}
              >
                Écart · {beat.multiplierBadge}
              </span>
            </div>
          )}
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 18. Process Pipeline (Connected Step Nodes + Animated Vertical Signal Conduit)
const ProcessPipeline: React.FC<PrimitiveRenderProps> = ({ beat, t, span, look, layout }) => {
  const steps = (beat.steps && beat.steps.length > 0 ? beat.steps : beat.bullets || [beat.shortLabel]).slice(0, 4);
  const prog = clamp(t / Math.max(1, span - 0.3), 0, 1);

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div className="relative w-full max-w-[850px] space-y-[14px]">
        {/* Vertical animated wire connecting steps */}
        {steps.length > 1 && (
          <div className="absolute left-[53px] top-[46px] bottom-[46px] w-[5px] bg-[#E5E7EB] rounded-full overflow-hidden z-0">
            <div className="w-full rounded-full" style={{ height: `${(prog * 100).toFixed(1)}%`, backgroundColor: BLUE }} />
          </div>
        )}

        {steps.map((s, idx) => {
          const isReached = prog >= idx / steps.length;
          const sp = spring(t - idx * 0.14, 16);
          return (
            <div
              key={idx}
              className="relative z-10 rounded-[24px] bg-white px-[26px] py-[18px] border flex items-center gap-[18px]"
              style={{
                borderColor: isReached ? BLUE : BORDER,
                boxShadow: CARD_SHADOW,
                opacity: clamp(sp * 2, 0, 1),
                transform: `translate3d(${(-18 * (1 - sp)).toFixed(1)}px, 0, 0)`,
              }}
            >
              <span
                className="w-[52px] h-[52px] rounded-[16px] flex items-center justify-center text-[27px] font-black text-white shrink-0"
                style={{ backgroundColor: isReached ? BLUE : '#9CA3AF' }}
              >
                {idx + 1}
              </span>
              <span className="text-[27px] font-extrabold text-[#111827] leading-[1.24] flex-1">{s || beat.title}</span>
              <SmartDomainIcon hintText={s || beat.title} size={38} />
            </div>
          );
        })}
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 19. Terminal / Chat Window (Dark macOS Shell + Live Typewriter Command + Streaming Output)
const TerminalChatWindow: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const cmd = beat.terminalCmd || '$ run --check';
  const lines = (beat.terminalOut && beat.terminalOut.length > 0 ? beat.terminalOut : beat.bullets || []).slice(0, 4);

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <MacWindowFrame
        dark
        titleBadge="terminal · zsh"
        t={t}
        maxWidthClass="max-w-[860px]"
        rightBadge={
          <span className="px-[12px] py-[3px] rounded-[8px] bg-[#10B981]/20 text-[#34D399] font-mono text-[17px] font-bold">
            ● READY
          </span>
        }
      >
        <div className="p-[30px] font-mono">
          <div className="text-[27px] font-bold text-[#38BDF8] break-words">
            <TypewriterPromptLine text={cmd} t={t} startSec={0.08} endSec={0.78} caretColor="#38BDF8" />
          </div>
          <div className="mt-[18px] space-y-[12px]">
            {lines.map((ln, idx) => {
              const lp = spring(t - (0.48 + idx * 0.16), 16);
              return (
                <div
                  key={idx}
                  className="flex items-start gap-[10px] text-[24px] font-semibold text-[#E2E8F0] leading-[1.32]"
                  style={{
                    opacity: clamp(lp * 2, 0, 1),
                    transform: `translate3d(0, ${(10 * (1 - lp)).toFixed(1)}px, 0)`,
                  }}
                >
                  <span className="text-[#34D399] shrink-0">▸</span>
                  <span>{ln}</span>
                </div>
              );
            })}
          </div>
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 20. Rotary Control Deck (Reference Video 3 Studio Mixer: SVG Arc Knobs + Pointer Needle + Toggle Pills)
const RotaryControlDeck: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const knobs =
    beat.dialKnobs && beat.dialKnobs.length > 0
      ? beat.dialKnobs.slice(0, 3)
      : [
          { label: 'Levier 1', value: 85, unit: '%', active: true },
          { label: 'Levier 2', value: 30, unit: '%', active: false },
          { label: 'Levier 3', value: 92, unit: '%', active: true },
        ];

  const turnP = smoothstep(seg(t, 0.12, 1.0));
  const circumference = 2 * Math.PI * 52; // ~326.7
  const maxArc = circumference * 0.75; // 270 deg sweep

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <MacWindowFrame
        url={beat.uiUrl}
        titleBadge={beat.screenLabel || 'CONSOLE RÉGLAGES'}
        t={t}
        maxWidthClass="max-w-[870px]"
      >
        <div className="p-[30px] grid grid-cols-3 gap-[18px]">
          {knobs.map((k, idx) => {
            const val = Math.round(k.value * turnP);
            const deg = -135 + (val / 100) * 270;
            const color = k.active ? BLUE : '#6B7280';
            const activeArc = (val / 100) * maxArc;

            return (
              <div key={idx} className="rounded-[24px] bg-[#F8FAFC] border border-[#E2E8F0] p-[20px] flex flex-col items-center">
                <div className="relative w-[138px] h-[138px] flex items-center justify-center">
                  <svg width="138" height="138" viewBox="0 0 138 138">
                    <circle
                      cx="69"
                      cy="69"
                      r="52"
                      fill="#FFFFFF"
                      stroke="#E5E7EB"
                      strokeWidth="10"
                      strokeDasharray={`${maxArc} ${circumference}`}
                      strokeLinecap="round"
                      transform="rotate(135 69 69)"
                    />
                    <circle
                      cx="69"
                      cy="69"
                      r="52"
                      fill="none"
                      stroke={color}
                      strokeWidth="10"
                      strokeDasharray={`${activeArc} ${circumference}`}
                      strokeLinecap="round"
                      transform="rotate(135 69 69)"
                    />
                  </svg>
                  <div className="absolute inset-0 flex justify-center pt-[16px]" style={{ transform: `rotate(${deg.toFixed(1)}deg)` }}>
                    <span className="w-[7px] h-[22px] rounded-full" style={{ backgroundColor: color }} />
                  </div>
                  <span className="absolute text-[30px] font-black text-[#111827] tabular-nums" style={{ fontFamily: look.fontDisplay }}>
                    {val}{k.unit || '%'}
                  </span>
                </div>

                <div className="mt-[10px] text-[22px] font-extrabold text-center text-[#111827] leading-[1.2]">
                  {k.label}
                </div>

                <span
                  className="mt-[8px] px-[12px] py-[3px] rounded-full text-[16px] font-black uppercase"
                  style={{
                    backgroundColor: k.active ? '#EFF6FF' : '#F3F4F6',
                    color: k.active ? BLUE : '#6B7280',
                  }}
                >
                  {k.active ? 'ACTIF' : 'VEILLE'}
                </span>
              </div>
            );
          })}
        </div>
      </MacWindowFrame>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 21. Globe / Network Flow (Reference Video 4: Wireframe SVG Globe + Animated Geodesic Packet Dots + Latency Cards)
const GlobeNetworkFlow: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const origin = beat.globeOrigin || beat.shortLabel || 'Source';
  const dests =
    beat.globeDestinations && beat.globeDestinations.length > 0
      ? beat.globeDestinations.slice(0, 3)
      : [
          { label: beat.leftCard?.label || 'Flux A', value: beat.leftCard?.value || '—' },
          { label: beat.rightCard?.label || 'Flux B', value: beat.rightCard?.value || '—' },
        ];
  const p = spring(t, 14);
  const travel = (t * 0.9) % 1;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div
        className="w-full max-w-[860px] rounded-[34px] bg-white p-[30px] border"
        style={{ borderColor: BORDER, boxShadow: CARD_SHADOW, opacity: clamp(p * 1.8, 0, 1) }}
      >
        <div className="relative flex flex-col items-center mb-[14px]">
          <svg width="260" height="132" viewBox="0 0 260 132" className="overflow-visible">
            <circle cx="130" cy="66" r="56" fill="#EFF6FF" stroke="#93C5FD" strokeWidth="2.5" />
            <ellipse cx="130" cy="66" rx="28" ry="56" fill="none" stroke="#BFDBFE" strokeWidth="2" />
            <ellipse cx="130" cy="66" rx="56" ry="22" fill="none" stroke="#BFDBFE" strokeWidth="2" />
            <line x1="74" y1="66" x2="186" y2="66" stroke="#BFDBFE" strokeWidth="2" />

            {/* Geodesic route + traveling packet */}
            <path d="M 90 52 Q 130 16 172 60" fill="none" stroke={BLUE} strokeWidth="3.5" strokeDasharray="6 5" />
            <circle cx="90" cy="52" r="7" fill="#111827" stroke="#FFFFFF" strokeWidth="2.5" />
            <circle cx="172" cy="60" r="7" fill="#DC2626" stroke="#FFFFFF" strokeWidth="2.5" />
            <circle
              cx={(1 - travel) * (1 - travel) * 90 + 2 * (1 - travel) * travel * 130 + travel * travel * 172}
              cy={(1 - travel) * (1 - travel) * 52 + 2 * (1 - travel) * travel * 16 + travel * travel * 60}
              r="6"
              fill={BLUE}
              stroke="#FFFFFF"
              strokeWidth="2"
            />
          </svg>

          <div className="-mt-[6px] px-[26px] py-[10px] rounded-full bg-[#12141B] text-white text-[24px] font-black flex items-center gap-[10px] shadow-md">
            <span className="w-[12px] h-[12px] rounded-full bg-[#007AFF]" />
            <span>{origin}</span>
          </div>
        </div>

        <div className="grid gap-[14px]" style={{ gridTemplateColumns: `repeat(${Math.max(2, dests.length)}, minmax(0, 1fr))` }}>
          {dests.map((d, i) => {
            const dp = spring(t - (0.18 + i * 0.13), 16);
            return (
              <div
                key={i}
                className="rounded-[22px] bg-[#EFF6FF] border-2 border-[#BFDBFE] p-[20px] text-center"
                style={{
                  opacity: clamp(dp * 2, 0, 1),
                  transform: `translate3d(0, ${(16 * (1 - dp)).toFixed(1)}px, 0)`,
                }}
              >
                <div className="text-[22px] font-bold text-[#1E3A8A]">{d.label}</div>
                <div className="mt-[6px] text-[36px] font-black tabular-nums" style={{ color: BLUE, fontFamily: look.fontDisplay }}>
                  <RollingMetricText value={d.value} t={t} startSec={0.22 + i * 0.1} endSec={0.95 + i * 0.1} />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 22. Editorial Evidence Board (Fanned Proof Cards + Cursor Selecting Winner + Rolling Numbers)
const EditorialEvidenceBoard: React.FC<PrimitiveRenderProps> = ({ beat, t, look, layout }) => {
  const cards =
    beat.fanCards && beat.fanCards.length > 0
      ? beat.fanCards.slice(0, 3)
      : [
          { tag: '#1', metric: beat.leftCard?.value || '—', label: beat.leftCard?.label || beat.shortLabel },
          { tag: '#2', metric: beat.statValue || '—', label: beat.statLabel || beat.shortLabel },
          { tag: '#3', metric: beat.rightCard?.value || '—', label: beat.rightCard?.label || beat.shortLabel },
        ];

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title} highlightWord={beat.highlightWord} t={t} look={look} />
      <div className="relative w-full max-w-[880px] grid grid-cols-3 gap-[18px]">
        {cards.map((c, idx) => {
          const cp = spring(t - idx * 0.14, 16);
          const isWinner = idx === cards.length - 1;
          const rot = lerp(0, isWinner ? 0 : idx === 0 ? -2.2 : 2.2, cp);
          return (
            <div
              key={idx}
              className="rounded-[28px] p-[24px] border flex flex-col justify-between min-h-[246px]"
              style={{
                backgroundColor: isWinner ? BLUE : '#FFFFFF',
                borderColor: isWinner ? BLUE : BORDER,
                color: isWinner ? '#FFFFFF' : INK,
                boxShadow: CARD_SHADOW,
                opacity: clamp(cp * 2, 0, 1),
                transform: `translate3d(0, ${(22 * (1 - cp)).toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`,
              }}
            >
              <div className="flex items-center justify-between gap-[8px]">
                <span
                  className="px-[13px] py-[4px] rounded-[10px] text-[19px] font-black uppercase"
                  style={{
                    backgroundColor: isWinner ? 'rgba(255,255,255,0.22)' : '#EFF6FF',
                    color: isWinner ? '#FFFFFF' : BLUE,
                  }}
                >
                  {c.tag}
                </span>
                {!isWinner && <SmartDomainIcon hintText={`${c.tag} ${c.label}`} size={34} />}
              </div>
              <div className="text-[42px] font-black my-[10px] tabular-nums" style={{ fontFamily: look.fontDisplay }}>
                <RollingMetricText value={c.metric} t={t} startSec={0.18 + idx * 0.12} endSec={0.9 + idx * 0.12} />
              </div>
              <div className={`text-[22px] font-bold leading-[1.22] ${isWinner ? 'text-white/95' : 'text-[#374151]'}`}>
                {c.label}
              </div>
            </div>
          );
        })}

        <AnimatedMouseCursor
          t={t}
          waypoints={[
            { t: 0.2, x: 24, y: 40 },
            { t: 0.72, x: 82, y: 54, clickAt: 0.72 },
          ]}
        />
      </div>
      {layout === 'fullscreen' && <FullscreenTelemetryFooter beat={beat} t={t} look={look} />}
    </div>
  );
};

// 23. Dynamic Channel End CTA (Cursor Clicking Subscribe -> Bell Click + Acoustic Ring)
const ChannelEndCta: React.FC<PrimitiveRenderProps> = ({ beat, t, look }) => {
  const rawHandle = (beat.statValue || '').trim();
  const isLegacyLeak = !rawHandle || /@alex\.decode/i.test(rawHandle);
  const handle = isLegacyLeak ? CREATOR_PROFILE.handle : rawHandle;
  const tagline = isLegacyLeak
    ? CREATOR_PROFILE.tagline
    : (beat.statLabel || CREATOR_PROFILE.tagline).trim();
  const initial = (handle.replace(/^@/, '')[0] || CREATOR_PROFILE.initial).toUpperCase();

  const cardP = spring(t, 15);
  const clicked = t >= 0.65;
  const bellActive = t >= 1.02;
  const pressScale = t >= 0.6 && t <= 0.78 ? 0.94 : 1;
  const bellTilt =
    t >= 1.02 && t <= 2.1
      ? Math.sin((t - 1.02) * 36) * (1 - seg(t, 1.02, 2.1)) * 18
      : 0;

  return (
    <div className="w-full flex flex-col items-center">
      <MelvynxHeadline title={beat.title || 'Abonne-toi maintenant'} highlightWord={beat.highlightWord || 'maintenant'} t={t} look={look} />
      <div
        className="relative w-full max-w-[820px] rounded-[34px] bg-white p-[36px] border-2"
        style={{
          borderColor: clicked ? BLUE : BORDER,
          boxShadow: CARD_SHADOW,
          opacity: clamp(cardP * 1.8, 0, 1),
          transform: `translate3d(0, ${(26 * (1 - cardP)).toFixed(1)}px, 0)`,
        }}
      >
        <div className="flex items-center gap-[22px] pb-[22px] border-b border-[#E5E7EB]">
          <div className="w-[84px] h-[84px] rounded-full bg-[#111827] text-white flex items-center justify-center text-[38px] font-black shrink-0">
            {initial}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-[10px]">
              <span className="text-[36px] font-black text-[#111827]" style={{ fontFamily: look.fontDisplay }}>
                {handle}
              </span>
              <span className="w-[28px] h-[28px] rounded-full flex items-center justify-center text-white text-[18px]" style={{ backgroundColor: BLUE }}>
                ✓
              </span>
            </div>
            <div className="text-[24px] font-semibold text-[#4B5563] mt-[2px]">{tagline}</div>
          </div>
        </div>

        <div className="pt-[24px] flex items-center gap-[16px]">
          <div
            className="flex-1 h-[90px] rounded-[22px] flex items-center justify-center text-[35px] font-black"
            style={{
              backgroundColor: clicked ? '#E5E7EB' : BLUE,
              color: clicked ? '#111827' : '#FFFFFF',
              transform: `scale(${pressScale})`,
            }}
          >
            {clicked ? '✓ Abonné' : 'S’abonner'}
          </div>
          <div
            className="relative w-[90px] h-[90px] rounded-[22px] flex items-center justify-center border"
            style={{
              backgroundColor: bellActive ? '#111827' : '#F3F4F6',
              borderColor: bellActive ? '#111827' : '#E5E7EB',
              color: bellActive ? '#FFFFFF' : '#111827',
            }}
          >
            {bellActive && t < 1.6 && (
              <span
                className="absolute inset-0 rounded-[22px] border-2 border-[#007AFF]"
                style={{
                  transform: `scale(${lerp(1, 1.42, seg(t, 1.02, 1.55)).toFixed(2)})`,
                  opacity: 1 - seg(t, 1.02, 1.55),
                }}
              />
            )}
            <svg
              width="38"
              height="38"
              viewBox="0 0 24 24"
              fill={bellActive ? 'currentColor' : 'none'}
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ transform: `rotate(${bellTilt.toFixed(1)}deg)` }}
            >
              <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
              <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
            </svg>
          </div>
        </div>

        <AnimatedMouseCursor
          t={t}
          waypoints={[
            { t: 0.25, x: 24, y: 80 },
            { t: 0.65, x: 46, y: 76, clickAt: 0.65 },
            { t: 1.02, x: 88, y: 76, clickAt: 1.02 },
          ]}
        />
      </div>
    </div>
  );
};

const PRIMITIVE_COMPONENTS: Record<UniversalPrimitiveType, React.FC<PrimitiveRenderProps>> = {
  metric_shock_hook: MetricShockHook,
  dot_population_scale: DotPopulationScale,
  paper_receipt_payslip: PaperReceiptPayslip,
  countdown_calendar_stamp: CountdownCalendarStamp,
  balance_scale_duel: BalanceScaleDuel,
  trap_barrier_alert: TrapBarrierAlert,
  hydraulic_compressor: HydraulicCompressor,
  scrolling_checklist_spotlight: ScrollingChecklistSpotlight,
  radial_mindmap_hub: RadialMindmapHub,
  audit_table_detector: AuditTableDetector,
  profile_objection_deck: ProfileObjectionDeck,
  notification_explosion_stamp: NotificationExplosionStamp,
  segmented_quota_slider: SegmentedQuotaSlider,
  hand_drawn_marker_highlight: HandDrawnMarkerHighlight,
  before_after_morph: BeforeAfterMorph,
  animated_data_chart: AnimatedDataChart,
  split_comparison_window: SplitComparisonWindow,
  process_pipeline: ProcessPipeline,
  terminal_chat_window: TerminalChatWindow,
  rotary_control_deck: RotaryControlDeck,
  globe_network_flow: GlobeNetworkFlow,
  editorial_evidence_board: EditorialEvidenceBoard,
  channel_end_cta: ChannelEndCta,
};

export const UniversalMelvynxScene: React.FC<PrimitiveRenderProps> = (props) => {
  const canonical = normalizeToUniversalPrimitive(props.beat.visualType || 'metric_shock_hook');
  const Comp = PRIMITIVE_COMPONENTS[canonical] || MetricShockHook;
  return <Comp {...props} />;
};

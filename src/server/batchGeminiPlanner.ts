import { ThinkingLevel, Type, type Schema } from '@google/genai';
import {
  buildTimedProjectFromBeatAudios,
  condenseVisualHeadline,
  pickTopicIcon,
  resolveBeatLayout,
  resolveChannelCtaProfile,
  sanitizeScriptText,
} from '../engine/batchShortBuilder';
import { trimSpokenLineForPacing } from '../engine/batchShortBuilder';
import {
  isDevOrCodeTopic,
  selectBottomMediaForShort,
} from '../engine/brollKeys';
import { humanizeFrenchScript, pickBestHookVariant } from '../engine/outliersMath';
import {
  PRIMITIVE_META_MAP,
  UNIVERSAL_PRIMITIVES_CATALOG,
  UNIVERSAL_PRIMITIVE_IDS,
  validateFullShortPlan,
} from '../engine/shortPrimitivesSchema';
import {
  appendSessionToCsv,
  normalizeSlug,
  type NewTopicCandidate,
  type TopicCategory,
} from '../engine/topicCsv';
import {
  readTopicsCsv,
  writeTopicsCsv,
} from '../engine/topicResearchService';
import type {
  BatchBeatSpec,
  BatchJobItem,
  DynamicVisualType,
  UniversalPrimitiveType,
} from '../types/batch';
import { resolveAndCacheVisualQuery } from './brollResolverService';
import {
  DEFAULT_GEMINI_MODEL,
  createGeminiClient,
  extractJsonFromModelText,
  formatGeminiErrorMessage,
  generateContentWithRetry,
  isNonRetryableGeminiError,
  isTransientGeminiError,
} from './geminiClient';
import { getChannelBrandingKit } from './socialStorage';
import { ROOT_DIR } from './storageManager';

const GEMINI_SCRIPT_TIMEOUT_MS = 60_000;
const MAX_GEMINI_REPAIR_RETRIES = 2;

export interface RawGeminiBeat {
  title?: string;
  highlightWord?: string;
  strikeWord?: string;
  shortLabel?: string;
  screenLabel?: string;
  spokenLine?: string;
  visualType?: string;
  layoutHint?: string;
  visualQuery?: string;
  brollKey?: string;
  stampWord?: string;
  statValue?: string;
  statLabel?: string;
  dateBadge?: string;
  sourceLabel?: string;
  quoteText?: string;
  quoteHighlight?: string;
  beforeBadText?: string;
  afterGoodText?: string;
  leftCard?: { label?: string; value?: string; sub?: string };
  rightCard?: { label?: string; value?: string; sub?: string };
  scaleTilt?: 'left' | 'right' | 'balanced';
  comparisonLeft?: { label?: string; value?: string; ratio?: number };
  comparisonRight?: { label?: string; value?: string; ratio?: number };
  multiplierBadge?: string;
  gaugePct?: number;
  matrixHighlightPct?: number;
  matrixCalloutLabel?: string;
  bullets?: string[];
  steps?: string[];
  chartUnit?: string;
  chartPoints?: Array<{ label?: string; value?: number; highlight?: boolean }>;
  dialKnobs?: Array<{ label?: string; value?: number; unit?: string; active?: boolean }>;
  terminalCmd?: string;
  terminalOut?: string[];
  fanCards?: Array<{ tag?: string; metric?: string; label?: string }>;
  receiptItems?: Array<{ label?: string; amount?: string; highlight?: boolean; tone?: string }>;
  receiptTotalLabel?: string;
  receiptTotalValue?: string;
  calendarMonth?: string;
  calendarYear?: string;
  calendarDaysMarked?: number[];
  calendarHighlightDay?: number;
  calendarNote?: string;
  barrierBadge?: string;
  barrierRuleText?: string;
  compressorFrom?: string;
  compressorTo?: string;
  compressorUnitLabel?: string;
  mindmapCenter?: string;
  mindmapNodes?: Array<{ label?: string; detail?: string }>;
  auditRows?: Array<{ label?: string; detail?: string; status?: string; badge?: string }>;
  profileCards?: Array<{ name?: string; role?: string; metric?: string; quote?: string }>;
  notifCount?: string;
  notifItems?: Array<{ sender?: string; message?: string; time?: string }>;
  quotaActualLabel?: string;
  quotaPlannedLabel?: string;
  quotaBars?: Array<{ label?: string; pct?: number }>;
  globeOrigin?: string;
  globeDestinations?: Array<{ label?: string; value?: string }>;
}

export interface RawGeminiPlan {
  hookText?: string;
  hookVariants?: string[];
  youtubeTitle?: string;
  caption?: string;
  hashtags?: string[];
  beats?: RawGeminiBeat[];
}

export async function generateBatchTopicsWithGemini(
  count: number,
  focus?: string
): Promise<
  Array<{
    topicId?: string;
    category: string;
    theme: string;
    angle?: string;
    hookHint?: string;
    sources?: string;
  }>
> {
  const { rows: existingRows } = readTopicsCsv(ROOT_DIR);
  const ai = createGeminiClient();
  const safeCount = Math.max(1, Math.min(10, count || 3));

  const today = new Date().toISOString().slice(0, 10);
  const existingList = existingRows.map((r) => `- ${r.theme}`).join('\n');
  const focusClause = focus?.trim()
    ? `Thématique ou niche demandée par le créateur : "${focus.trim()}".`
    : 'Varie les catégories entre Économie, Restauration/Business, Immobilier, Droit, Emploi, Santé et Tech.';

  const response = await generateContentWithRetry(
    ai,
    {
      model: DEFAULT_GEMINI_MODEL,
      contents: [
        `Tu es le stratège éditorial d'une chaîne française de YouTube Shorts / Reels / TikTok style @melvynxdev (ton analytique, direct, chiffré, 42-54s).`,
        `Date du jour : ${today}. ${focusClause}`,
        `Thèmes déjà produits ou listés (NE PAS RÉPÉTER) :\n${existingList || '(aucun)'}`,
        `Génère exactement ${safeCount} sujets distincts à très fort potentiel viral en France.`,
        `Zéro tiret cadratin (pas de —). Chaque hook_propose < 16 mots.`,
      ].join('\n\n'),
      config: {
        tools: [{ googleSearch: {} }],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          minItems: String(safeCount),
          maxItems: String(safeCount),
          items: {
            type: Type.OBJECT,
            properties: {
              categorie: { type: Type.STRING },
              theme: { type: Type.STRING },
              angle_viral_fr: { type: Type.STRING },
              hook_propose: { type: Type.STRING },
              hook_ecran: { type: Type.STRING },
              score_viral_fr: { type: Type.INTEGER },
              score_actualite: { type: Type.INTEGER },
              score_save_share: { type: Type.INTEGER },
              tension_emotion: { type: Type.STRING },
              sources: { type: Type.STRING },
              slug_short: { type: Type.STRING },
              raison_selection: { type: Type.STRING },
            },
            required: [
              'categorie',
              'theme',
              'angle_viral_fr',
              'hook_propose',
              'hook_ecran',
              'score_viral_fr',
              'score_actualite',
              'score_save_share',
              'tension_emotion',
              'sources',
              'slug_short',
              'raison_selection',
            ],
          },
        },
      },
    },
    { timeoutMs: 45_000 }
  );

  const parsed = extractJsonFromModelText<
    Array<Omit<NewTopicCandidate, 'categorie' | 'plateformes_cibles'> & { categorie: string }>
  >(response.text, []);

  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('Gemini n’a retourné aucun sujet exploitable.');
  }

  const sessionId = `BATCH-${today}-${String(Date.now()).slice(-4)}`;
  const normalized: NewTopicCandidate[] = parsed.slice(0, safeCount).map((p) => ({
    ...p,
    categorie: p.categorie as TopicCategory,
    plateformes_cibles: 'TikTok · Reels · YT Shorts',
    slug_short: normalizeSlug(p.slug_short || p.theme),
  }));
  const { rows, added } = appendSessionToCsv(existingRows, sessionId, today, normalized);
  writeTopicsCsv(ROOT_DIR, rows);

  return added.map((r) => ({
    topicId: r.id,
    category: r.categorie,
    theme: r.theme,
    angle: r.angle_viral_fr,
    hookHint: r.hook_propose,
    sources: r.sources,
  }));
}

export function buildUniversalPrimitivesPromptGuide(isDev: boolean): string {
  const usable = UNIVERSAL_PRIMITIVES_CATALOG.filter((p) => isDev || !p.devOnly);
  return usable
    .map((p) => `- "${p.id}" (${p.label}, préféré: ${p.preferLayout}) -> ${p.useCase}`)
    .join('\n');
}

export function buildGeminiScriptResponseSchema(isDev = true): Schema {
  const allowedVisualTypes = [
    ...UNIVERSAL_PRIMITIVES_CATALOG.filter((p) => isDev || !p.devOnly).map((p) => p.id),
    'channel_end_cta',
  ];

  return {
    type: Type.OBJECT,
    properties: {
      hookText: { type: Type.STRING },
      hookVariants: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      youtubeTitle: { type: Type.STRING },
      caption: { type: Type.STRING },
      hashtags: {
        type: Type.ARRAY,
        items: { type: Type.STRING },
      },
      beats: {
        type: Type.ARRAY,
        items: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            highlightWord: { type: Type.STRING },
            strikeWord: { type: Type.STRING },
            shortLabel: { type: Type.STRING },
            screenLabel: { type: Type.STRING },
            spokenLine: { type: Type.STRING },
            visualType: { type: Type.STRING, enum: allowedVisualTypes },
            layoutHint: { type: Type.STRING, enum: ['split', 'fullscreen'] },
            visualQuery: { type: Type.STRING },
            stampWord: { type: Type.STRING },
            statValue: { type: Type.STRING },
            statLabel: { type: Type.STRING },
            sourceLabel: { type: Type.STRING },
            quoteText: { type: Type.STRING },
            quoteHighlight: { type: Type.STRING },
            beforeBadText: { type: Type.STRING },
            afterGoodText: { type: Type.STRING },
            leftCard: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
                sub: { type: Type.STRING },
              },
            },
            rightCard: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
                sub: { type: Type.STRING },
              },
            },
            scaleTilt: { type: Type.STRING, enum: ['left', 'right', 'balanced'] },
            comparisonLeft: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
                ratio: { type: Type.NUMBER },
              },
            },
            comparisonRight: {
              type: Type.OBJECT,
              properties: {
                label: { type: Type.STRING },
                value: { type: Type.STRING },
                ratio: { type: Type.NUMBER },
              },
            },
            multiplierBadge: { type: Type.STRING },
            gaugePct: { type: Type.INTEGER },
            matrixHighlightPct: { type: Type.INTEGER },
            matrixCalloutLabel: { type: Type.STRING },
            bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
            steps: { type: Type.ARRAY, items: { type: Type.STRING } },
            chartUnit: { type: Type.STRING },
            chartPoints: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.NUMBER },
                  highlight: { type: Type.BOOLEAN },
                },
              },
            },
            dialKnobs: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.INTEGER },
                  unit: { type: Type.STRING },
                  active: { type: Type.BOOLEAN },
                },
              },
            },
            terminalCmd: { type: Type.STRING },
            terminalOut: { type: Type.ARRAY, items: { type: Type.STRING } },
            fanCards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  tag: { type: Type.STRING },
                  metric: { type: Type.STRING },
                  label: { type: Type.STRING },
                },
              },
            },
            receiptItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  amount: { type: Type.STRING },
                  highlight: { type: Type.BOOLEAN },
                  tone: { type: Type.STRING },
                },
              },
            },
            receiptTotalLabel: { type: Type.STRING },
            receiptTotalValue: { type: Type.STRING },
            calendarMonth: { type: Type.STRING },
            calendarYear: { type: Type.STRING },
            calendarDaysMarked: { type: Type.ARRAY, items: { type: Type.INTEGER } },
            calendarHighlightDay: { type: Type.INTEGER },
            calendarNote: { type: Type.STRING },
            barrierBadge: { type: Type.STRING },
            barrierRuleText: { type: Type.STRING },
            compressorFrom: { type: Type.STRING },
            compressorTo: { type: Type.STRING },
            compressorUnitLabel: { type: Type.STRING },
            mindmapCenter: { type: Type.STRING },
            mindmapNodes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  detail: { type: Type.STRING },
                },
              },
            },
            auditRows: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  detail: { type: Type.STRING },
                  status: { type: Type.STRING },
                  badge: { type: Type.STRING },
                },
              },
            },
            profileCards: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  name: { type: Type.STRING },
                  role: { type: Type.STRING },
                  metric: { type: Type.STRING },
                  quote: { type: Type.STRING },
                },
              },
            },
            notifCount: { type: Type.STRING },
            notifItems: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  sender: { type: Type.STRING },
                  message: { type: Type.STRING },
                  time: { type: Type.STRING },
                },
              },
            },
            quotaActualLabel: { type: Type.STRING },
            quotaPlannedLabel: { type: Type.STRING },
            quotaBars: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  pct: { type: Type.INTEGER },
                },
              },
            },
            globeOrigin: { type: Type.STRING },
            globeDestinations: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  label: { type: Type.STRING },
                  value: { type: Type.STRING },
                },
              },
            },
          },
          required: ['title', 'highlightWord', 'shortLabel', 'spokenLine', 'visualType', 'layoutHint'],
        },
      },
    },
    required: ['hookText', 'hookVariants', 'youtubeTitle', 'caption', 'hashtags', 'beats'],
  };
}

export function normalizeGeminiPlanToBeats(
  rawPlan: RawGeminiPlan,
  item: Pick<BatchJobItem, 'theme' | 'category'>,
  channelHandle: string,
  channelTagline: string,
  isDev: boolean
): {
  hookText: string;
  hookVariants: string[];
  youtubeTitle: string;
  caption: string;
  hashtags: string[];
  beats: BatchBeatSpec[];
} {
  const rawBeats = Array.isArray(rawPlan.beats) ? rawPlan.beats.slice(0, 8) : [];
  const iconKind = pickTopicIcon(item.category, item.theme);
  const hookVariants = Array.isArray(rawPlan.hookVariants)
    ? rawPlan.hookVariants.map((h) => sanitizeScriptText(String(h || ''))).filter(Boolean)
    : [];
  const bestHook = hookVariants.length > 0 ? pickBestHookVariant(hookVariants) : null;

  const hasValidLengthForCta = rawBeats.length >= 7;

  const beats: BatchBeatSpec[] = rawBeats.map((b, idx) => {
    const rawVt = String(b.visualType || '').trim();
    const isLast =
      (hasValidLengthForCta && idx === rawBeats.length - 1) ||
      (idx >= 6 && rawVt === 'channel_end_cta');

    const vt: DynamicVisualType = isLast
      ? 'channel_end_cta'
      : UNIVERSAL_PRIMITIVE_IDS.has(rawVt as UniversalPrimitiveType)
        ? (rawVt as UniversalPrimitiveType)
        : (rawVt as DynamicVisualType);

    const meta = UNIVERSAL_PRIMITIVE_IDS.has(vt as UniversalPrimitiveType)
      ? PRIMITIVE_META_MAP[vt as UniversalPrimitiveType]
      : undefined;

    const layoutHint: 'split' | 'fullscreen' = isLast
      ? 'split'
      : b.layoutHint === 'fullscreen' || b.layoutHint === 'split'
        ? b.layoutHint
        : meta?.preferLayout || 'split';

    const rawSpoken =
      idx === 0 && bestHook && bestHook.score >= 7 && bestHook.hook.length >= 16
        ? bestHook.hook
        : String(b.spokenLine || '');
    const cleanSpoken = trimSpokenLineForPacing(
      humanizeFrenchScript(sanitizeScriptText(rawSpoken)).cleaned,
      idx === 0 ? 15 : 19
    );

    const cleanTone = (v?: string): 'neutral' | 'negative' | 'positive' =>
      v === 'negative' || v === 'positive' ? v : 'neutral';

    const cleanStatus = (v?: string): 'alert' | 'ok' | 'removed' =>
      v === 'ok' || v === 'removed' ? v : 'alert';

    const cleanTilt = (v?: string): 'left' | 'right' | 'balanced' | undefined =>
      v === 'left' || v === 'right' || v === 'balanced' ? v : undefined;

    return {
      id: `beat-${idx + 1}`,
      title: condenseVisualHeadline(String(b.title || ''), 6, 44),
      highlightWord: b.highlightWord ? sanitizeScriptText(b.highlightWord).slice(0, 26) : undefined,
      strikeWord: b.strikeWord ? sanitizeScriptText(b.strikeWord).slice(0, 22) : undefined,
      shortLabel: sanitizeScriptText(b.shortLabel || `Séquence ${idx + 1}`).slice(0, 24),
      screenLabel: sanitizeScriptText(b.screenLabel || '').toUpperCase().slice(0, 28),
      spokenLine: cleanSpoken,
      visualType: vt,
      layoutHint,
      visualQuery: b.visualQuery ? sanitizeScriptText(b.visualQuery).slice(0, 80) : undefined,
      brollKey: b.brollKey ? String(b.brollKey).trim() : undefined,
      iconKind,
      stampWord: b.stampWord ? sanitizeScriptText(b.stampWord).toUpperCase().slice(0, 22) : undefined,
      statValue: isLast
        ? channelHandle
        : b.statValue !== undefined && b.statValue !== null && String(b.statValue).trim() !== ''
          ? sanitizeScriptText(String(b.statValue)).slice(0, 20)
          : undefined,
      statLabel: isLast
        ? sanitizeScriptText(String(b.statLabel || channelTagline)).slice(0, 64)
        : b.statLabel !== undefined && b.statLabel !== null && String(b.statLabel).trim() !== ''
          ? sanitizeScriptText(String(b.statLabel)).slice(0, 64)
          : undefined,
      dateBadge: b.dateBadge ? sanitizeScriptText(b.dateBadge).toUpperCase().slice(0, 24) : undefined,
      sourceLabel: b.sourceLabel ? sanitizeScriptText(b.sourceLabel).slice(0, 56) : undefined,
      quoteText: b.quoteText ? sanitizeScriptText(b.quoteText).slice(0, 180) : undefined,
      quoteHighlight: b.quoteHighlight ? sanitizeScriptText(b.quoteHighlight).slice(0, 60) : undefined,
      beforeBadText: b.beforeBadText ? sanitizeScriptText(b.beforeBadText).slice(0, 100) : undefined,
      afterGoodText: b.afterGoodText ? sanitizeScriptText(b.afterGoodText).slice(0, 100) : undefined,
      leftCard: b.leftCard?.label
        ? {
            label: sanitizeScriptText(b.leftCard.label).slice(0, 28),
            value: sanitizeScriptText(b.leftCard.value || '').slice(0, 18),
            sub: sanitizeScriptText(b.leftCard.sub || '').slice(0, 42),
          }
        : undefined,
      rightCard: b.rightCard?.label
        ? {
            label: sanitizeScriptText(b.rightCard.label).slice(0, 28),
            value: sanitizeScriptText(b.rightCard.value || '').slice(0, 18),
            sub: sanitizeScriptText(b.rightCard.sub || '').slice(0, 42),
          }
        : undefined,
      scaleTilt: cleanTilt(b.scaleTilt),
      comparisonLeft: b.comparisonLeft?.label
        ? {
            label: sanitizeScriptText(b.comparisonLeft.label).slice(0, 32),
            value: sanitizeScriptText(b.comparisonLeft.value || '').slice(0, 18),
            ratio: Math.max(0.08, Math.min(1, Number(b.comparisonLeft.ratio) || 0.75)),
          }
        : undefined,
      comparisonRight: b.comparisonRight?.label
        ? {
            label: sanitizeScriptText(b.comparisonRight.label).slice(0, 32),
            value: sanitizeScriptText(b.comparisonRight.value || '').slice(0, 18),
            ratio: Math.max(0.08, Math.min(1, Number(b.comparisonRight.ratio) || 0.35)),
          }
        : undefined,
      multiplierBadge: b.multiplierBadge ? sanitizeScriptText(b.multiplierBadge).slice(0, 14) : undefined,
      gaugePct: typeof b.gaugePct === 'number' ? Math.max(5, Math.min(99, Math.round(b.gaugePct))) : undefined,
      matrixHighlightPct:
        typeof b.matrixHighlightPct === 'number'
          ? Math.max(2, Math.min(98, Math.round(b.matrixHighlightPct)))
          : undefined,
      matrixCalloutLabel: b.matrixCalloutLabel
        ? sanitizeScriptText(b.matrixCalloutLabel).slice(0, 36)
        : undefined,
      bullets: Array.isArray(b.bullets)
        ? b.bullets.map((x) => sanitizeScriptText(x).slice(0, 56)).filter(Boolean).slice(0, 5)
        : undefined,
      steps: Array.isArray(b.steps)
        ? b.steps.map((x) => sanitizeScriptText(x).slice(0, 42)).filter(Boolean).slice(0, 4)
        : undefined,
      chartUnit: b.chartUnit ? sanitizeScriptText(b.chartUnit).slice(0, 10) : undefined,
      chartPoints: Array.isArray(b.chartPoints)
        ? b.chartPoints
            .filter((pt) => pt && pt.label && Number.isFinite(Number(pt.value)))
            .map((pt) => ({
              label: sanitizeScriptText(String(pt.label)).slice(0, 12),
              value: Number(pt.value),
              highlight: Boolean(pt.highlight),
            }))
            .slice(0, 6)
        : undefined,
      dialKnobs: Array.isArray(b.dialKnobs)
        ? b.dialKnobs
            .filter((k) => k && k.label && Number.isFinite(Number(k.value)))
            .map((k, kIdx) => ({
              label: sanitizeScriptText(String(k.label)).slice(0, 20),
              value: Math.max(0, Math.min(100, Math.round(Number(k.value)))),
              unit: (k.unit || '%').slice(0, 6),
              active: k.active ?? kIdx !== 1,
            }))
            .slice(0, 3)
        : undefined,
      terminalCmd: isDev && b.terminalCmd ? sanitizeScriptText(b.terminalCmd).slice(0, 52) : undefined,
      terminalOut:
        isDev && Array.isArray(b.terminalOut)
          ? b.terminalOut.map((l) => sanitizeScriptText(l).slice(0, 54)).filter(Boolean).slice(0, 4)
          : undefined,
      fanCards: Array.isArray(b.fanCards)
        ? b.fanCards
            .filter((fc) => fc && fc.label && fc.metric)
            .map((fc) => ({
              tag: sanitizeScriptText(String(fc.tag || '')).slice(0, 14),
              metric: sanitizeScriptText(String(fc.metric || '')).slice(0, 18),
              label: sanitizeScriptText(String(fc.label || '')).slice(0, 46),
            }))
            .slice(0, 4)
        : undefined,
      receiptItems: Array.isArray(b.receiptItems)
        ? b.receiptItems
            .filter((ri) => ri && ri.label && ri.amount)
            .map((ri) => ({
              label: sanitizeScriptText(String(ri.label)).slice(0, 34),
              amount: sanitizeScriptText(String(ri.amount)).slice(0, 18),
              highlight: Boolean(ri.highlight),
              tone: cleanTone(ri.tone),
            }))
            .slice(0, 5)
        : undefined,
      receiptTotalLabel: b.receiptTotalLabel ? sanitizeScriptText(b.receiptTotalLabel).slice(0, 28) : undefined,
      receiptTotalValue: b.receiptTotalValue ? sanitizeScriptText(b.receiptTotalValue).slice(0, 18) : undefined,
      calendarMonth: b.calendarMonth ? sanitizeScriptText(b.calendarMonth).slice(0, 18) : undefined,
      calendarYear: b.calendarYear ? sanitizeScriptText(b.calendarYear).slice(0, 8) : undefined,
      calendarDaysMarked: Array.isArray(b.calendarDaysMarked)
        ? b.calendarDaysMarked.map(Number).filter((n) => Number.isFinite(n) && n >= 1 && n <= 31).slice(0, 10)
        : undefined,
      calendarHighlightDay:
        typeof b.calendarHighlightDay === 'number' ? Math.max(1, Math.min(31, Math.round(b.calendarHighlightDay))) : undefined,
      calendarNote: b.calendarNote ? sanitizeScriptText(b.calendarNote).slice(0, 48) : undefined,
      barrierBadge: b.barrierBadge ? sanitizeScriptText(b.barrierBadge).toUpperCase().slice(0, 22) : undefined,
      barrierRuleText: b.barrierRuleText ? sanitizeScriptText(b.barrierRuleText).slice(0, 84) : undefined,
      compressorFrom: b.compressorFrom ? sanitizeScriptText(b.compressorFrom).slice(0, 16) : undefined,
      compressorTo: b.compressorTo ? sanitizeScriptText(b.compressorTo).slice(0, 16) : undefined,
      compressorUnitLabel: b.compressorUnitLabel ? sanitizeScriptText(b.compressorUnitLabel).slice(0, 28) : undefined,
      mindmapCenter: b.mindmapCenter ? sanitizeScriptText(b.mindmapCenter).slice(0, 26) : undefined,
      mindmapNodes: Array.isArray(b.mindmapNodes)
        ? b.mindmapNodes
            .filter((n) => n && n.label)
            .map((n) => ({
              label: sanitizeScriptText(String(n.label)).slice(0, 28),
              detail: n.detail ? sanitizeScriptText(String(n.detail)).slice(0, 32) : undefined,
            }))
            .slice(0, 5)
        : undefined,
      auditRows: Array.isArray(b.auditRows)
        ? b.auditRows
            .filter((r) => r && r.label && r.badge)
            .map((r) => ({
              label: sanitizeScriptText(String(r.label)).slice(0, 32),
              detail: sanitizeScriptText(String(r.detail || '')).slice(0, 38),
              status: cleanStatus(r.status),
              badge: sanitizeScriptText(String(r.badge)).slice(0, 16),
            }))
            .slice(0, 4)
        : undefined,
      profileCards: Array.isArray(b.profileCards)
        ? b.profileCards
            .filter((p) => p && p.name && p.metric)
            .map((p) => ({
              name: sanitizeScriptText(String(p.name)).slice(0, 24),
              role: sanitizeScriptText(String(p.role || '')).slice(0, 28),
              metric: sanitizeScriptText(String(p.metric)).slice(0, 16),
              quote: sanitizeScriptText(String(p.quote || '')).slice(0, 56),
            }))
            .slice(0, 3)
        : undefined,
      notifCount: b.notifCount ? sanitizeScriptText(b.notifCount).slice(0, 12) : undefined,
      notifItems: Array.isArray(b.notifItems)
        ? b.notifItems
            .filter((ni) => ni && ni.sender && ni.message)
            .map((ni) => ({
              sender: sanitizeScriptText(String(ni.sender)).slice(0, 24),
              message: sanitizeScriptText(String(ni.message)).slice(0, 52),
              time: ni.time ? sanitizeScriptText(String(ni.time)).slice(0, 12) : undefined,
            }))
            .slice(0, 3)
        : undefined,
      quotaActualLabel: b.quotaActualLabel ? sanitizeScriptText(b.quotaActualLabel).slice(0, 28) : undefined,
      quotaPlannedLabel: b.quotaPlannedLabel ? sanitizeScriptText(b.quotaPlannedLabel).slice(0, 28) : undefined,
      quotaBars: Array.isArray(b.quotaBars)
        ? b.quotaBars
            .filter((qb) => qb && qb.label && Number.isFinite(Number(qb.pct)))
            .map((qb) => ({
              label: sanitizeScriptText(String(qb.label)).slice(0, 14),
              pct: Math.max(5, Math.min(100, Math.round(Number(qb.pct)))),
            }))
            .slice(0, 5)
        : undefined,
      globeOrigin: b.globeOrigin ? sanitizeScriptText(b.globeOrigin).slice(0, 24) : undefined,
      globeDestinations: Array.isArray(b.globeDestinations)
        ? b.globeDestinations
            .filter((gd) => gd && gd.label && gd.value)
            .map((gd) => ({
              label: sanitizeScriptText(String(gd.label)).slice(0, 24),
              value: sanitizeScriptText(String(gd.value)).slice(0, 18),
            }))
            .slice(0, 4)
        : undefined,
      sfxKind: meta?.defaultSfx || 'tap',
    };
  });

  const normalizedHashtags = Array.isArray(rawPlan.hashtags)
    ? rawPlan.hashtags
        .map((h) => sanitizeScriptText(String(h || '')).trim())
        .filter(Boolean)
        .map((h) => (h.startsWith('#') ? h : `#${h}`))
        .slice(0, 5)
    : [];

  return {
    hookText: humanizeFrenchScript(sanitizeScriptText(beats[0]?.spokenLine || rawPlan.hookText || '')).cleaned,
    hookVariants,
    youtubeTitle: humanizeFrenchScript(sanitizeScriptText(rawPlan.youtubeTitle || item.theme)).cleaned.slice(0, 60),
    caption: humanizeFrenchScript(sanitizeScriptText(rawPlan.caption || item.theme)).cleaned,
    hashtags: normalizedHashtags.length > 0 ? normalizedHashtags : ['#decryptage', '#actualite', '#france', '#shorts'],
    beats,
  };
}

export function buildRetryRepairPrompt(
  basePrompt: string,
  lastErrors: string[],
  partialBeats: BatchBeatSpec[]
): string {
  const sections = [
    basePrompt,
    '',
    `CORRECTION OBLIGATOIRE (la tentative précédente a été rejetée) :`,
    ...lastErrors.map((e) => `- ${e}`),
  ];

  if (partialBeats.length > 0 && partialBeats.length < 7) {
    const summary = partialBeats
      .map(
        (b, i) =>
          `  Beat ${i + 1}: visualType="${b.visualType}", title="${b.title}", spokenLine="${b.spokenLine}"`
      )
      .join('\n');
    sections.push(
      `ATTENTION : tu n'as renvoyé que ${partialBeats.length} beat(s) dans le tableau JSON "beats", alors qu'il faut IMPÉRATIVEMENT 8 éléments distincts dans "beats" (Beats 1 à 7 narratifs avec primitives variées, plus Beat 8 obligatoirement en visualType="channel_end_cta").`,
      `Éléments partiels déjà esquissés :\n${summary}`,
      `Complète maintenant TOUT le script et renvoie le tableau complet "beats" avec exactement 8 objets complets et valides.`
    );
  } else if (partialBeats.length >= 7) {
    const summary = partialBeats
      .map(
        (b, i) =>
          `  Beat ${i + 1} (${b.visualType}): title="${b.title}", spokenLine="${b.spokenLine}"`
      )
      .join('\n');
    sections.push(
      `Plan précédent (${partialBeats.length} beats) à corriger en ajoutant IMPÉRATIVEMENT tous les champs JSON requis pour chaque visualType listé ci-dessus :\n${summary}`,
      `Renvoie l'objet JSON complet corrigé (8 beats dans "beats", aucun champ spécifique omis).`
    );
  } else {
    sections.push(`Corrige TOUS ces points dans ta réponse JSON stricte complète (8 beats dans "beats").`);
  }

  return sections.join('\n');
}

/**
 * Generates a 100% bespoke Short script + visual storyboard strictly validated against the 22 universal
 * Melvynx primitives. Retries up to 2 times with structural repair context if Gemini output is incomplete;
 * NEVER falls back silently to hardcoded presets or cross-topic demo copy.
 */
export async function generateScriptForBatchItem(
  item: Pick<BatchJobItem, 'theme' | 'category' | 'angle' | 'hookHint' | 'sources'> & {
    variationIndex?: number;
    batchCooldownIds?: Set<string>;
  }
): Promise<{
  hookText: string;
  youtubeTitle: string;
  caption: string;
  hashtags: string[];
  archetypeLabel: string;
  generatedBy: 'gemini';
  beats: BatchBeatSpec[];
}> {
  const ai = createGeminiClient();
  const isDev = isDevOrCodeTopic(item.category, item.theme);

  let branding = resolveChannelCtaProfile();
  try {
    const kit = getChannelBrandingKit();
    branding = resolveChannelCtaProfile({
      handle: kit.handle,
      brandName: kit.brandName,
      tagline: kit.tagline,
    });
  } catch {
    // Keep clean neutral default if branding file isn't present yet
  }

  const primitivesGuide = buildUniversalPrimitivesPromptGuide(isDev);
  const basePrompt = [
    `Tu es le Directeur Artistique et Scénariste d'une chaîne française YouTube Shorts / Reels / TikTok style @melvynxdev (montage motion design éditorial, rythme sec, 42–54 secondes).`,
    `SUJET EXACT À TRAITER (100 % sur mesure, zéro contenu générique) :`,
    `- Thème : "${item.theme}"`,
    `- Catégorie : ${item.category}`,
    item.angle ? `- Angle éditorial : ${item.angle}` : '',
    item.hookHint ? `- Piste de hook : ${item.hookHint}` : '',
    item.sources ? `- Sources : ${item.sources}` : '',
    `- Compte chaîne : ${branding.handle} (${branding.tagline})`,
    ``,
    `PRIMITIVES VISUELLES DISPONIBLES (choisis LIBREMENT 7 primitives DIFFÉRENTES pour les beats 1 à 7 — INTERDICTION de répéter deux fois la même primitive) :`,
    primitivesGuide,
    `- "channel_end_cta" : EXCLUSIVEMENT pour le dernier beat (Beat 8).`,
    ``,
    `FORMAT DE SORTIE JSON STRICT (renvoie UNIQUEMENT un objet JSON valide, sans texte autour) :`,
    `{`,
    `  "hookVariants": ["hook 1 <15 mots", "hook 2 <15 mots", "hook 3 <15 mots"],`,
    `  "hookText": "meilleur hook parlé",`,
    `  "youtubeTitle": "titre SEO <= 58 chars",`,
    `  "caption": "légende Instagram/TikTok",`,
    `  "hashtags": ["#tag1", "#tag2", "#tag3", "#tag4"],`,
    `  "beats": [ /* EXACTEMENT 8 OBJETS */ ]`,
    `}`,
    `Champs OBLIGATOIRES sur CHAQUE objet de "beats" :`,
    `  "title" (2-5 mots max 36 chars, jamais tronqué par ...), "highlightWord" (1 mot exact de title), "shortLabel" (1-2 mots), "spokenLine" (10-18 mots FR oral), "visualType" (ID exact ci-dessus), "layoutHint" ("split" ou "fullscreen"), "visualQuery" (2-4 mots photo).`,
    ``,
    `CHAMPS SPÉCIFIQUES OBLIGATOIRES SELON LE "visualType" CHOISI (ne JAMAIS omettre ces clés JSON exactes !) :`,
    `- metric_shock_hook -> "statValue": "string", "statLabel": "string", "stampWord": "string"`,
    `- dot_population_scale -> "matrixHighlightPct": number (1..98), "matrixCalloutLabel": "string"`,
    `- paper_receipt_payslip -> "receiptItems": [{"label":"...","amount":"...","highlight":true,"tone":"negative|positive|neutral"}], "receiptTotalLabel": "string", "receiptTotalValue": "string" (min 3 items)`,
    `- countdown_calendar_stamp -> "calendarMonth": "string", "calendarYear": "string", "calendarDaysMarked": [1,15], "calendarHighlightDay": 15, "calendarNote": "string", "stampWord": "string"`,
    `- balance_scale_duel -> "leftCard": {"label":"...","value":"...","sub":"..."}, "rightCard": {"label":"...","value":"...","sub":"..."}, "scaleTilt": "left|right|balanced"`,
    `- trap_barrier_alert -> "barrierBadge": "string", "barrierRuleText": "string", "bullets": ["...","...","..."]`,
    `- hydraulic_compressor -> "compressorFrom": "string", "compressorTo": "string", "compressorUnitLabel": "string"`,
    `- scrolling_checklist_spotlight -> "bullets": ["item 1", "item 2", "item 3"] (min 3 strings)`,
    `- radial_mindmap_hub -> "mindmapCenter": "string", "mindmapNodes": [{"label":"...","detail":"..."}] (min 3 nodes)`,
    `- audit_table_detector -> "auditRows": [{"label":"...","detail":"...","status":"alert|ok|removed","badge":"..."}] (min 3 rows)`,
    `- profile_objection_deck -> "profileCards": [{"name":"...","role":"...","metric":"...","quote":"..."}] (min 2 cards)`,
    `- notification_explosion_stamp -> "notifCount": "string", "notifItems": [{"sender":"...","message":"...","time":"..."}] (min 2 items), "stampWord": "string"`,
    `- segmented_quota_slider -> "quotaActualLabel": "string", "quotaPlannedLabel": "string", "gaugePct": number, "quotaBars": [{"label":"...","pct":number}]`,
    `- hand_drawn_marker_highlight -> "quoteText": "string", "quoteHighlight": "string", "sourceLabel": "string"`,
    `- before_after_morph -> "beforeBadText": "string", "afterGoodText": "string"`,
    `- animated_data_chart -> "chartUnit": "string", "chartPoints": [{"label":"...","value":13,"highlight":false}] (min 4 points)`,
    `- split_comparison_window -> "comparisonLeft": {"label":"...","value":"...","ratio":0.8}, "comparisonRight": {"label":"...","value":"...","ratio":0.25}, "multiplierBadge": "string"`,
    `- process_pipeline -> "steps": ["étape 1", "étape 2", "étape 3"] (min 3 strings)`,
    isDev ? `- terminal_chat_window -> "terminalCmd": "string", "terminalOut": ["ligne 1", "ligne 2"] (min 2 strings)` : '',
    `- rotary_control_deck -> "dialKnobs": [{"label":"...","value":80,"unit":"%","active":true}] (3 knobs)`,
    `- globe_network_flow -> "globeOrigin": "string", "globeDestinations": [{"label":"...","value":"..."}] (min 2 destinations)`,
    `- editorial_evidence_board -> "fanCards": [{"tag":"...","metric":"...","label":"..."}] (3 cards)`,
    `- channel_end_cta -> "statValue": "${branding.handle}", "statLabel": "${branding.tagline}"`,
    ``,
    `EXEMPLE DE BEAT VALIDE (respecte exactement ces noms de clés) :`,
    `{"title":"Clés API exposées","highlightWord":"exposées","shortLabel":"ALERTE","spokenLine":"Un serveur MCP mal isolé lit tes variables locales en deux secondes.","visualType":"metric_shock_hook","layoutHint":"split","visualQuery":"developpeur code terminal securite","statValue":"1 fichier","statLabel":"Suffit à exposer tes clés API en clair","stampWord":"CRITIQUE"}`,
    ``,
    `RÈGLES DE STRUCTURE & DE QUALITÉ STRICTES :`,
    `1. GÉNÈRE D'ABORD "hookVariants" : exactement 3 variantes de hook parlé (< 15 mots chacune). Zéro salut/intro ("dans cette vidéo", "bonjour").`,
    `2. "beats" DOIT contenir EXACTEMENT 8 objets : Beats 1..7 avec 7 primitives DISTINCTES + Beat 8 obligatoirement en visualType="channel_end_cta" (sans JAMAIS demander de commentaire).`,
    `3. Longueur totale : 95 à 145 mots parlés au total (12 à 17 mots par beat).`,
    `4. Re-hook géométrique : varie "layoutHint" entre "split" et "fullscreen" (au moins 2 beats "fullscreen" au milieu ; Beats 1 et 8 en "split").`,
    `5. INTERDICTIONS : zéro tiret cadratin (—), zéro cliché ("révolutionnaire", "incontournable", "plongeons dans"), zéro étiquette méta bidon.${!isDev ? ' Sujet non technique : interdit de mentionner terminal/code/CLI/GitHub !' : ''}`,
  ]
    .filter(Boolean)
    .join('\n');

  let lastErrors: string[] = [];
  let lastPartialBeats: BatchBeatSpec[] = [];

  for (let attempt = 0; attempt <= MAX_GEMINI_REPAIR_RETRIES; attempt++) {
    const prompt =
      attempt === 0
        ? basePrompt
        : buildRetryRepairPrompt(basePrompt, lastErrors, lastPartialBeats);

    try {
      const response = await generateContentWithRetry(
        ai,
        {
          model: DEFAULT_GEMINI_MODEL,
          contents: prompt,
          config: {
            responseMimeType: 'application/json',
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            maxOutputTokens: 8192,
          },
        },
        {
          timeoutMs: GEMINI_SCRIPT_TIMEOUT_MS,
          onRetry: ({ model, attempt: retryAttempt, error, delayMs }) => {
            console.warn(
              `[batch-gemini] Retry API ${model} (#${retryAttempt}, pause ${delayMs}ms) pour "${item.theme}": ${error}`
            );
          },
        }
      );

      const finishReason = response.candidates?.[0]?.finishReason;
      const rawPlan = extractJsonFromModelText<RawGeminiPlan>(response.text, {});

      const normalized = normalizeGeminiPlanToBeats(
        rawPlan,
        item,
        branding.handle,
        branding.tagline,
        isDev
      );

      const validation = validateFullShortPlan(
        {
          hookText: normalized.hookText,
          hookVariants: normalized.hookVariants,
          beats: normalized.beats,
        },
        { isDevTopic: isDev }
      );

      if (validation.valid) {
        const mediaPicks = selectBottomMediaForShort({
          beats: normalized.beats,
          category: item.category,
          theme: item.theme,
          batchCooldownIds: item.batchCooldownIds,
        });

        const usedQueryHashes = new Set<string>();
        const cachedUrlsPerBeat = await Promise.all(
          normalized.beats.map(async (b, bIdx) => {
            const layout = resolveBeatLayout(b, bIdx, normalized.beats.length);
            if (layout === 'fullscreen' || !b.visualQuery || bIdx === normalized.beats.length - 1) {
              return undefined;
            }
            const cached = await resolveAndCacheVisualQuery(b.visualQuery, usedQueryHashes).catch(() => null);
            return cached ? [cached] : undefined;
          })
        );

        const enrichedBeats: BatchBeatSpec[] = normalized.beats.map((b, bIdx) => {
          const pick = mediaPicks[bIdx];
          if (!pick) return b;
          pick.subBrollKeys.forEach((id) => item.batchCooldownIds?.add(id));
          return {
            ...b,
            brollKey: pick.primaryId,
            subBrollKeys: pick.subBrollKeys,
            subBrollUrls: cachedUrlsPerBeat[bIdx],
            brollCaption: pick.caption,
          };
        });

        return {
          hookText: normalized.hookText,
          youtubeTitle: normalized.youtubeTitle,
          caption: normalized.caption,
          hashtags: normalized.hashtags,
          archetypeLabel: 'Melvynx Universel IA',
          generatedBy: 'gemini',
          beats: enrichedBeats,
        };
      }

      lastPartialBeats = normalized.beats;
      lastErrors = validation.errors;
      console.warn(
        `[batch-gemini] Tentative ${attempt + 1}/${MAX_GEMINI_REPAIR_RETRIES + 1} rejetée pour "${item.theme}" (beats=${normalized.beats.length}, finishReason=${String(finishReason || 'unknown')}): ${validation.errors.join(' | ')}`
      );
    } catch (err) {
      const cleanMessage = formatGeminiErrorMessage(err);
      lastErrors = [cleanMessage];
      console.warn(
        `[batch-gemini] Erreur tentative ${attempt + 1}/${MAX_GEMINI_REPAIR_RETRIES + 1} pour "${item.theme}": ${cleanMessage}`
      );
      if (isNonRetryableGeminiError(err) || isTransientGeminiError(err)) {
        throw new Error(`Échec génération Gemini pour "${item.theme}": ${cleanMessage}`);
      }
    }
  }

  throw new Error(
    `Échec génération Gemini pour "${item.theme}" après ${MAX_GEMINI_REPAIR_RETRIES + 1} tentatives: ${lastErrors.slice(0, 3).join(' | ')}`
  );
}

export { buildTimedProjectFromBeatAudios };

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildGeminiScriptResponseSchema,
  buildRetryRepairPrompt,
  normalizeGeminiPlanToBeats,
} from './batchGeminiPlanner';
import { extractJsonFromModelText } from './geminiClient';
import { validateFullShortPlan } from '../engine/shortPrimitivesSchema';

test('buildGeminiScriptResponseSchema provides dev/non-dev enums without FSM-unrolling minItems/maxItems', () => {
  const devSchema = buildGeminiScriptResponseSchema(true);
  const nonDevSchema = buildGeminiScriptResponseSchema(false);

  const beatsSchema = devSchema.properties?.beats;
  assert.equal(beatsSchema?.minItems, undefined);
  assert.equal(beatsSchema?.maxItems, undefined);
  assert.equal(beatsSchema?.items?.propertyOrdering, undefined);

  const devVisualEnum = beatsSchema?.items?.properties?.visualType?.enum || [];
  const nonDevVisualEnum = nonDevSchema.properties?.beats?.items?.properties?.visualType?.enum || [];

  assert.ok(devVisualEnum.includes('terminal_chat_window'));
  assert.ok(!nonDevVisualEnum.includes('terminal_chat_window'));
  assert.ok(devVisualEnum.includes('channel_end_cta'));
  assert.deepEqual(beatsSchema?.items?.properties?.layoutHint?.enum, ['split', 'fullscreen']);
});

test('extractJsonFromModelText handles fenced markdown JSON cleanly', () => {
  const parsed = extractJsonFromModelText<{ ok: boolean; count: number }>(
    '```json\n{"ok":true,"count":8}\n```',
    { ok: false, count: 0 }
  );
  assert.deepEqual(parsed, { ok: true, count: 8 });
});

test('normalizeGeminiPlanToBeats does not turn a 1-beat partial output into channel_end_cta prematurely', () => {
  const normalized = normalizeGeminiPlanToBeats(
    {
      hookVariants: ['Tout le monde connecte des serveurs MCP à Claude Code sans vérifier ce fichier.'],
      beats: [
        {
          title: 'Faille MCP Claude Code',
          highlightWord: 'MCP',
          shortLabel: 'FAILLE',
          spokenLine: 'Un serveur MCP mal isolé peut exposer tes clés API en moins de deux secondes.',
          visualType: 'metric_shock_hook',
          layoutHint: 'split',
          statValue: '~/.claude.json',
          statLabel: 'Clés locales lisibles sans cloisonnement',
          stampWord: 'ALERTE',
        },
      ],
    },
    { theme: 'Claude Code et serveurs MCP', category: 'IA' },
    '@studio.decode',
    'Décryptage tech sourcé',
    true
  );

  assert.equal(normalized.beats.length, 1);
  assert.equal(normalized.beats[0].visualType, 'metric_shock_hook');

  const repairPrompt = buildRetryRepairPrompt(
    'BASE PROMPT',
    ['Le plan doit contenir 7 ou 8 beats (reçu: 1)'],
    normalized.beats
  );
  assert.ok(repairPrompt.includes('8 objets complets'));
  assert.ok(repairPrompt.includes('metric_shock_hook'));
});

test('normalizeGeminiPlanToBeats validates a full 8-beat Claude Code MCP plan cleanly', () => {
  const normalized = normalizeGeminiPlanToBeats(
    {
      hookVariants: [
        'Tout le monde connecte des serveurs MCP. Mais un seul fichier peut livrer tes clés API.',
        'Claude Code lit tes serveurs MCP. Voici la faille cachée qui expose tes tokens.',
        'Un serveur MCP tiers peut exfiltrer tes secrets locaux sans alerte visible.',
      ],
      beats: [
        {
          title: 'Faille MCP Claude Code',
          highlightWord: 'MCP',
          shortLabel: 'HOOK',
          spokenLine: 'Tout le monde branche des serveurs MCP sur Claude Code sans isoler ses secrets locaux.',
          visualType: 'metric_shock_hook',
          layoutHint: 'split',
          statValue: '3 risques',
          statLabel: 'Le trilemme létal documenté sur les agents MCP',
          stampWord: 'DANGER',
        },
        {
          title: 'Le fichier ~/.claude.json',
          highlightWord: '~/.claude.json',
          shortLabel: 'TERMINAL',
          spokenLine: 'Dans le fichier de configuration local tes jetons OAuth et variables dorment parfois en clair.',
          visualType: 'terminal_chat_window',
          layoutHint: 'split',
          terminalCmd: 'cat ~/.claude.json | jq .mcpServers',
          terminalOut: ['API_KEY exposée en clair', 'Droits lecture fichier actifs'],
        },
        {
          title: 'Le trilemme de sécurité',
          highlightWord: 'trilemme',
          shortLabel: 'TRILEMME',
          spokenLine: 'Simon Willison résume la faille quand trois conditions critiques se croisent dans le même agent.',
          visualType: 'radial_mindmap_hub',
          layoutHint: 'fullscreen',
          mindmapCenter: 'Trilemme létal',
          mindmapNodes: [
            { label: 'Accès secrets', detail: 'Fichiers .env et tokens' },
            { label: 'Contenu externe', detail: 'Issues ou pages web' },
            { label: 'Sortie réseau', detail: 'Requêtes HTTP sortantes' },
          ],
        },
        {
          title: 'Dérive de facture API',
          highlightWord: 'facture',
          shortLabel: 'COÛTS',
          spokenLine: 'Sans plafond dur une boucle MCP fait grimper la note de treize dollars à deux mille.',
          visualType: 'animated_data_chart',
          layoutHint: 'fullscreen',
          chartUnit: '$',
          chartPoints: [
            { label: 'Jour 1', value: 13 },
            { label: 'Jour 7', value: 140 },
            { label: 'Jour 15', value: 680 },
            { label: 'Jour 30', value: 2000, highlight: true },
          ],
        },
        {
          title: 'Audit de tes serveurs',
          highlightWord: 'Audit',
          shortLabel: 'AUDIT',
          spokenLine: 'Inspecte chaque connecteur installé pour bloquer l’injection de prompt et les écritures silencieuses.',
          visualType: 'audit_table_detector',
          layoutHint: 'fullscreen',
          auditRows: [
            { label: 'Serveur non signé', detail: 'Exécute du shell arbitraire', status: 'alert', badge: 'BLOQUER' },
            { label: 'Clé scope large', detail: 'Accès admin complet', status: 'removed', badge: 'RÉDUIRE' },
            { label: 'Sandbox Docker', detail: 'Réseau restreint', status: 'ok', badge: 'VALIDÉ' },
          ],
        },
        {
          title: 'Avant vs après isolation',
          highlightWord: 'isolation',
          shortLabel: 'SOLUTION',
          spokenLine: 'Passe tes serveurs sensibles en lecture seule avec plafond de dépense et validation manuelle.',
          visualType: 'before_after_morph',
          layoutHint: 'fullscreen',
          beforeBadText: 'Clés admin globales en clair et validation automatique des outils.',
          afterGoodText: 'Jetons scopés, sandbox isolée et plafond mensuel strict.',
        },
        {
          title: 'Les 3 réflexes immédiats',
          highlightWord: 'réflexes',
          shortLabel: 'CHECKLIST',
          spokenLine: 'Vérifie tes permissions, borne ton budget API et n’active jamais un serveur inconnu sans audit.',
          visualType: 'scrolling_checklist_spotlight',
          layoutHint: 'split',
          bullets: [
            'Auditer ~/.claude.json avant chaque ajout',
            'Limiter les tokens aux droits stricts',
            'Fixer un plafond de dépense mensuel dur',
          ],
        },
        {
          title: 'Abonne-toi maintenant',
          highlightWord: 'Abonne-toi',
          shortLabel: 'SUITE',
          spokenLine: 'Abonne-toi et active la cloche pour éviter ce piège sur ton terminal Claude Code.',
          visualType: 'channel_end_cta',
          layoutHint: 'split',
        },
      ],
    },
    { theme: 'Claude Code et serveurs MCP : la faille cachée qui vole tes clés API', category: 'IA' },
    '@studio.decode',
    'Décryptage tech & sécurité',
    true
  );

  const check = validateFullShortPlan(
    {
      hookText: normalized.hookText,
      hookVariants: normalized.hookVariants,
      beats: normalized.beats,
    },
    { isDevTopic: true }
  );
  assert.equal(check.valid, true, check.errors.join(' | '));
});

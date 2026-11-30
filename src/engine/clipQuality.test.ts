import assert from 'node:assert/strict';
import test from 'node:test';
import { planFraming } from './clipFraming';
import { auditClipQuality, type ClipQualityInput } from './clipQuality';
import { assessFreshness } from './clipRules';

function baseInput(overrides: Partial<ClipQualityInput> = {}): ClipQualityInput {
  return {
    freshness: assessFreshness(new Date().toISOString()),
    framing: planFraming({ width: 1920, height: 1080 }, 'duo-stack'),
    durationSec: 68,
    wantsTikTokRewards: true,
    subtitles: { maxWordsPerCue: 3, singleLine: true, boxesInsideSafeZone: true },
    hook: 'CE QUE LE P*RNO FAIT VRAIMENT',
    caption: 'Une analyse sans mot interdit.',
    hashtags: ['#extrait', '#interview', '#france'],
    voiceToMusicDb: 18.4,
    ...overrides,
  };
}

test('un clip conforme passe les sept portes', () => {
  const report = auditClipQuality(baseInput());
  assert.equal(report.passed, true);
  assert.equal(report.score, 7);
  assert.deepEqual(report.issues, []);
});

test('une archive reste signalée sans bloquer le rendu', () => {
  const report = auditClipQuality(
    baseInput({ freshness: assessFreshness('2023-05-12T00:00:00.000Z') })
  );
  const freshness = report.checks.find((check) => check.id === 'freshness');
  assert.equal(freshness?.passed, false);
  assert.equal(freshness?.blocking, false);
  assert.equal(report.passed, true);
});

test('un clip de 45 s échoue aux Rewards', () => {
  const report = auditClipQuality(baseInput({ durationSec: 45 }));
  assert.equal(report.passed, false);
  const duration = report.checks.find((check) => check.id === 'duration');
  assert.equal(duration?.passed, false);
  assert.match(report.issues.join(' '), /monétisation/);
});

test('un hashtag banni ou un hook non censuré bloque', () => {
  const hashtag = auditClipQuality(baseInput({ hashtags: ['#extrait', '#porno'] }));
  assert.equal(hashtag.passed, false);
  const hook = auditClipQuality(baseInput({ hook: 'LE PORNO EXPLIQUE' }));
  assert.equal(hook.passed, false);
});

test('une musique trop forte bloque', () => {
  const report = auditClipQuality(baseInput({ voiceToMusicDb: 6.2 }));
  assert.equal(report.passed, false);
  assert.match(report.issues.join(' '), /musique/);
});

test('un cadrage non plein écran bloque', () => {
  const plan = planFraming({ width: 1920, height: 1080 }, 'solo-center');
  const sabotage = { ...plan, panels: [{ ...plan.panels[0], out: { x: 40, y: 610, w: 1000, h: 562 } }] };
  const report = auditClipQuality(baseInput({ framing: { ...sabotage, coverage: 0.29 } }));
  assert.equal(report.passed, false);
  const check = report.checks.find((entry) => entry.id === 'full_bleed');
  assert.equal(check?.passed, false);
});

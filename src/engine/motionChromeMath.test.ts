import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeCursorTrajectory,
  computeRollingMetric,
  computeTypewriter,
  detectBrandBadgeFromText,
  resolveVerifiedNotoSlug,
} from './motionChromeMath';

test('computeCursorTrajectory interpolates cleanly and fires click ripple deterministically', () => {
  const wps = [
    { t: 0.2, x: 20, y: 30 },
    { t: 0.7, x: 76, y: 62, clickAt: 0.75 },
  ];

  const early = computeCursorTrajectory(0.05, wps);
  assert.equal(early.visible, false);

  const mid = computeCursorTrajectory(0.45, wps);
  assert.equal(mid.visible, true);
  assert.ok(mid.x > 25 && mid.x < 70);
  assert.ok(mid.y > 32 && mid.y < 60);

  const clickFrame = computeCursorTrajectory(0.84, wps);
  assert.equal(clickFrame.clicking, true);
  assert.ok(clickFrame.pressScale < 1);
  assert.ok(clickFrame.rippleProgress > 0 && clickFrame.rippleProgress < 1);
});

test('computeTypewriter progressively reveals string deterministically', () => {
  const start = computeTypewriter('mlv.sh/r', 0.1, 0.2, 1.0);
  assert.equal(start.visibleText, '');
  assert.equal(start.progress, 0);

  const mid = computeTypewriter('mlv.sh/r', 0.6, 0.2, 1.0);
  assert.equal(mid.visibleText, 'mlv.');
  assert.ok(mid.progress > 0.45 && mid.progress < 0.55);

  const done = computeTypewriter('mlv.sh/r', 1.4, 0.2, 1.0);
  assert.equal(done.visibleText, 'mlv.sh/r');
  assert.equal(done.progress, 1);
});

test('computeRollingMetric interpolates integers, decimals, and spaced French thousands', () => {
  const halfPct = computeRollingMetric('-28 %', 0.48, 0.08, 0.88);
  assert.match(halfPct, /^-\d+ %$/);
  const donePct = computeRollingMetric('-28 %', 1.0, 0.08, 0.88);
  assert.equal(donePct, '-28 %');

  const doneEuro = computeRollingMetric('1 426 €', 1.0, 0.08, 0.88);
  assert.equal(doneEuro, '1 426 €');

  const doneComma = computeRollingMetric('+1,6 %', 1.0, 0.08, 0.88);
  assert.equal(doneComma, '+1,6 %');

  assert.equal(computeRollingMetric('ACTIF', 0.5), 'ACTIF');
});

test('resolveVerifiedNotoSlug always returns an existing file inside public/icons', () => {
  const samples = [
    ['Temps passé', 'clock'],
    ['Fiche de paie 1426 €', 'money'],
    ['Code Python & API GitHub', 'code'],
    ['Banque de France 2026', ''],
    ['Alerte blocage interdit', ''],
    ['Sujet totalement neutre', ''],
  ];
  for (const [hint, kind] of samples) {
    const slug = resolveVerifiedNotoSlug(hint, kind);
    const svgPath = path.resolve(process.cwd(), 'public', 'icons', `${slug}.svg`);
    assert.equal(fs.existsSync(svgPath), true, `Missing SVG for slug ${slug}`);
  }
});

test('detectBrandBadgeFromText detects relevant brands and returns null on generic themes', () => {
  assert.equal(detectBrandBadgeFromText('Claude Code analyse ton repo'), 'claude');
  assert.equal(detectBrandBadgeFromText('Dépôt GitHub open source'), 'github');
  assert.equal(detectBrandBadgeFromText('Ticket de caisse restaurant'), null);
});

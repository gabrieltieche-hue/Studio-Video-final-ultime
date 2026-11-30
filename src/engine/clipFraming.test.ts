import assert from 'node:assert/strict';
import test from 'node:test';
import { buildFramingChain, framingCoverage, planFraming } from './clipFraming';

test('solo centré : crop 9:16 au milieu, plein écran', () => {
  const plan = planFraming({ width: 1920, height: 1080 }, 'solo-center');
  assert.equal(plan.mode, 'solo-center');
  assert.equal(plan.panels.length, 1);
  assert.deepEqual(plan.panels[0].crop, { x: 656, y: 0, w: 608, h: 1080 });
  assert.deepEqual(plan.panels[0].out, { x: 0, y: 0, w: 1080, h: 1920 });
  assert.equal(framingCoverage(plan), 1);
});

test('solo gauche / droite : le crop reste dans la source', () => {
  const left = planFraming({ width: 1920, height: 1080 }, 'solo-left');
  const right = planFraming({ width: 1920, height: 1080 }, 'solo-right');
  assert.equal(left.panels[0].crop.x, 77);
  assert.equal(right.panels[0].crop.x, 1920 - 608 - 77);
  assert.ok(right.panels[0].crop.x + right.panels[0].crop.w <= 1920);
});

test('duo : deux panneaux empilés qui remplissent 1920 px', () => {
  const plan = planFraming({ width: 1920, height: 1080 }, 'duo-stack');
  assert.equal(plan.mode, 'duo-stack');
  assert.equal(plan.panels.length, 2);
  assert.equal(plan.panels[0].out.h + plan.panels[1].out.h, 1920);
  assert.equal(plan.panels[0].crop.w, 1215);
  assert.equal(plan.panels[1].crop.x, 1920 - 1215);
  assert.equal(framingCoverage(plan), 1);

  const chain = buildFramingChain(plan);
  assert.match(chain, /split=2/);
  assert.match(chain, /vstack=inputs=2/);
  assert.doesNotMatch(chain, /pad=/);
});

test('une source verticale n’est jamais recadrée en 16:9', () => {
  const plan = planFraming({ width: 1080, height: 1920 }, 'auto');
  assert.equal(plan.mode, 'vertical');
  assert.match(buildFramingChain(plan), /force_original_aspect_ratio=increase/);
});

test('le cadrage ne réintroduit jamais de bandes vides', () => {
  for (const mode of ['solo-center', 'solo-left', 'solo-right', 'duo-stack'] as const) {
    const chain = buildFramingChain(planFraming({ width: 1920, height: 1080 }, mode));
    assert.doesNotMatch(chain, /pad=|force_original_aspect_ratio=decrease/);
    assert.match(chain, /scale=1080:/);
  }
});

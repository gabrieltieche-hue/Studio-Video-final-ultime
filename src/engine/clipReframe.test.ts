import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCropXExpression,
  computeCropKeyframes,
  isSkinPixel,
  skinCentroid,
  type SkinSample,
} from './clipReframe';

test('la détection de peau accepte les carnations claires et foncées', () => {
  assert.equal(isSkinPixel(232, 186, 160), true);
  assert.equal(isSkinPixel(128, 82, 62), true);
  assert.equal(isSkinPixel(40, 70, 160), false);
  assert.equal(isSkinPixel(20, 20, 20), false);
  assert.equal(isSkinPixel(240, 240, 240), false);
});

test('le centroïde suit un visage à gauche puis à droite', () => {
  const width = 40;
  const height = 20;
  const frame = new Uint8Array(width * height * 3);
  for (let y = 4; y < 12; y += 1) {
    for (let x = 2; x < 10; x += 1) {
      const offset = (y * width + x) * 3;
      frame[offset] = 210;
      frame[offset + 1] = 160;
      frame[offset + 2] = 135;
    }
  }
  const left = skinCentroid(frame, width, height);
  assert.ok(left.cx !== null && left.cx < 0.35);
  assert.ok(left.coverage > 0.05);

  const empty = new Uint8Array(width * height * 3);
  assert.equal(skinCentroid(empty, width, height).cx, null);
});

test('sans visage détecté, on garde un crop centré', () => {
  const samples: SkinSample[] = Array.from({ length: 40 }, (_, index) => ({
    t: index * 0.25,
    cx: null,
    coverage: 0,
  }));
  const plan = computeCropKeyframes(samples, { sourceWidth: 1920, cropWidth: 608 });
  assert.equal(plan.usedTracking, false);
  assert.deepEqual(plan.keyframes, [{ t: 0, x: 656 }]);
});

test('un visage qui change de côté crée des keyframes de suivi', () => {
  const samples: SkinSample[] = Array.from({ length: 80 }, (_, index) => {
    const leftSide = index < 40;
    return {
      t: index * 0.25,
      cx: leftSide ? 0.18 : 0.82,
      coverage: 0.06,
    };
  });
  const plan = computeCropKeyframes(samples, { sourceWidth: 1920, cropWidth: 608 });
  assert.equal(plan.usedTracking, true);
  assert.ok(plan.keyframes.length >= 2);
  const first = plan.keyframes[0].x;
  const last = plan.keyframes[plan.keyframes.length - 1].x;
  assert.ok(last > first);
  assert.ok(plan.keyframes.every((keyframe) => keyframe.x >= 0 && keyframe.x <= 1312));
});

test('l’expression ffmpeg est un escalier valide et borné', () => {
  const expression = buildCropXExpression([
    { t: 0, x: 656 },
    { t: 2.5, x: 120 },
    { t: 9, x: 900 },
  ]);
  assert.equal(expression, 'if(lt(t,2.50),656,if(lt(t,9.00),120,900))');
  assert.equal(buildCropXExpression([{ t: 0, x: 42 }]), '42');
  assert.equal(buildCropXExpression([]), '0');
});

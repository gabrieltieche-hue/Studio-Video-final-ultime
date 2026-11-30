import assert from 'node:assert/strict';
import test from 'node:test';
import { planFraming } from '../engine/clipFraming';
import {
  buildClipAudioGraph,
  buildClipVideoGraph,
  buildScrimBoxes,
  escapeFilterPath,
  gainToTarget,
  musicFilterChain,
  voiceFilterChain,
} from './clipRenderer';

test('la chaîne vidéo est plein cadre, sous-titrée et sans pad', () => {
  const graph = buildClipVideoGraph({
    framing: planFraming({ width: 1920, height: 1080 }, 'solo-center'),
    subtitlesPath: '/app/storage/subs.ass',
    fontsDir: '/app/public/fonts',
    accentHex: '#FFC531',
    durationSec: 68,
  });
  assert.match(graph, /crop=608:1080:656:0/);
  assert.match(graph, /scale=1080:1920/);
  assert.match(graph, /ass=filename='\/app\/storage\/subs\.ass'/);
  assert.match(graph, /fontsdir='\/app\/public\/fonts'/);
  assert.match(graph, /drawbox=x=56:y=1450/);
  assert.match(graph, /color=c=0xFFC531/);
  assert.match(graph, /geq=lum='if\(lt\(X,884\*T\/68\.000\),255,0\)'/);
  assert.doesNotMatch(graph, /pad=/);
  assert.doesNotMatch(graph, /1000:562/);
  assert.doesNotMatch(graph, /gblur|boxblur/);
});

test('le duo empile deux plans plein cadre', () => {
  const graph = buildClipVideoGraph({
    framing: planFraming({ width: 1920, height: 1080 }, 'duo-stack'),
    subtitlesPath: '/tmp/subs.ass',
    fontsDir: '/tmp/fonts',
    accentHex: '#29E0FF',
    durationSec: 70,
  });
  assert.match(graph, /split=2/);
  assert.match(graph, /vstack=inputs=2/);
});

test('les scrims couvrent le haut et le bas sans toucher la zone des sous-titres', () => {
  const boxes = buildScrimBoxes();
  assert.ok(boxes.length >= 18);
  assert.ok(boxes.some((box) => box.includes('y=0:')));
  assert.ok(boxes.some((box) => box.includes('y=1120:')));
});

test('le mix sépare la voix avant le sidechain (asplit obligatoire)', () => {
  const graph = buildClipAudioGraph({
    durationSec: 68,
    musicIndex: 1,
    impactIndex: 2,
    whooshIndex: 3,
  });
  assert.match(graph, /\[0:a\]asplit=2\[vmain\]\[vsc\]/);
  assert.match(graph, /\[1:a\]\[vsc\]sidechaincompress/);
  assert.match(graph, /amix=inputs=4:normalize=0/);
});

test('sans musique, les index SFX restent justes', () => {
  const graph = buildClipAudioGraph({ durationSec: 68, impactIndex: 1, whooshIndex: 2 });
  assert.match(graph, /\[1:a\]volume=0\.60/);
  assert.match(graph, /\[2:a\]volume=0\.30/);
  assert.match(graph, /amix=inputs=4/);
});

test('la musique est normalisée puis posée 8 dB sous la voix', () => {
  const chain = musicFilterChain(68);
  assert.match(chain, /loudnorm=I=-24/);
  assert.match(chain, /volume=-8dB/);
  assert.match(chain, /afade=t=in/);
  assert.match(chain, /afade=t=out/);
});

test('la voix de la source est nettoyée sans être écrasée', () => {
  const chain = voiceFilterChain(68);
  assert.match(chain, /highpass=f=85/);
  assert.match(chain, /loudnorm=I=-15/);
  assert.match(chain, /acompressor/);
});

test('le gain final vise -14,2 LUFS et reste borné', () => {
  assert.equal(Number(gainToTarget(-20.2).toFixed(1)), 6);
  assert.equal(gainToTarget(-40), 12);
  assert.equal(gainToTarget(-2), -12);
  assert.equal(Number(gainToTarget(-14.2).toFixed(1)), 0);
});

test('les chemins de filtres sont échappés', () => {
  assert.equal(escapeFilterPath('/tmp/a:b/subs.ass'), '/tmp/a\\:b/subs.ass');
  assert.equal(escapeFilterPath("/tmp/it's/subs.ass"), "/tmp/it\\'s/subs.ass");
});

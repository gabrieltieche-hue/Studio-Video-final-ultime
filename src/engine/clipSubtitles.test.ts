import assert from 'node:assert/strict';
import test from 'node:test';
import { CLIP_LAYOUT } from './clipRules';
import {
  assColor,
  assTime,
  buildClipAss,
  estimateSubtitleFontSize,
  groupWordsIntoCues,
  subtitleAudit,
  type TimedWord,
} from './clipSubtitles';

const words: TimedWord[] = [
  { word: 'Tu', start: 0.1, end: 0.35 },
  { word: 'gagnes', start: 0.4, end: 0.8 },
  { word: 'combien', start: 0.85, end: 1.3 },
  { word: 'il', start: 1.9, end: 2.1 },
  { word: 'refuse', start: 2.15, end: 2.5 },
  { word: 'puis', start: 2.55, end: 2.8 },
  { word: 'lâche', start: 2.85, end: 3.2 },
  { word: 'tout', start: 3.25, end: 3.6 },
];

test('les blocs font trois mots maximum', () => {
  const cues = groupWordsIntoCues(words, 0, 4);
  assert.ok(cues.length >= 2);
  for (const cue of cues) {
    assert.ok(cue.words.length <= 3);
    assert.ok(cue.words.map((word) => word.word).join(' ').length <= CLIP_LAYOUT.subtitles.maxChars);
    assert.ok(cue.end > cue.start);
  }
});

test('les timings sont relatifs au clip, pas à la source', () => {
  const shifted = words.map((word) => ({
    ...word,
    start: word.start + 52.16,
    end: word.end + 52.16,
  }));
  const cues = groupWordsIntoCues(shifted, 52.16, 124.78);
  assert.ok(cues.length >= 2);
  assert.ok(cues[0].start >= 0 && cues[0].start < 0.5);
  assert.ok(cues[cues.length - 1].end <= 72.62);
});

test('la taille s’auto-ajuste sans jamais déborder', () => {
  assert.equal(estimateSubtitleFontSize('TU GAGNES'), 96);
  const size = estimateSubtitleFontSize('IL REFUSE PUIS LÂCHE TOUT');
  assert.ok(size >= 58 && size <= 96);
});

test('le QC confirme une seule ligne et la zone sûre', () => {
  const audit = subtitleAudit(groupWordsIntoCues(words, 0, 4));
  assert.equal(audit.maxWords <= 3, true);
  assert.equal(audit.singleLine, true);
  assert.equal(audit.boxesInsideSafeZone, true);
  assert.deepEqual(audit.issues, []);
});

test('l’ASS place les sous-titres dans la zone visible et censure le hook', () => {
  const ass = buildClipAss({
    clipDuration: 30,
    cues: groupWordsIntoCues(words, 0, 4),
    hookLines: ['CE QUE LE PORNO', 'FAIT VRAIMENT'],
    accentHex: '#FF3D7F',
    credit: 'EXTRAIT · TEST',
    cta: 'ÉPISODE COMPLET',
  });
  assert.match(ass, new RegExp(`pos\\(${CLIP_LAYOUT.subtitles.cx},${CLIP_LAYOUT.subtitles.y}\\)`));
  assert.match(ass, new RegExp(`pos\\(56,${CLIP_LAYOUT.hook.y}\\)`));
  assert.match(ass, /P\*RNO/);
  assert.doesNotMatch(ass, /CE QUE LE PORNO/);
  assert.match(ass, /Poppins ExtraBold/);
  assert.match(ass, /Anton/);
});

test('les couleurs et timings ASS sont au bon format', () => {
  assert.equal(assColor('#FF3D7F'), '&H007F3DFF');
  assert.equal(assTime(0), '0:00:00.00');
  assert.equal(assTime(61.5), '0:01:01.50');
  assert.equal(assTime(3725.25), '1:02:05.25');
});

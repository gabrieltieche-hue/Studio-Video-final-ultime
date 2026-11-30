import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildClipTitle,
  buildHookLines,
  buildSentences,
  endsClean,
  opensCold,
  planClips,
  wordsForRange,
  type TranscriptCue,
} from './clipPlanner';

function makeSentences(count: number, stepSec = 8.5, lengthSec = 7.6): TranscriptCue[] {
  return Array.from({ length: count }, (_, index) => {
    const start = index * stepSec;
    return {
      start,
      end: start + lengthSec,
      text: `Le vrai problème numéro ${index + 1} est que personne ne mesure vraiment le résultat.`,
    };
  });
}

test('les cues sont regroupées en phrases complètes', () => {
  const cues: TranscriptCue[] = [
    { start: 0, end: 2, text: 'Le vrai problème' },
    { start: 2, end: 4, text: 'c’est le silence.' },
    { start: 5.5, end: 7, text: 'Ensuite on verra.' },
  ];
  const sentences = buildSentences(cues);
  assert.equal(sentences.length, 2);
  assert.equal(sentences[0].text, 'Le vrai problème c’est le silence.');
  assert.equal(sentences[1].text, 'Ensuite on verra.');
});

test('démarrage à froid et fin propre sont détectés', () => {
  assert.equal(opensCold('Donc voilà ce qui se passe.'), false);
  assert.equal(opensCold('Le vrai problème, c’est le silence.'), true);
  assert.equal(endsClean('Et c’est terminé.'), true);
  assert.equal(endsClean('Et ensuite on'), false);
});

test('les clips font plus de 60 s, ne se chevauchent pas et restent complets', () => {
  const clips = planClips(makeSentences(24), { count: 3, wantsTikTokRewards: true });
  assert.ok(clips.length >= 1);
  for (const clip of clips) {
    assert.ok(clip.duration >= 62, `durée ${clip.duration}`);
    assert.ok(clip.duration <= 95, `durée ${clip.duration}`);
    assert.equal(endsClean(clip.text), true);
  }
  for (let index = 1; index < clips.length; index += 1) {
    assert.ok(clips[index].start >= clips[index - 1].end + 1);
  }
});

test('sans Rewards, la cible reste courte', () => {
  const clips = planClips(makeSentences(12), { count: 2, wantsTikTokRewards: false });
  assert.ok(clips.length >= 1);
  for (const clip of clips) {
    assert.ok(clip.duration >= 20);
    assert.ok(clip.duration <= 60);
  }
});

test('une source trop courte sort en un seul clip honnête', () => {
  const clips = planClips(makeSentences(3, 8.5, 6), { count: 3, wantsTikTokRewards: true });
  assert.equal(clips.length, 1);
  assert.match(clips[0].reasons[0], /plus courte/);
});

test('le hook tient sur deux lignes de quatre mots', () => {
  const lines = buildHookLines('« CE QUE LE PORNO FAIT VRAIMENT DANS TA TÊTE »');
  assert.equal(lines.length, 2);
  assert.ok(lines.every((line) => line.split(' ').length <= 4));
  assert.equal(lines.join(' ').includes('PORNO'), false);
});

test('le hook ne finit jamais sur un mot de liaison', () => {
  const lines = buildHookLines('Mais au total ça fait 2,590% touchable et toi où ça va ?');
  assert.equal(/\b(ET|OU|MAIS|QUE|QUI)$/.test(lines.at(-1) as string), false);
  assert.match(lines.join(' '), /2,590/);
});

test('le titre est lisible, capitalisé et sans amorce', () => {
  const title = buildClipTitle(
    'mais au total ça fait 2,590% touchable et toi où ça va tu veux dire ou pas',
    'Passage 1'
  );
  assert.equal(title[0], title[0].toUpperCase());
  assert.notEqual(title[0], title[0].toLowerCase());
  assert.equal(/\bet$/i.test(title), false);
  assert.ok(title.length <= 58);
});

test('les mots d’un passage gardent des timings croissants', () => {
  const words = wordsForRange(
    [
      { start: 10, end: 12, text: 'Bonjour à tous' },
      { start: 12.2, end: 14, text: 'on commence maintenant' },
    ],
    10,
    14
  );
  assert.equal(words.length, 6);
  for (let index = 1; index < words.length; index += 1) {
    assert.ok(words[index].start >= words[index - 1].start);
    assert.ok(words[index].start >= 10 && words[index].end <= 14);
  }
});

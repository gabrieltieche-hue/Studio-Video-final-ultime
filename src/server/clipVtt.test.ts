import assert from 'node:assert/strict';
import test from 'node:test';
import { buildClipCopy, dedupeRollingCues, parseVtt, ytDlpErrorMessage } from './clipService';

test('une erreur anti-bot devient une action claire', () => {
  const message = ytDlpErrorMessage(
    new Error('ERROR: [youtube] abc: Sign in to confirm you’re not a bot.')
  );
  assert.match(message, /YTDLP_COOKIES_FILE/);
  assert.match(message, /importe la vidéo/i);
});

test('une vidéo privée est expliquée sans jargon', () => {
  assert.match(ytDlpErrorMessage(new Error('Private video')), /privée ou indisponible/);
});

test('une source importée ne fabrique pas de faux lien', () => {
  const copy = buildClipCopy({
    hook: 'CE QUE LE P*RNO FAIT',
    text: 'Une phrase de résumé. Une deuxième phrase plus longue que la première.',
    sourceTitle: 'Money podcast',
    channel: 'Fichier importé',
    sourceUrl: 'local:local-123',
    startSec: 52,
    hashtags: ['#extrait', '#interview', '#france'],
  });
  assert.equal(copy.caption.includes('local:local-123'), false);
  assert.match(copy.caption, /Fichier importé/);
  assert.match(copy.caption, /#extrait/);
});

test('une URL publique garde le timestamp de la source', () => {
  const copy = buildClipCopy({
    hook: 'LE VRAI PRIX',
    text: 'Résumé.',
    sourceTitle: 'Interview',
    channel: 'Studio',
    sourceUrl: 'https://youtu.be/abc',
    startSec: 65,
    hashtags: ['#extrait'],
  });
  assert.match(copy.caption, /https:\/\/youtu\.be\/abc\?t=65/);
});

test('un VTT standard produit des cues horodatés', () => {
  const vtt = [
    'WEBVTT',
    '',
    '00:00:01.000 --> 00:00:03.500',
    'Bonjour à tous',
    '',
    '00:00:03.500 --> 00:00:06.000 align:start position:0%',
    'on commence maintenant',
  ].join('\n');
  const cues = parseVtt(vtt);
  assert.equal(cues.length, 2);
  assert.equal(cues[0].start, 1);
  assert.equal(cues[0].end, 3.5);
  assert.equal(cues[1].start, 3.5);
  assert.equal(cues[1].text, 'on commence maintenant');
});

test('les cues YouTube qui se répètent ne dupliquent pas le texte', () => {
  const cues = dedupeRollingCues([
    { start: 0, end: 2, text: 'bonjour à tous' },
    { start: 1, end: 3, text: 'bonjour à tous et bienvenue' },
    { start: 2, end: 4, text: 'et bienvenue dans ce podcast' },
    { start: 3, end: 5, text: 'et bienvenue dans ce podcast' },
  ]);
  assert.equal(cues.length, 3);
  assert.equal(cues[0].text, 'bonjour à tous');
  assert.equal(cues[1].text, 'et bienvenue');
  assert.equal(cues[2].text, 'et bienvenue dans ce podcast');
});

test('les balises et entités VTT sont nettoyées', () => {
  const vtt = [
    'WEBVTT',
    '',
    '00:00:00.000 --> 00:00:02.000',
    '<c.colorE5E5E5>l’IA</c> &amp; <00:00:01.000>le travail</c>',
  ].join('\n');
  const cues = parseVtt(vtt);
  assert.equal(cues.length, 1);
  assert.equal(cues[0].text, 'l’IA & le travail');
});

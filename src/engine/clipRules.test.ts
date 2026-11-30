import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CLIP_LAYOUT,
  CLIP_SAFE_BOX,
  assessFreshness,
  censorForModeration,
  clipDurationPolicy,
  isBannedHashtag,
  moderationRisk,
  rectInsideSafeZone,
  rewardsEligible,
  safeZoneIssues,
  verticalTextBand,
} from './clipRules';

test('les zones du design tiennent dans la zone sûre des réseaux', () => {
  assert.equal(
    rectInsideSafeZone({
      x: CLIP_LAYOUT.hook.x,
      y: CLIP_LAYOUT.hook.y,
      w: CLIP_LAYOUT.hook.maxWidth,
      h: 220,
    }),
    true
  );
  assert.equal(rectInsideSafeZone(verticalTextBand(CLIP_LAYOUT.subtitles.y, 96)), true);
  assert.equal(rectInsideSafeZone(verticalTextBand(CLIP_LAYOUT.credit.y, 26)), true);
  assert.equal(
    rectInsideSafeZone({
      x: CLIP_LAYOUT.progress.x,
      y: CLIP_LAYOUT.progress.y,
      w: CLIP_LAYOUT.progress.width,
      h: CLIP_LAYOUT.progress.height,
    }),
    true
  );
});

test('un texte à y=1600 est signalé hors zone sûre', () => {
  const issues = safeZoneIssues([
    { name: 'invités', rect: { x: 56, y: 1600, w: 800, h: 40 } },
    { name: 'sous-titre', rect: verticalTextBand(1336, 90) },
  ]);
  assert.equal(issues.length, 1);
  assert.match(issues[0], /invités/);
  assert.equal(CLIP_SAFE_BOX.h, 1338);
});

test('fraîcheur : 48 h frais, 7 j tiède, au-delà archive', () => {
  const now = new Date('2026-11-30T12:00:00.000Z');
  assert.equal(assessFreshness('2026-11-30T06:00:00.000Z', now).level, 'fresh');
  assert.equal(assessFreshness('20261129', now).level, 'fresh');
  assert.equal(assessFreshness('20261128', now).level, 'warm');
  assert.equal(assessFreshness('2026-11-24T12:00:00.000Z', now).level, 'warm');
  assert.equal(assessFreshness('2023-05-12', now).level, 'stale');
  assert.equal(assessFreshness(undefined, now).level, 'unknown');
});

test('censure : le sens reste, le mot interdit disparaît', () => {
  assert.equal(censorForModeration('LE PORNO'), 'LE P*RNO');
  assert.equal(censorForModeration('le racisme ordinaire'), 'le r*cisme ordinaire');
  assert.equal(censorForModeration('RACISME'), 'R*CISME');
  assert.equal(censorForModeration('des ESCLAVES modernes'), 'des E*CLAVES modernes');
  assert.equal(censorForModeration('UN PORTER TRÈS SOLIDE'), 'UN PORTER TRÈS SOLIDE');
  assert.equal(moderationRisk('P*RNO et R*CISME').level, 'none');
  assert.equal(moderationRisk('porno racisme esclaves').level, 'high');
});

test('durée : TikTok Rewards exige plus de 60 s', () => {
  assert.equal(rewardsEligible(61), true);
  assert.equal(rewardsEligible(60), false);
  assert.equal(rewardsEligible(57.4), false);
  const policy = clipDurationPolicy(true);
  assert.ok(policy.minSec > 60);
  assert.ok(policy.targetSec > policy.minSec);
  assert.equal(clipDurationPolicy(false).maxSec, 60);
});

test('hashtags : les mots à risque sont bannis partout', () => {
  assert.equal(isBannedHashtag('#porno'), true);
  assert.equal(isBannedHashtag('#Racisme'), true);
  assert.equal(isBannedHashtag('#esclavage'), true);
  assert.equal(isBannedHashtag('#shorts'), true);
  assert.equal(isBannedHashtag('#interview'), false);
});

---
name: clip-forge
description: Turns one long video into vertical shorts that are actually publishable — full-bleed 9:16 framing, network-safe zones, moderation-safe on-screen text and hashtags, 60 s+ for TikTok Creator Rewards, 3-word one-line captions, measured voice priority. Use when the user says clipping, clip this video, long to short, cut this podcast or interview into shorts, repurpose a YouTube link, or asks why a clip is cropped, muted, moderation-blocked or earning nothing on TikTok.
argument-hint: "<YouTube link or video file> [number of clips]"
allowed-tools: Bash(yt-dlp *) Bash(ffmpeg *) Bash(ffprobe *) Bash(node *) Bash(python3 *)
---

# Clip Forge

One long video in, vertical shorts that survive the platforms out. This is the hard
rulebook: every rule below exists because ignoring it cost reach, money or an account.
The app's **Clipping** section applies all of it automatically; this skill is for doing it
by hand, for auditing what the app produced, and for judging a source before spending a
render.

If the app is running (`npm run dev`), prefer it: `POST /api/clip/probe` then
`POST /api/clip/start`, and poll `GET /api/clip/jobs/:id`. It runs this exact ruleset.

## The seven laws

1. **Fresh source.** A clip on a 3-year-old episode competes with every other clip of it.
   Target content published in the last **24–48 h**; a week is the absolute ceiling.
2. **Full-bleed 9:16.** The video covers **100 %** of a 1080×1920 canvas. No letterbox, no
   blurred pad, no 1000×562 card floating in black. A face on a phone must be big.
3. **Safe zones.** Nothing readable under the platform UI: bottom **450 px** and right
   **140 px** are dead. Names at y≈1600 and a progress bar at y≈1900 are invisible.
4. **Moderation-safe writing.** No forbidden word in clear on screen, in the hook, in the
   caption or in a hashtag. `P*RNO`, not `PORNO`; never `#porno`.
5. **60 s+.** TikTok Creator Rewards only pays on videos **strictly over 60 s**. A 45 s
   clip earns zero there, whatever its views.
6. **The source voice wins.** Dialogue from the original video is the loudest thing in the
   mix by **≥ 12 dB** over the music. A clip where people talk and you hear the music is
   a failed clip.
7. **Three words, one line.** Captions show at most **3 words** on a single line, big,
   with the active word accented. Two-line blocks are forbidden.

Any short that fails a blocking gate is not published. Fix the cause, re-render, re-audit.

## 0. Preflight

```bash
yt-dlp --version && ffmpeg -version && ffprobe -version
```

Missing: install `yt-dlp` (standalone binary) and `ffmpeg` with `libass` + `fontconfig`.
The render needs Poppins ExtraBold and Anton; the app ships them in `public/fonts`.

## 1. Judge the source before anything else

```bash
yt-dlp --dump-single-json --no-warnings --skip-download --no-playlist "<url>" \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print(d.get('upload_date'), d.get('duration'), d.get('title'))"
```

| Age of the upload | Verdict |
|---|---|
| ≤ 48 h | Ideal. Clip it now, the topic is still being pushed. |
| 48 h → 7 days | Acceptable only with an angle nobody has taken yet. |
| > 7 days | **Refuse by default.** Say it plainly. An archive is already clipped everywhere; a new render will not fix that. Only proceed if the user explicitly overrides, and say the expected reach is capped. |

Also refuse a source with no usable speech (music-only, screen recording with no voice).

## 2. Framing: decide once, then never letterbox

Look at three frames (20 %, 50 %, 80 % of the video). Count the faces and where they sit.

| What you see | Mode | Crop from 1920×1080 |
|---|---|---|
| One person, centred | `solo-center` | `crop=608:1080:656:0` → scale 1080×1920 |
| One person, left / right | `solo-left` / `solo-right` | same 608×1080, x = 77 / 1235 |
| Two people side by side (podcast, interview) | `duo-stack` | top: `crop=1215:1080:0:0` → 1080×960; bottom: `crop=1215:1080:705:0` → 1080×960; `vstack` |
| Source already vertical / 4:5 | `vertical` | `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920` |

Rules:

- A single centred crop on a two-shot cuts both people in half. Use `duo-stack`.
- A stacked duo on a solo speaker shows the same face twice. Use a solo crop.
- If you cannot tell, take `solo-center` and re-check one rendered frame before the batch.
- Never add `pad`, blurred background, or a rounded card smaller than the canvas.

In the app, `auto` sends the frames to Gemini and picks the mode; without a Gemini key it
falls back to `solo-center`, and the framing selector is the manual override.

## 3. Safe zones: the exact map

Canvas 1080×1920. Live area: **x 56 → 940**, **y 132 → 1470**.

| Element | Position | Constraint |
|---|---|---|
| Hook | `x=56, y=188`, top-left | max width 880, 2 lines, ≤ 4 words per line |
| Source credit | `x=56, y=1168` | 26 px, 60 % opacity |
| Subtitles | centre `(498, 1336)` | max width 880, 3 words, one line, 58–96 px |
| End CTA | centre `(498, 1252)` | last 3.4 s, one line |
| Progress bar | `x=56, y=1450`, 884×6 | inside the live area, above 1470 |
| Guest/handle line | **do not put it at y≈1600** | it is under the platform caption |

The bottom 450 px belong to TikTok/Reels/Shorts UI. The right 140 px belong to the
like/comment/share rail — which is why subtitles are centred at 498, not 540.

## 4. Moderation: write around the trigger words

OCR moderation reads the pixels, not your intent. Censor at the source:

| Never on screen | Write |
|---|---|
| PORNO, PORNOGRAPHIE | P*RNO, P*RNOGRAPHIE |
| RACISME, RACISTE | R*CISME, R*CISTE |
| ESCLAVE(S), ESCLAVAGE | E*CLAVE(S), E*CLAVAGE |
| SEXE, VIOL, DROGUE, SUICIDE | S*XE, V*OL, DR*GUE, SU*CIDE |

- Prefer a reworded hook when it stays strong: “Ce que les sites pour adultes font à ton
  cerveau” beats a giant “PORNO”.
- Caption and description follow the same rule.
- Hashtags: never `#porno #porn #nsfw #sex #sexe #racisme #raciste #esclave #esclavage
  #viol #drogue #suicide #meurtre #nazi #hitler #genocide #terrorisme #onlyfans #xxx
  #fyp #pourtoi #viral #shorts`. Use `#extrait #interview #france` and topic tags.
- The app's `censorForModeration()` and `sanitizeHashtags()` are the reference
  implementation; use them rather than a hand-written regex.

## 5. Duration: pick the window, not the moment

- TikTok Rewards: **≥ 61 s**, target **62–90 s**, hard max 95 s.
- Cut on **sentence boundaries**: a cold open (no “donc”, “alors”, “voilà”, “du coup”,
  “et”, “parce que”) and a finished thought (`.` `?` `!`).
- If the good moment is 45 s, extend backwards/forwards to a complete sentence past 60 s.
  Do not ship the 45 s version and hope.
- One idea per clip. A clip that says “and also” is two clips.

## 6. Audio: the source voice is the star

The failure this rulebook exists for: the dialogue was inaudible because the music was
mixed at the same level (or because the ffmpeg graph reused an audio label without
`asplit` and dropped the voice entirely).

Chain that works:

```text
voice:  highpass 85 Hz → EQ 160 Hz −2 dB / 3 kHz +2 dB → loudnorm I=-15 TP=-2 LRA=7
        → acompressor threshold .35 ratio 2.5 → asplit=2 [vmain][vsc]
music:  loudnorm I=-24 → volume -8 dB (= −32 LUFS) → fade in 1.2 s / out 1.6 s
duck:   [music][vsc] sidechaincompress threshold .02 ratio 10 attack 6 release 260
mix:    [vmain][duck][sfx…] amix normalize=0
final:  measure LUFS → static gain to −14.2 LUFS → alimiter limit=0.84 level=0
```

- `asplit` before using the voice twice is mandatory. Reusing a label silently drops it.
- `alimiter` auto-levels unless `level=0`; forgetting it breaks the true-peak target.
- Measure, do not guess: `ffmpeg -i mix.wav -af ebur128 -f null -` and read the last `I:`.
- Target: voice/music gap ≥ 12 dB (16–20 dB is the sweet spot), mix −14 ± 0.5 LUFS,
  true peak ≤ −1.5 dBFS.
- SFX: one impact at the hook, one short riser; keep them under the voice.

## 7. Subtitles: 3 words, one line, alive

- Chunk by **max 3 words / 18 characters / 2.2 s**; a gap over 0.65 s starts a new block.
- One line only (`WrapStyle: 2`), font auto-fitted to the 880 px live width, 58–96 px.
- The active word is accented; the block pops 86 → 105 → 100 %.
- Never two lines, never a 6-word block, never karaoke `\k` that shows unread words.
- Keep the speaker's real words. Do not invent a quote to make a better hook.

## 8. QC before publish

Seven gates, six blocking:

| Gate | Passes when |
|---|---|
| Freshness | ≤ 7 days (ideally ≤ 48 h). Warning only, but it must be stated. |
| Full bleed | framing coverage = 100 % of the canvas |
| Safe zones | hook, captions, credit, CTA, progress bar inside 56–940 / 132–1470 |
| Moderation | zero forbidden word in clear, zero banned hashtag |
| Duration | > 60 s when TikTok Rewards is on |
| Subtitles | ≤ 3 words per block, single line, inside the live area |
| Audio | voice/music gap ≥ 12 dB measured on the stems |

`auditClipQuality()` in `src/engine/clipQuality.ts` is the executable version. A clip with
a failing blocking gate is not “done”: re-render it.

## 9. Packaging and publish

Each clip ships with:

- `social.mp4` — 1080×1920, H.264, AAC 192 kbps, faststart
- `cover.jpg` — a frame at 1.2 s, vertical
- `caption.txt` — hook, 2-line summary, source + timestamp link, 3–5 safe hashtags
- `post.md` — everything above plus the QC table
- `quality.json` — the measured gates

Publishing waits for an explicit **yes** on the plan. Never auto-publish.

## Anti-patterns (what got us punished)

| Anti-pattern | Why it fails | Fix |
|---|---|---|
| 1000×562 card centred in black | 70 % of the screen is empty; faces are tiny | full-bleed crop |
| Guest names at y≈1600 | hidden by the platform caption | credit at y=1168 |
| Progress bar at y≈1884 | under the UI | y=1450 |
| Giant “PORNO” / `#porno` | OCR moderation, reach cut, demonetised | censor + reword |
| 45 s clip with Rewards on | 0 € on TikTok | extend past 61 s |
| Two-line captions | unreadable at a glance | 3 words, one line |
| Clipping a 2023 episode | already everywhere | fresh source |
| Music at voice level | dialogue lost | −32 LUFS + sidechain |

## Honest limits

- `yt-dlp` can be refused by YouTube (bot check). Update it, retry, or use a file the
  creator owns. Never bypass a paywall or a private video.
- Without a vision model, framing is a centre crop; check one frame before a large batch.
- The app's music library is the licensed studio set; do not pull random tracks.
- Only clip videos the creator owns or has the rights to repurpose.

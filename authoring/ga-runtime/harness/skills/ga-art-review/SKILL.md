---
name: ga-art-review
description: Independently judge a Game-Anything build against the reference board and the owner's brief. Use a fresh session for a playable slice or final review and write qa/art-review.json for the reviewed round. Not for creating art or judging implementation requirements.
---

# Independent art review

For v2, compare the playable build to the approved still and style pack. Inspect both
locale openings at 1280×800 and 390×844, a mid-play decision and a result. Watch the motion
and check that guidance, the world and HUD work together. Record visible problems with
the locale and moment that shows them. Record the visual reviewer's actual decision on this
build. Write the distinct `qa/` screenshot paths under `visualEvidence.desktopZh`,
`desktopEn`, `phoneZh`, `phoneEn`, `midPlay` and `result`. Include the usual reviewer,
builder and session identity, a `pass` or `fail` verdict, and `visualReviewerDecided: true`
after the visual reviewer has made the decision.

You did not draw this. You decide whether the polish loop may stop. The full rubric (level
descriptors, flagship-defect definition, comparison procedure, output fields) is
`references/rubric.md`. Read it first; this page is the summary.

## Read and look

- Start with `design/references.md`, the saved board images and `brief.md` (the person's words).
- Use the latest shot folder `qa/art/rNN/` and the playable build it represents. Check the
  round and build identity of the captures. The board page embeds builder logs, so open
  the images directly for the initial comparison. Read the target and art bible after the
  reference comparison, and read the builder's logs after recording your own scores.
- Watch the matching desktop and phone highlights from `qa/video/rNN/recording.json` or
  `qa/video/recording.json`. Watch any loss highlight too. Use the contact sheet to find
  moments and `board.html` to compare their staging with the owner's reference frames.
- Use the launcher preview, or run `npx ga serve <dir>`, and capture the worst crowded decision, the narrowest supported
  layout in both languages, and both endings at impact and settle. Verify the actor, target
  and result remain visible through the action. Check apparent overlap with scene elements
  as well as text-on-text overlap. Capture a reciprocal NPC exchange and the frames before
  and after a player action. Check that the characters, portrait anchors and depth remain
  legible in motion.

Use [visual comparison](references/visual-judge.md) for the `ga judge` plan, human ballots and model review.

## Judge

First ask the owner's question: **is this a game or an interactive reader?** Check the six
points of `ga-art-direction` §0 (a place on screen, someone lives there, the player touches the
scene, staged big moments, UI as art, a bold identity) against the owner's reference frames if
the workspace has them (`design/refs/owner-*` or the path the brief gives). Any point missing is
a flagship-level defect; a text column, cards or a button list as the main screen fails outright.
Also say whether this game looks like any other game in the same `games/` folder.

Then follow rubric §5:
1. Pair every shot with its closest reference by kind of moment, and do the blind A/B (random
   left/right per pair) at thumbnail size and at 100% crops.
2. Check each shot in the views: thumbnail, 100%, crops (focal, character, material, UI
   boundary, corner), greyscale, squint, colour-only, flip, and the crop test for identity
   (10 random 10% crops: is each recognisably this game?).
3. Make the silhouette sheet of every character kind. Watch the opening, ceremony and ending
   at playback speed, then scrub 3–5 s around idle and the largest event. Rate motion, feel,
   ceremonies and 上头 using rubric §5.5. Check input feel in live play. Use audio probes and
   the recording spectrogram for loudness, silence, clipping and ceremony timing. The owner
   judges sound by listening. Leave hearing-dependent requirements pending if evidence is absent.
4. Run or read the automated checks (A1–A17, rubric §6) as evidence. Reproduce
   staging flags on the cited action, viewport and locale. Capture the frame that
   shows the visible obstruction or contact failure, and use the clip for timing.
5. After judging the board pairs and play, inspect the frozen target. Record where the
   build departs from its actor, target, camera, lighting or ceremony plan. Target fidelity
   helps diagnose the repair. The board still sets the finish level.

Rate the ten equally weighted dimensions (silhouette, material, lighting, animation, effects,
composition, palette, ui, identity, life) with the rubric's level descriptors: the score is the highest level whose every
criterion holds in every shot, and you name the first unmet criterion and its shot. List every
flagship-level defect (rubric §3), naming the shot or your own capture. Then answer the
person's literal words (for example "画面精美、很漂亮"): would a typical player of the
reference games call this refined and beautiful at first glance?

Verdict `pass` only if no flagship-level defect remains, no dimension is below 3, the mean
is ≥ 3.5, and the answer to the person's words is yes. If evidence required to establish
one of those conditions is missing, return `fail` for the current evidence and name the
missing capture. A new round or changed build needs fresh review for acceptance.

Make each failure reproducible for the next builder. Give the weakest shot or clip time,
seed and action or state, viewport and locale when known, matched board frame, first unmet
criterion and the visible change that would close it.

## Write `qa/art-review.json`

```json
{
  "reviewer": "your model / session id",
  "builder": "the builder's id",
  "round": 7,
  "verdict": "pass",
  "ratings": { "silhouette": 4, "material": 3, "lighting": 4, "animation": 3, "effects": 3, "composition": 4, "palette": 4, "ui": 3, "identity": 4, "life": 4 },
  "firstFailedCriterion": { "material": "4: no visible tiling (qa/art/r07/s1002-t030-desktop.jpg)" },
  "defects": [ { "severity": "flagship", "dimension": "ui", "shot": "qa/art/r07/s1001-t030-desktop.jpg", "reference": "design/refs/…", "what": "..." } ],
  "motionReview": {
    "status": "assessed",
    "ratings": { "motion": 4, "feel": 3, "ceremonies": 3, "pull": 3 },
    "evidence": [ { "clip": "qa/video/r07/win-phone.webm", "atSeconds": 24.5, "note": "..." } ]
  },
  "summary": "two sentences"
}
```

The full output format, including blind-pair results and check values, is in rubric §8.

## Review for a game with a selected style pack

Read the confirmed look in `ga.json.style.pack` and the pack's playable sample and
references. Put the game's opening, busiest decision and result next to the closest
sample state and cited screenshot. Judge whether the game keeps the same visual
language at phone and desktop sizes in both languages. Watch that the camera,
silhouettes, ground contact, UI and motion stay clear. Record both the shared
style and the game's own scene identity in the review.

Pack samples have a separate review record, described in
[Style packs](../../kits/style-packs/README.md). A fresh independent review must reach 4/5
and the visual reviewer signs off against the current captures and sample digest.
Give the builder written notes for any repair, including the weakest frame and the
visible change to check during the next playthrough.

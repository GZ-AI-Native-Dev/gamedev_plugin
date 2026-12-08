# Rhythm arcade

## One input can teach several meters

1. In a workshop chorus, let one key keep a faltering machine in time. Use different audible rhythms for different stations.
2. Hear a pulse and respond in seconds. Track several phrases over minutes. Finish a station's levels and move to a new pulse over a session.
3. Make identifying the correct pulse matter. Add odd meters, polyrhythms and distractions that require different predictions.
4. Teach the seventh beat from an even pulse. Change one rhythmic concept at a time afterward.
5. Introduce rhythms with authored levels and use a finale to disrupt a familiar cue. Give alternate charts a separate practice path.
6. Budget allowable errors, attention and time to retry. Test charts individually instead of adjusting difficulty through price or access.
7. When the screen changes, keep the music a reliable timing reference. Give an early or late performance a readable local cue.
8. Tie each pulse to its station and use animation to redirect attention. Preserve a stable visible pulse with identical timing for muted practice.
9. Prototype a small chart, then add beat snapping and editor event marks. Apply reduced flashing across story charts and use player feedback to find remaining discomfort.
10. Test whether the player can predict the next beat with effects reduced and whether muted practice keeps the same rhythm.

Reference: Rhythm Doctor’s rhythmic variation with one key.

## The next target follows from the last movement

1. Use two colours and incoming directions in a motion performance. Let swinging, crouching and dodging fit the beat and the body path.
2. Read a direction and hit in seconds. Across a song, swing, dodge and reposition. Change difficulty, try campaign challenges or take turns improving a score.
3. Plan swing recovery as well as direction. Obstacles occupy space, so each discrete contact must be reachable from the end of the last one.
4. Show hand by colour and action by arrows. Teach those cues in a simple phrase before adding obstacles.
5. Increase difficulty with reversals and combinations. Use goals and leaderboards for mastery, and extend to multiplayer or new music after proving the chart.
6. Budget recovery time and travel distance. Put notes and stage events on separate editor tracks.
7. Split targets on contact and align visual, vibration and sound cues with the player's movement.
8. Use lane depth to show what is coming and give directions, colours and the player's tools priority.
9. Prove the arrangement with a remote three-person team if that is the available crew. Give authors a layered charting tool.
10. Run the densest phrase at the intended reach and verify the next note remains reachable after a full swing.

Reference: Beat Saber’s flow between consecutive directions.

## A missed note still belongs to the player

1. Build a slide instrument around pointer position and one input to play. Let a wrong note sound and give the player free play immediately.
2. Move to choose pitch and press to sound it in seconds. Follow the pitch and rhythm of a chart over minutes. Replay songs or improvise to earn collection progress.
3. Choose whether to hold the current pitch steady or move early for the next note. Preserve voluntary note starts and stops.
4. Open with a view where pointer motion changes pitch audibly before showing a chart.
5. Offer songs, free play and alternate performance targets. Let a player recover within the phrase.
6. Use score for a collection with small discoveries and goals beyond the song list.
7. Score closeness to the intended phrase and play the actual chosen pitch. Let the puppet move to the beat and respond to a miss.
8. Use exaggerated puppet faces, costumes and a changing backdrop while keeping both the chart and performance in view.
9. Prove the slide with a flat character and no backdrop before adding finished art or controller hardware.
10. Move deliberately off pitch and check that the error can be heard and corrected as play continues.

Reference: Trombone Champ’s live pitch feedback.

## Our rules

Use these checks in greybox and slice playtests.

1. **first-song-teaches** Start with a followable beat and one complete short phrase. Check that newcomers can hit beats by ear or eye in the first minute. Then add a syncopation, rest or held note.
2. **song-clock** Run charts, sound and input judgment from one audio clock. Replay identical timestamps at different refresh rates and check that scores match.
3. **graded-hits** Show early, late, hit and miss on the action target. Give players a chance to correct on the next beat.
4. **latency-check** Use a short passage to calibrate keys and touch. Check that sound, picture and judgment stay aligned after pausing.
5. **play-the-instrument** Make inputs change sound, pose or the ensemble. Press early, press late and use too little force, and check for the corresponding results.
6. **silence-matters** Replay the same number of actions shifted by half a beat. Check that rests, subdivisions and durations affect how the phrase comes out.
7. **recover-in-phrase** Demonstrate recovery after a missed beat. Restart from the phrase or song without returning to a menu.
8. **chart-difficulty** Raise difficulty through readable timing gaps, rhythm complexity or recovery time. Check each phrase for physically impossible transitions.
9. **essential-cue** Verify usable cues with heavy effects off and in muted practice. Use shape, position or sound to make symbols explicit. Check both languages on touchscreens.
10. **listen-before-effects** Stage a payoff for a hit streak or song ending. At peak density, give the beat and contact feedback priority over stage effects.
11. **one-phrase-first** Test two timing or motion feedback variants with the same chart. Record where players lose and regain the beat before writing songs in bulk.
12. **set-verifier** Train beat prediction and recovery headlessly. Hold out songs and chart patterns, verify whole-section timing and recoverable rhythm, and expose only current audio and visual cues.

### How to judge the playable slice

Have a newcomer follow a phrase, miss a beat and find the next one. Perform the same sequence on touch, with reduced motion and in muted practice, and check the feedback. Hold out a new phrase with the same structure and compare a steady-rate baseline with a policy that reads syncopation.

## How domain rules determine the performance

Define the real performance activity and its meter. Write charts with beats, subdivisions, accents and rests. Hitting, holding and releasing against the audio clock determine whether the phrase works. Shift the same number of presses by half a beat in a familiar phrase and check that the players lose unison. Change the meter and check that the correct actions change. If the activity includes pitch, tone production or force, model and source each separately.

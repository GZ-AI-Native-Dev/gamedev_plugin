# UX flow and feel

## Screens and states
Draw transitions through opening, active play, pause, success, fail and retry. Name each player's
state data and what the game restores or clears on exit.

## First minute script
Walk the real device inputs from the first frame to a purposeful action and its consequence.
Name timing, camera target, first affordance and recovery if the player hesitates.

## HUD spec
Name the instrument, world anchor or HUD strip for every essential signal and why its position,
shape and timing help the player make the next decision.

## Action catalogue
Give action ID, visible object, hit area, input mapping, unavailable state and local response
for every slice verb.

## Feel spec
State timing targets and staging for ordinary actions, denied input and one major swing.
Describe the reduced-motion response and how the interaction is timed in a replay.

## Accessibility
List supported inputs, safe sizes, focus behaviour, mute/reduced-motion settings and replacement
cues for colour or sound, with the device used for the check.

## DOM contract
Map world, HUD and clickable targets onto the GA selectors and API calls. Confirm that the
visible receiver and the scripted receiver share the action path.

**Thin example:** “Home → game → game over.” It leaves opening input, collision feedback, layout
and the user's ability to recover unspecified.

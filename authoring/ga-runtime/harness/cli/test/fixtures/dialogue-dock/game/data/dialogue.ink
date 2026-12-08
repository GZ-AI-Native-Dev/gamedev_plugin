// Jun wants the first catch before the other boats notice this inlet.
// Mei keeps watching the float and refuses to promise anything.
VAR slack = false
-> DONE

=== dock ===
dialogue.line.jun_rush # speaker:jun # to:mei # expression:grin
{ not slack:
    dialogue.line.mei_pull # speaker:mei # to:jun # expression:watchful
}
{ slack:
    dialogue.line.mei_slack # speaker:mei # to:jun # expression:watchful
}
* [dialogue.choice.cast_now # action:cast-now] -> DONE
* {not slack} [dialogue.choice.shelter # action:take-shelter] -> DONE

=== sheltered ===
dialogue.line.jun_shelter # speaker:jun # to:mei # expression:sheepish
* [dialogue.choice.set_net # action:set-net] -> DONE

=== snagged ===
dialogue.line.jun_snagged # speaker:jun # to:mei # expression:sheepish
-> DONE

=== catch ===
dialogue.line.mei_catch # speaker:mei # to:jun # expression:smile
-> DONE

VAR ticks = 5
VAR mixed = false
VAR tried_oven = false
VAR stayed_quiet = false
VAR hold_hatch = false
VAR ticket_owner = "nell"
VAR loaf_owner = ""
VAR outcome = 0
-> DONE

=== start ===
scene.bench
dialogue.line.ben_oven # speaker:ben # to:nell # expression:eager
dialogue.line.nell_flour # speaker:nell # to:ben # expression:steady
* [dialogue.choice.mix # action:mix] -> first_mix
* [dialogue.choice.try_oven # action:try-oven] -> empty_oven
* [dialogue.choice.wait # action:wait # silence:true] -> silence

=== first_mix ===
~ mixed = true
~ ticks = ticks - 1
dialogue.line.nell_dough # speaker:nell # to:ben # expression:pleased
-> bench

=== empty_oven ===
~ tried_oven = true
~ ticket_owner = "ben"
~ ticks = ticks - 2
dialogue.line.ben_bowl # speaker:ben # to:nell # expression:sheepish
-> bench

=== silence ===
~ stayed_quiet = true
~ ticket_owner = "mia"
~ ticks = ticks - 1
-> bench

=== bench ===
{ ticks <= 0:
    -> missed
}
+ {not mixed} [dialogue.choice.mix # action:mix] -> first_mix
+ {mixed} [dialogue.choice.bake # action:bake] -> bake
+ [dialogue.choice.wait # action:wait # silence:true] -> bench_wait

=== bench_wait ===
~ ticks = ticks - 1
-> bench

=== bake ===
~ ticks = ticks - 1
~ loaf_owner = "nell"
scene.hatch
{ tried_oven:
    dialogue.line.ben_remembers # speaker:ben # to:nell # expression:sheepish
}
{ stayed_quiet:
    dialogue.line.mia_remembers # speaker:mia # to:nell # expression:steady
}
{ ticket_owner == "nell":
    dialogue.line.nell_ticket # speaker:nell # to:mia # expression:pleased
}
-> hatch

=== hatch ===
{ ticks <= 0:
    -> missed
}
+ {ticket_owner == "nell"} [dialogue.choice.check_nell # action:check-nell] -> served
+ {ticket_owner == "ben"} [dialogue.choice.check_ben # action:check-ben] -> served
+ {ticket_owner == "mia"} [dialogue.choice.check_mia # action:check-mia] -> served
+ [dialogue.choice.wait # action:wait # silence:true] -> hatch_wait

=== hatch_wait ===
{ hold_hatch:
    ~ hold_hatch = false
    dialogue.line.mia_grace # speaker:mia # to:nell # expression:steady
    -> hatch
}
~ ticks = ticks - 1
-> hatch

=== served ===
~ ticks = ticks - 1
~ loaf_owner = "mia"
~ outcome = 1
dialogue.line.mia_success # speaker:mia # to:nell # expression:pleased
-> END

=== missed ===
~ outcome = -1
dialogue.line.mia_missed # speaker:mia # to:nell # expression:steady
-> END

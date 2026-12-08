# Recover a playtest and review

Use this when the same game already had a working review and a new terminal or host session
opens in the wrong folder. The example continues `first-game` from the
[installation recipe](first-local-install.md). For your own game, use its existing package path
and the stage you last shared.

## Keep the last working reference

From the workspace that contains both `node_modules` and the game, open the greybox.

```sh
workspace=$(pwd -P)
./node_modules/.bin/ga checkpoint first-game greybox
```

Keep the workspace path, package path (`first-game` here), stage (`greybox`), printed URL,
and full `Revision` together. The review page provides both locale links for this package.
While that terminal is running you can use the printed URL on the same machine. To practise
reopening it, press Ctrl+C in that terminal before continuing.

## Reproduce the wrong working directory

```sh
cd "$workspace/first-game"
pwd -P
test -f ga.json
./node_modules/.bin/ga where
```

In the sample game folder the last command is missing because the installed launcher lives
one folder up. A host can open the workspace while its terminal is inside the game, so check
the terminal separately. If you're using a new terminal, set `workspace` to the path you
saved from the working review before running the next commands.

```sh
"$workspace/node_modules/.bin/ga" where
"$workspace/node_modules/.bin/ga" checkpoint first-game greybox
```

The first command now prints the installation root. The second still fails because
`first-game` is evaluated from the shell's current folder, which is already `first-game`.
The sample failure is `ENOENT: no such file or directory, realpath 'first-game'`.
A working CLI check locates the harness. The game path must also resolve to the folder
containing the original `ga.json`.

## Reopen the same checkpoint

```sh
cd "$workspace"
test -f first-game/ga.json && ./node_modules/.bin/ga where
./node_modules/.bin/ga checkpoint first-game greybox
```

Alternatively, from any folder run
`"$workspace/node_modules/.bin/ga" checkpoint "$workspace/first-game" greybox`.
Share the newly printed URL, then compare the full revision to the one previously shared.
The loopback ports can change each time. An equal revision identifies the same review evidence.
A different revision means the current evidence is different. Open it as a new review and
get feedback on it before recording a decision for that revision.
To repeat a particular playthrough, use the same locale, seed and actions when available.
Reopening a checkpoint starts a fresh preview server for the reviewed build.

Use `style` to reopen the style review. Repeat the same custom
`--target-set` or `--still` option if the original review used one. These paths are relative
to the game package. [Checkpoint commands](../../../README.md#checkpoint-commands)

Existing owner feedback is saved in `production/checkpoints.json` inside the game package.
Consult it along with `requirements.json` before continuing work. Record a verdict when
you have the owner's exact words and the
revision they reviewed. To continue a separate independent review, retrieve its existing
ticket and prompt rather than starting a replacement. Use the working folder printed with
the ticket and keep the result pending until the reviewer completes it.
[Independent review](../../../../integrations/HOSTS.md#same-host-independent-review)

If the launcher is actually missing from the workspace, rerun the installer against that
workspace with the same source version or local archive and host flag. Recheck `where`
and the skill link before opening the existing game. Initialisation is for a new package.

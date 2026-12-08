# First local installation

Use a terminal in a Game-Anything source checkout with `Node.js` 20.10 or newer and `npm`.
Keep the source checkout available for installation and open a separate workspace in your
coding host. The installation fetches package dependencies through `npm` when they are missing
from its cache. The terminal exercise below runs without a browser or a second host.

## Install in an empty workspace

```sh
node --version
npm --version
printf 'shell=%s\n' "$0"
workspace=$(mktemp -d)
bash scripts/install.sh "$workspace"
cd "$workspace"
pwd -P
./node_modules/.bin/ga where
```

Use the workspace path printed by `pwd -P` when opening the folder in your host.
The installer sets up every supported host at once, including skill copies under `.agents/skills/`.
[Host setup](../../../../integrations/HOSTS.md#install-into-a-workspace)

For a local release archive, run the installer from the checkout with
`bash scripts/install.sh "$workspace" --archive "$archive"`, where `archive` is the
absolute path to the release `.tgz`. With an archive alone, enter the workspace and run
`npm install --prefix . --ignore-scripts --no-audit --no-fund "$archive"`, then
`bash node_modules/game-anything/scripts/install.sh .`. `--prefix .` selects this
workspace even if an enclosing folder already has a package. [Workspace installation](../../../../scripts/install.sh)

## Confirm which copy the terminal and host use

`pwd -P` shows where the shell resolves relative paths. The host workspace is the folder
you opened in the coding host. Check both after opening a new terminal. `ga where` gives
the root of the package behind that invocation. The game package you will create is a
separate folder with its own `ga.json`.

```sh
command -v ga || true
ga_root=$(./node_modules/.bin/ga where)
node --input-type=commonjs - "$ga_root" <<'NODE'
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
const manifest = require(path.join(root, 'package.json'));
assert.equal(root, fs.realpathSync('node_modules/game-anything'));
assert.equal(fs.realpathSync('./node_modules/.bin/ga'), path.join(root, manifest.bin.ga));
for (const name of ['ga-start', 'game-anything']) {
  assert.match(fs.readFileSync(`.agents/skills/${name}/SKILL.md`, 'utf8'), new RegExp(`^---\\nname: ${name}\\n`));
}
fs.accessSync(path.join(root, 'harness/kits/genre-templates/room-management/theme.json'), fs.constants.R_OK);
console.log(`${manifest.name} ${manifest.version}: local CLI, room-management template and skill entries share one package`);
NODE
```

`command -v ga` can return nothing on a working local install. A printed path identifies a
shell command you may have obtained elsewhere. Keep using `./node_modules/.bin/ga` for
this workspace. If the installer says `kept existing skill`, that folder belongs to the
workspace and was not replaced. Your host can open the installed
`node_modules/game-anything/harness/skills/ga-start/SKILL.md` directly.

## Start the sample and exercise its rules

```sh
./node_modules/.bin/ga init first-game --id first-game --title 'First Game' --template room-management
test -f first-game/ga.json && test -f first-game/game/index.html
node first-game/build-rules.mjs --check

./node_modules/.bin/ga env first-game <<'JSONL'
{"id":1,"op":"reset","params":{"seed":100001,"split":"train","difficulty":0}}
{"id":2,"op":"legal"}
{"id":3,"op":"step","params":{"action":"station-1"}}
{"id":4,"op":"step","params":{"action":"station-0"}}
{"id":5,"op":"step","params":{"action":"station-1"}}
{"id":6,"op":"close"}
JSONL
```

In this shift the first ticket calls for station 0 followed by station 1. In the JSON Lines
responses, reset starts at `time: 15`, `part: 0` and `good: 0`. Action 3 uses two units of time
and leaves the ticket at its first step. Action 4 moves the ticket to `part: 1` and action 5
completes it (`good: 1`, `guest: 1`). A reply with `error` means the request failed. The
sample checks a rule transition. Use the checkpoint for browser play and owner feedback.
[Environment protocol](../../../kits/schemas/game-api.md#local-protocol-and-clients)

From the workspace, run `./node_modules/.bin/ga checkpoint first-game greybox` to open
the sample's review page. Keep that terminal running while opening the printed URL and
choosing a locale. Keep the revision with the URL. [Reopen this checkpoint](recover-review.md)

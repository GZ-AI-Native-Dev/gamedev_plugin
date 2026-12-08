# Environmental storytelling

Let the environment show a rule at work, reveal its consequences and remember what the player did.

## Four kinds of environmental storytelling (Jenkins)

The spatial narrative essay describes four ways space carries story (Jenkins 2004):

| Kind | Meaning | Use in the world |
|---|---|---|
| **Evoked** | the space borrows a story the player already knows (a backstage dressing room, a crowded ticket hall) | instant role and stakes without exposition; pick a setting whose familiar story *is* the rule's story |
| **Enacted** | the player performs events as they move through the space | the core loop; beats as places or days |
| **Embedded** | clues placed in the space for the player to reconstruct the past | show a past outcome through a boarded-up ticket window or worn steps leading to a closed platform |
| **Emergent** | spaces rich enough that players make their own stories | consequences of the player's own choices left in the world |

## Techniques (Carson; Smith & Worch)

- **Cause-and-effect vignettes**: arrange the aftermath so the player infers what happened
  (Carson 2000). For a rule: show its violation having happened to someone else before the
  player is tested on it.
- **Following in footsteps**: a trail that leads the eye and implies a previous actor.
- **Familiar anchors in strange places, contrast and focal points** to direct attention
  (Carson).
- **Props, scripted events, texture, lighting and composition**, and environments that react
  to the player's actions with dynamic systems (Smith & Worch, GDC 2010).

## The state-driven world (how to build it in code)

Every environmental change must be **drawn from the game state**, so the story never disagrees
with the rules and the seeded replays show the same world:

| State variable | World signal (drawn every frame) | Knowledge it shows |
|---|---|---|
| vault coins | stack height, the vault door's gap of light | K1 liquidity |
| defaulted loans | red cards pinned on the ledger wall, a "for sale" sign on a borrower's shop | K2 risk |
| deposit rate vs loan rate | the night ledger's two coin streams, one thicker | K3 spread |
| confidence | crowd outside: count, posture, noise; newspaper headline size | K4 panic |

Design rules:
- **Before/after pairs** for each consequence: a screenshot before and after the event must
  differ visibly in the world, not only in a number (the art shot set should include them).
- **Persistence**: marks of past choices stay for the rest of the episode (scars, empty shops,
  a thank-you note on the wall) so the ending can point at them.
- **One embedded vignette per skill rule**, placed before the beat that tests it.
- **No contradiction**: an environmental cue never implies a rule the game does not implement
  (a "safe" sign that does nothing is misinformation).
- **Readable at play size**: vignettes must survive the silhouette and value tests of the art
  bible; if it needs a caption, it is not environmental yet.

## Text in the world

Signs, headlines, notes and ledgers are diegetic text: short, in the world's voice, rendered as
DOM or canvas labels also available in the DOM (`ga-build`), never baked into images, and within
the bark budget (≤ 16 Chinese characters, ≤ 40 Latin characters per line). A headline that
grows with the crowd teaches more than a paragraph about confidence.

## Sources

- the spatial narrative essay, "Game Design as Narrative Architecture", in Wardrip-Fruin & Harrigan (eds.),
  *First Person: New Media as Story, Performance, and Game*, the academic publisher 2004 (text read at
  web.mit.edu/~21fms/People/henry3/games&narrative.html; the four kinds). The page itself does
  not print the book details; they are from memory.
- the environmental storytelling essay, "Environmental Storytelling: Creating Immersive 3D Worlds Using Lessons Learned
  from the Theme Park Industry", 2000-03-01.
- Harvey Smith & Matthias Worch, "What Happened Here? Environmental Storytelling", GDC 2010
  (gdcvault.com/play/1012647, session summary read; slides not read).

# Sources

Status: **opened** = page fetched and the cited point read on 2026-11-30; **book** = well-known
book cited by author, title and chapter, not re-read for this skill; **unverified** = the point
is used but could not be confirmed from a primary source. House rules (this harness's own
defaults) are marked where used and are not listed here.

## Standards and platform guidelines

| Source | Supports | Status |
|--------|----------|--------|
| web standards documentation, *web accessibility guidelines 2.2*, https://www.w3.org/TR/WCAG22/ | SC numbers, levels and normative wording: 1.3.4, 1.4.1, 1.4.3, 1.4.4, 1.4.10 (320 / 256 CSS px), 1.4.11, 1.4.12, 2.1.1, 2.2.1 (20 h / 20 s), 2.2.2 (5 s), 2.3.3, 2.4.7, 2.4.11, 2.4.13, 2.5.2, 2.5.3, 2.5.5 (44×44), 2.5.7, 2.5.8, 3.2.3, 3.2.4, 3.2.6, 3.3.4, 3.3.6, 4.1.3 | opened |
| web standards documentation, *Understanding SC 2.5.8 Target Size (Minimum)*, https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html | 24×24 CSS px, spacing exception, relation to 2.5.5 | opened |
| web standards documentation, *Understanding SC 2.3.1 Three Flashes or Below Threshold*, https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html | ≤ 3 flashes/s; general flash (10 %, darker < 0.80); red flash; 0.006 sr; 341×256 px at 1024×768 | opened |
| web standards documentation, *Understanding SC 2.3.3 Animation from Interactions*, https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html | motion animation definition (colour/opacity excluded), vestibular reactions, parallax | opened |
| web standards documentation, *Understanding SC 1.4.10 Reflow*, https://www.w3.org/WAI/WCAG22/Understanding/reflow.html | 320 px = 1280 px at 400 %; games named as 2-D content | opened |
| web standards documentation, *Understanding SC 1.4.11 Non-text Contrast*, https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html | 3:1 for UI components and graphics; text-overlaid graphics exception | opened |
| web standards documentation, *Understanding SC 2.5.2 Pointer Cancellation*, https://www.w3.org/WAI/WCAG22/Understanding/pointer-cancellation.html | no down-event / abort / up reversal | opened |
| *game accessibility guidance*, full list, https://gameaccessibilityguidelines.com/full-list/ | Basic and Intermediate guideline titles quoted in accessibility.md and elsewhere | opened |
| Game-platform accessibility guidance 101, *Text display*, https://learn.microsoft.com/en-us/gaming/accessibility/xbox-accessibility-guidelines/101 | PC 18 px / console 26 px at 1080p (body height), 200 % scaling, line width 80 (40 CJK), line spacing 1.5, sentence case | opened |
| Default mobile control sizing and text scaling | 44×44 pt default control size (iOS), 12 pt / 24 pt padding, 200 % text, iOS body 17 pt / min 11 pt | opened |
| Touch target and spacing guidance | "at least 48x48dp, separated by 8dp of space or more" | opened |
| browser API documentation, *prefers-reduced-motion*, https://developer.mozilla.org/en-US/docs/Web/CSS/@media/prefers-reduced-motion | values, vestibular triggers (scaling, panning large objects) | opened |
| browser automation, `page.emulateMedia`, https://playwright.dev/docs/api/class-page#page-emulate-media | `reducedMotion: 'reduce'` emulation | opened |
| Browser profiling protocol types in `node_modules/playwright-core/types/protocol.d.ts` | `Emulation.setEmulatedVisionDeficiency` types; `Page.startScreencast` (`everyNthFrame`) and frame `timestamp` metadata | read locally |
| browser API documentation, *env()*, https://developer.mozilla.org/en-US/docs/Web/CSS/env | `safe-area-inset-*` | opened (`viewport-fit=cover` from general knowledge, **unverified** there) |

## Usability and HCI

| Source | Supports | Status |
|--------|----------|--------|
| Interface response times (1993), https://www.nngroup.com/articles/response-times-3-important-limits/ (after Miller 1968; Card, Robertson & Mackinlay 1991) | 0.1 s / 1 s / 10 s | opened |
| Ten usability heuristics (1994, reviewed 2024), https://www.nngroup.com/articles/ten-usability-heuristics/ | heuristic names used in the checklist | opened |
| Usability severity ratings (1994), https://www.nngroup.com/articles/how-to-rate-the-severity-of-usability-problems/ | 0–4 scale; frequency, impact, persistence | opened |
| Small-sample usability test model (2000), https://www.nngroup.com/articles/why-you-only-need-to-test-with-5-users/ | ~85 % with 5 users at L = 31 %; 3 × 5 better than 1 × 15 | opened |
| Think-aloud test protocol (2012), https://www.nngroup.com/articles/thinking-aloud-the-1-usability-tool/ | protocol, prompting bias | opened |
| Progressive disclosure of controls (2006), https://www.nngroup.com/articles/progressive-disclosure/ | initial vs secondary features; ≤ 2 levels | opened |
| R. W. Soukoreff & I. S. MacKenzie, "Towards a standard for pointing device evaluation…", *IJHCS* 61 (2004) 751–789, https://www.yorku.ca/mack/ijhcs2004.html | mouse throughput 3.7–4.9 bits/s across 9241-9 pointing-device studies | opened |
| Pointing-time research, *Human-Computer Interaction* 7 (1992) 91–139 | Shannon formulation `log2(D/W + 1)` | citation confirmed by search; formula from the well-known paper, not re-read — treat the exact form as standard, **unverified** here |
| Choice response-time research, *QJEP* 4 (1952) 11–26; R. Hyman, "Stimulus information as a determinant of reaction time", *JEP* 45 (1953) 188–196 | `RT = a + b·log2(n+1)` | citations and the `n+1` form confirmed via secondary sources (Wikipedia, Springer) — originals **unverified** |
| N. Cowan, "The magical number 4 in short-term memory", *Behavioral and Brain Sciences* 24 (2001) 87–114 | ~4-chunk capacity | search-confirmed abstract (index and publisher) |
| M. Brysbaert, "How many words do we read per minute?", *the language research journal* (2019) | 238 wpm non-fiction silent reading (English) | abstract confirmed via search; Chinese rate **unverified** (none found) |
| D. Norman, *The Design of Everyday Things*, revised and expanded edition, Basic Books, 2013, ch. 1 "The Psychopathology of Everyday Things" (affordances, signifiers, mapping, feedback, conceptual models) and ch. 2 "The Psychology of Everyday Actions" (gulfs of execution and evaluation) | onboarding vocabulary | book |
| W. J. Doherty & A. J. Thadani, *The Economic Value of Rapid Response Time*, IBM, 1982 | the "400 ms Doherty threshold" | **unverified**; not used as a threshold in this skill |

## Games: UI, feel, level design

| Source | Supports | Status |
|--------|----------|--------|
| E. Fagerholt & M. Lorentzon, *Beyond the HUD: User Interfaces for Increased Player Immersion in FPS Games*, MSc thesis, Chalmers / EA DICE, 2009, https://publications.lib.chalmers.se/records/fulltext/111921.pdf | diegetic / non-diegetic / spatial / meta | confirmed via search summaries and a 2018 *Entertainment Computing* paper citing it (https://www.yorku.ca/mack/ec2018.html, opened); thesis PDF not opened |
| M. Jonasson & P. Purho, *the live game-feel demonstration*, the developer conference 2012, https://gdcvault.com/play/1016487/Juice-It-or-Lose | juice demonstrated live on a plain game | opened (session page) |
| F. Kelly, *Don't the live game-feel demonstration*, the developer conference 2014, https://gdcvault.com/play/1020861/Don-t-Juice-It-or | juice that does not fit the world reduces immersion | opened (session page) |
| Action feedback demonstration | 30 tweaks on a dull shooter; kick opposite to gunfire | opened |
| S. Eiserloh, *the game camera session: Juicing Your Cameras With Math*, GDC 2016, https://gdcvault.com/play/1023146/Math-for-Game-Programmers-Juicing | camera shake / smoothing topic | session listing via search; talk content (e.g. "trauma" model) **unverified** |
| M. Sakurai, Famitsu column vol. 490 on hitstop (2015), English translation: https://sourcegaming.info/2015/11/11/thoughts-on-hitstop-sakurais-famitsu-column-vol-490-1/ | hitstop definition; duration cap | opened |
| SSBWiki, *Hitlag*, https://www.ssbwiki.com/Hitlag | Smash 4 and Ultimate hitlag formulas; 30-frame cap | opened (fan wiki; values are community-measured) |
| Environmental guidance in level design | light, colour, leading lines (only when there is a choice), landmarks, breadcrumbs, motion, show-try-prove | opened |
| Value contrast in level design | "people tend to be drawn to the brightest point on the screen" | opened |
| Miyamoto & Tezuka on World 1-1 (Eurogamer video, 2015), as reported by Wikipedia *World 1-1*, https://en.wikipedia.org/wiki/World_1-1 and A.V. Club | "gradually and naturally understand"; Goomba as the first enemy | search summaries of secondary reports; original video **unverified** |
| M. Claypool & K. Claypool, "Latency and player actions in online games", *Communications of the ACM* 49(11), 2006 | precision × deadline framework | abstract/summary via search; no millisecond thresholds taken from it |
| C. Hodent, *The Gamer's Brain*, CRC Press, 2017 | game UX usability and "engage-ability" pillars (background reading) | book; pillar list **unverified**, not quoted |
| S. Swink, *Game Feel: A Game Designer's Guide to Virtual Sensation*, Morgan Kaufmann, 2008 | background on game feel | book; its human-processor timings **unverified**, not used |
| F. Thomas & O. Johnston, *the animation handbook*, 1981, ch. 3 "The Principles of Animation" | anticipation, follow-through, slow in / slow out | book |
| R. Penner, motion and easing chapter, 2002, ch. 7 "Motion, Tweening, and Easing" | easing equations | book |
| Colour Blind Awareness, https://www.colourblindawareness.org/colour-blindness/ | 1 in 12 men (8 %), 1 in 200 women; red–green most common | opened |


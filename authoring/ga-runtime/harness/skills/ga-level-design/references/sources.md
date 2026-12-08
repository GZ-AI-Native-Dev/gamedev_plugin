# Sources

Status: **opened** = the text or primary page was read when this skill was written (2026-11-30).
**bibliographic + secondary** = the citation was confirmed and its content checked through
secondary summaries, but the primary text could not be opened. **book** = a well-known book
cited by author, title and chapter.

## Flow and difficulty

- Csikszentmihalyi, M. *Flow: The Psychology of Optimal Experience*. Harper & Row, 1990, ch. 4
  "The Conditions of Flow". *Book* (chapter title and page 71 confirmed via table-of-contents
  search).
- Chen, J. "Flow in Games (and Everything Else)". *Communications of the ACM* 50(4), 2007,
  pp. 31–34. doi:10.1145/1232743.1232769. *Opened* (full text).
- Wilson, R. C., Shenhav, A., Straccia, M., Cohen, J. D. "The Eighty Five Percent Rule for
  optimal learning". *Nature Communications* 10, 4646, 2019. doi:10.1038/s41467-019-12552-4.
  *Bibliographic + secondary* (abstract-level summaries: optimal error ≈ 15.87 % for
  gradient-descent learners on binary classification).
- Lomas, J. D., Koedinger, K., Patel, N., Shodhan, S., Poonwala, N., Forlizzi, J. L. "Is
  Difficulty Overrated? The Effects of Choice, Novelty and Suspense on Intrinsic Motivation in
  Educational Games". CHI 2017, pp. 1028–1039. doi:10.1145/3025453.3025638. *Bibliographic +
  secondary* (abstract-level: 3 experiments, more than 20,000 sessions).
- Linehan, C., Bellord, G., Kirman, B., Morford, Z. H., Roche, B. "Learning curves: analysing
  pace and challenge in four successful puzzle games". Game design research proceedings, 2014, pp. 181–190.
  doi:10.1145/2658537.2658695. *Opened* (UCC research portal abstract; the PDF was refused).
- Isaksen, A., Gopstein, D., Nealen, A. "Exploring Game Space Using Survival Analysis". FDG 2015.
  *Bibliographic + secondary* (the PDF's TLS certificate had expired; content via the 2018 IEEE
  ToG extension's description: hazard rates and difficulty curves from simulated players).
- Gudmundsson, S. F., et al. "Human-Like Playtesting with Deep Learning". IEEE CIG 2018.
  doi:10.1109/CIG.2018.8490442. *Bibliographic + secondary* (match-three puzzle level
  difficulty predicted by a network trained on player moves).
- Roohi, S., Relas, A., Takatalo, J., Heiskanen, H., Hämäläinen, P. "Predicting Game Difficulty
  and Churn Without Players". Game design research proceedings, 2020, pp. 585–593. doi:10.1145/3410404.3414235.
  *Bibliographic + secondary* (168 bubble-puzzle levels, pass rate from learned agents).

## DDA and pacing

- Hunicke, R., Chapman, V. "AI for Dynamic Difficulty Adjustment in Games". Northwestern
  University, 2004 (users.cs.northwestern.edu/~hunicke/pubs/Hamlet.pdf). *Opened* (Hamlet,
  flailing detection, comfort and discomfort zone policies, quoted warning about DDA).
- Hunicke, R. "The Case for Dynamic Difficulty Adjustment in Games". ACE 2005, pp. 429–433.
  *Bibliographic only*. Not used for any specific claim.
- An adaptive pacing presentation describes estimating team pressure and changing when to introduce a new encounter.
- Player-selected assistance can change speed, damage tolerance and stamina independently.
- Schell, J. *The Art of Game Design: A Book of Lenses*, 3rd ed. CRC Press, 2019: ch. 14 "Game
  Mechanics Must Be in Balance", ch. 17 "Experiences Can Be Judged by Their Interest Curves",
  ch. 22 "Worlds Contain Spaces", ch. 28 "Good Games Are Created through Playtesting". *Book*
  (chapter numbers confirmed from the publisher's table of contents).

## Level structure

- Four-part platformer structure introduces, develops, twists and concludes one mechanical idea.
- An opening platformer level demonstrates how a harmless obstacle can teach a move
  before the next obstacle requires it.

## Space

- Lynch, K. *The Image of the City*. the academic publisher, 1960. The five elements: paths, edges,
  districts, nodes, landmarks. *Book* (elements confirmed via the Wikipedia summary).
- Totten, C. W. *An Architectural Approach to Level Design*, 2nd ed. CRC Press, 2019, section
  on organising sandbox spaces with Lynch's *Image of the City*. *Book* (section confirmed via
  the table of contents in search results).
- Taylor, D. "Ten Principles for Good Level Design". GDC 2013 (see the cited publication for the original discussion.
  recaps; only the first principle, "fun to navigate", is used here).

## Balance and economy

- Jaffe, A., Miller, A., Andersen, E., Liu, Y.-E., Karlin, A., Popović, Z. "Evaluating
  Competitive Game Balance with Restricted Play". AIIDE 2012. doi:10.1609/aiide.v8i1.12513.
  *Bibliographic*. The paper page refused automated access. The measures used here were read in
  Jaffe, A. *Understanding Game Balance with Quantitative Methods*, PhD thesis, University of
  Washington, 2013, ch. 4 "Introducing Restricted Play" (§4.2–4.3), which restates them.
  *Opened*.
- Adams, E., Dormans, J. *Game Mechanics: Advanced Game Design*. New Riders, 2012: ch. 4
  "Internal Economy", ch. 5 "Machinations", ch. 9 "Building Economies". *Book* (chapter list
  confirmed on designersnotebook.com; Machinations node types confirmed via the Machinations
  docs and lecture summaries).
- Schreiber, I., Romero, B. *Game Balance*. CRC Press, 2021, chapter “Transitive Mechanics and
  Cost Curves”. *Book* (chapter confirmed via the book’s table of contents).

## Numbers computed for this skill

- Spearman null probabilities (P(ρ ≥ 0.5) for 4–10 beats, the 10 % critical values): exact
  enumeration of all permutations for n ≤ 9, and 300,000 random permutations for n = 10, by
  the author of this skill on 2026-11-30.
- Binomial false-pass and false-fail rates for the dominance and first-beat gates: exact
  binomial tails, computed the same day.
- All other numeric defaults marked "ours" are design heuristics proposed for this harness.
  They are not taken from a source, and they should be calibrated against blind-playtest data.

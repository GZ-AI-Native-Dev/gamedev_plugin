# Serial dispatch lines
 
Two lines process identical batches, each through three posts. The shift lead hires within a fixed allowance and assigns each hire to one post. Relief is always available. A specialist may work another post at the published rate. A specialist signs on at most once per heat.
 
At each beat every post reads its input queue and next bay. It works the oldest job only if input is present and space is available downstream at the start of that beat. Each working post removes up to its service rate from the remaining work on that job. Finished jobs transfer together at the end of the beat. Extra service never rolls to a new job. A bay includes the job being worked at the receiving post. The final post ships to an unlimited sink.
 
At the bell the line that shipped more wins. On equal counts, the smaller sum of departure beats wins. A perfect tie awards neither line a win. The shift lasts six heats and the target appears on the opening board. The bell advances only in the recorded resolution, so pause, reduced motion and fast mode preserve the score.
 
The production bottleneck follows the serial-flow model of Tolio, Gershwin and Matta, §1, with integer play rates and deterministic jobs. Compare a slow downstream crew against the same team with two members swapped. Compare a one-slot bay against a two-slot bay with the same time and work. See the paired rule tests.

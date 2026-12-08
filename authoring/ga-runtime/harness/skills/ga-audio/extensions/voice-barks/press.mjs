// Fixture for the audio kit. Transitions consume only public state and action IDs.
const steps = {
  ready: { hold: 'held', check: 'near' },
  held: { check: 'near' },
  near: { check: 'over', blot: 'blotted', press: 'smudged' },
  over: { blot: 'blotted', press: 'smudged' },
  blotted: { check: 'verified', press: 'finished' },
  verified: { press: 'finished' },
  finished: {},
  smudged: {},
};

const cues = {
  ready: 'liang.ready',
  held: 'qing.ready',
  near: 'qing.ink',
  over: 'liang.hold',
  blotted: 'liang.blotted',
  verified: 'qing.guide',
  finished: 'liang.finished',
  smudged: 'qing.smudged',
};

export const actions = (state) => Object.keys(steps[state]);
export const advance = (state, action) => Object.hasOwn(steps[state], action) ? steps[state][action] : state;
export const barkFor = (state) => cues[state];

const responses = ['evidence', 'assure', 'bargain'];

export function act({ observation, legal }) {
  const allowed = new Set(legal.map(({ id }) => id));
  switch (observation.mode) {
    case 'read': return 'read';
    case 'pledge': return 'escort';
    case 'debate': return responses[observation.intent];
    case 'vote': return observation.present < observation.quorum && allowed.has('recall') ? 'recall' : 'vote';
    default: throw new Error('The hearing is over');
  }
}

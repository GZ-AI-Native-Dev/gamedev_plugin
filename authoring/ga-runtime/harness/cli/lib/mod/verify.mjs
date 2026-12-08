// In-game evidence for one exact player ZIP. Only a run whose steps all pass marks it verified.
export const HOST_STEPS = ['install', 'start', 'decision', 'counterexample', 'replay', 'transfer'];

/**
 * @param {object|null} record Parsed host-check.json.
 * @param {string} sha256 Digest of the ZIP being checked.
 * @returns {{status: 'pass'|'fail'|'not_run', problems: string[], missing: string[]}}
 */
export function hostCheckStatus(record, sha256) {
  if (!record) return { status: 'not_run', problems: ['no host-check.json'], missing: HOST_STEPS };
  if (record.schemaVersion !== 1) return { status: 'fail', problems: ['host-check.json schemaVersion must be 1'], missing: [] };
  if (record.sha256 !== sha256) return { status: 'not_run', problems: ['host-check.json belongs to a different ZIP'], missing: HOST_STEPS };
  const problems = [];
  let best = null;
  for (const [index, run] of (record.runs ?? []).entries()) {
    const steps = new Map((run.steps ?? []).map((step) => [step.id, step]));
    const touched = [...steps.values()].some((step) => step.status !== 'not_run');
    if (touched && !run.target?.gameVersion) problems.push(`runs[${index}] needs target.gameVersion`);
    if (touched && !run.testedAt) problems.push(`runs[${index}] needs testedAt`);
    for (const step of steps.values()) {
      if (step.status === 'fail') problems.push(`runs[${index}].${step.id} failed: ${step.observed ?? ''}`.trim());
      if (step.status === 'pass' && !(step.observed && step.evidence)) problems.push(`runs[${index}].${step.id} passed without an observation and evidence path`);
    }
    const missing = HOST_STEPS.filter((id) => steps.get(id)?.status !== 'pass');
    if (!best || missing.length < best.length) best = missing;
  }
  if (problems.length) return { status: 'fail', problems, missing: best ?? HOST_STEPS };
  if (!best || best.length) return { status: 'not_run', problems: [`steps not yet passed: ${(best ?? HOST_STEPS).join(', ')}`], missing: best ?? HOST_STEPS };
  return { status: 'pass', problems: [], missing: [] };
}

export function hostCheckTemplate(sha256, target, locale) {
  const expected = locale === 'zh-CN' ? {
    install: '按 INSTALL.md 复制世界后，单人游戏列表里出现这个世界',
    start: '进入世界后场地已经搭好，聊天栏出现欢迎语和操作选项',
    decision: '做一次选择后，游戏里能看到对应的结果变化',
    counterexample: '故意做错误的选择，游戏里出现对应的代价或反例提示',
    replay: '重来或重开后状态回到起点，可以再试',
    transfer: '换到下一轮条件后，上一轮的办法不再奏效',
  } : {
    install: 'After copying the world as INSTALL.md says, it appears in the Singleplayer list',
    start: 'On entering, the site is built and chat shows the welcome and options',
    decision: 'One choice produces a visible result in the game',
    counterexample: 'A deliberately wrong choice produces the matching cost or counterexample',
    replay: 'Redo or restart returns to the starting state for another try',
    transfer: 'In the next round the previous fix no longer works',
  };
  return {
    schemaVersion: 1, sha256,
    runs: [{ target, testedAt: null, tester: null,
      steps: HOST_STEPS.map((id) => ({ id, expected: expected[id], observed: null, status: 'not_run', evidence: null })) }],
  };
}

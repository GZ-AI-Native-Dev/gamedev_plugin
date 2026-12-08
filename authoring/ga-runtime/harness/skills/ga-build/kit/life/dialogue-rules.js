// Embedded by ga-narrative's compiler in the classic rules script loaded by both runtimes.
function makeDialogueRules(Story, compiledInk, variableNames, knots) {
  const story = new Story(compiledInk);
  const readTags = (tags) => Object.fromEntries(tags.map((tag) => tag.split(':')));

  return function describeDialogue(knot, variables = {}) {
    if (!knots.includes(knot)) throw new Error(`Unknown dialogue knot: ${knot}`);
    // Reuse the compiled content graph while starting each read with fresh Ink state.
    story.ResetState();
    story.state.storySeed = 0;
    for (const name of variableNames) {
      const value = variables[name];
      if (typeof value !== typeof story.variablesState.$(name)
        || (typeof value === 'number' && !Number.isSafeInteger(value))) {
        throw new Error(`Missing or invalid rule value for Ink variable ${name}`);
      }
      story.variablesState.$(name, value);
    }
    story.ChoosePathString(knot);
    const lines = [];
    while (story.canContinue) {
      const key = story.Continue().trim();
      if (key) {
        const { speaker, to, expression } = readTags(story.currentTags);
        lines.push({ key, speaker, expression, ...(to ? { to } : {}) });
      }
    }
    const choices = story.currentChoices.map(({ text, tags }) => ({
      id: readTags(tags).action,
      key: text.trim(),
    }));
    if (new Set(choices.map(({ id }) => id)).size !== choices.length) {
      throw new Error(`Duplicate active dialogue action in Ink knot ${knot}`);
    }
    return { lines, choices };
  };
}

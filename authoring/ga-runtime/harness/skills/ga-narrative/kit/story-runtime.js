// Embedded in rules.js so the browser and ga's import-free Node VM use the same Ink program.
function makeStoryRuntime(Story, compiledInk, variableNames, config, program) {
  const format = 'ga.story.v1';
  const readTags = (tags = []) => Object.fromEntries(tags.map((tag) => tag.split(':')));
  const defaults = new Story(compiledInk).variablesState;
  const types = Object.fromEntries(variableNames.map((name) => [name, typeof defaults.$(name)]));

  function createStory() {
    const story = new Story(compiledInk);
    // A loop of diverts can get stuck inside one Continue(). Bound Ink instructions,
    // using the Step method of the pinned the pinned dialogue runtime version so the limit is independent of time.
    const inkStep = story.Step.bind(story);
    let instructions = 20_000;
    story.Step = () => {
      if (--instructions < 0) throw new Error('Ink story exceeded 20000 instructions between decisions');
      inkStep();
    };
    return story;
  }

  function variablesOf(story) {
    return Object.fromEntries(variableNames.map((name) => {
      const value = story.variablesState.$(name);
      if (typeof value !== types[name] || (typeof value === 'number' && !Number.isSafeInteger(value))) {
        throw new Error(`Invalid Ink story variable: ${name}`);
      }
      return [name, value];
    }));
  }

  function choicesOf(story) {
    const choices = story.currentChoices.map(({ index, text, tags }) => {
      const { action: id, silence } = readTags(tags);
      return { index, id, label: text.trim(), ...(silence === 'true' && { idle: true }) };
    });
    if (choices.some(({ id, label }) => !id || !label)
      || new Set(choices.map(({ id }) => id)).size !== choices.length) {
      throw new Error('Ink story needs a unique action ID for each active choice');
    }
    if (choices.filter(({ idle }) => idle).length > 1) throw new Error('Ink story has multiple active silence choices');
    return choices;
  }

  function readFrame(story, scene) {
    const lines = [];
    while (story.canContinue) {
      const key = story.Continue().trim();
      if (!key) continue;
      if (key.startsWith('scene.')) {
        scene = key.slice('scene.'.length);
        lines.length = 0;
        continue;
      }
      const { speaker, to, expression } = readTags(story.currentTags);
      if (!scene || !speaker || !expression) throw new Error(`Ink line lacks scene or cast metadata: ${key}`);
      lines.push({ key, speaker, expression, ...(to && { to }) });
    }
    if (!scene) throw new Error('Ink story must enter a scene before reaching a decision or ending');
    const choices = choicesOf(story).map(({ index, ...choice }) => choice);
    const variables = variablesOf(story);
    const inventory = Object.fromEntries(Object.entries(config.items).map(([item, name]) => {
      const owner = variables[name];
      if (owner !== '' && !config.actors.includes(owner)) throw new Error(`Unknown owner of Ink item ${item}: ${owner}`);
      return [item, owner || null];
    }));
    const memory = Object.fromEntries(Object.entries(config.memory).map(([actor, names]) => [
      actor, Object.fromEntries(names.map((name) => [name, variables[name]])),
    ]));
    return {
      format, program, scene, lines, choices, ended: choices.length === 0,
      variables, inventory, memory, ink: story.state.ToJson(),
    };
  }

  function setInputs(story, inputs) {
    for (const [name, value] of Object.entries(inputs)) {
      if (!Object.hasOwn(types, name) || typeof value !== types[name]
        || (typeof value === 'number' && !Number.isSafeInteger(value))) {
        throw new Error(`Invalid rule input for Ink story variable: ${name}`);
      }
      story.variablesState.$(name, value);
    }
  }

  function start(seed, initial = {}) {
    const story = createStory();
    story.state.storySeed = seed >>> 0;
    setInputs(story, initial);
    story.ChoosePathString(config.start);
    return readFrame(story);
  }

  function choose(snapshot, actionId, inputs = {}) {
    if (snapshot?.format !== format || snapshot.program !== program) {
      throw new Error('Ink story snapshot belongs to a different program or format');
    }
    const story = createStory();
    story.state.LoadJson(snapshot.ink);
    const choice = choicesOf(story).find(({ id }) => id === actionId);
    if (!choice) throw new Error(`Unavailable Ink story action: ${actionId}`);
    story.ChooseChoiceIndex(choice.index);
    setInputs(story, inputs);
    return readFrame(story, snapshot.scene);
  }

  return { start, choose };
}

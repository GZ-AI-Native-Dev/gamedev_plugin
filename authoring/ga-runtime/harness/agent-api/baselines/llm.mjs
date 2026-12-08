import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { isDeepStrictEqual } from 'node:util';

export async function openLlmPolicy(file, { allowProvider = false, askModel }) {
  const dir = path.dirname(path.resolve(file));
  const relativeFile = (name) => readFile(path.resolve(dir, name), 'utf8');
  const config = JSON.parse(await readFile(file, 'utf8'));

  if (!allowProvider) {
    if (typeof config.recordingFile !== 'string' || config.host !== undefined) {
      throw new Error('Offline LLM policy needs recordingFile. Select llm+provider:<config> to opt in to a provider.');
    }
    const recording = JSON.parse(await relativeFile(config.recordingFile));
    if (!Array.isArray(recording)) throw new Error('LLM recording must be an array of {input, move} entries');
    let turn = 0;
    return {
      reset() { turn = 0; },
      act(input) {
        const entry = recording[turn++];
        if (!entry || !isDeepStrictEqual(entry.input, input)) {
          throw new Error('LLM recording does not match policy input at decision ' + turn);
        }
        return entry.move;
      },
    };
  }

  if (!['codex', 'claude'].includes(config.host) || config.recordingFile !== undefined
    || typeof config.promptFile !== 'string' || typeof config.memoryFile !== 'string') {
    throw new Error('Live LLM policy needs a host ID (`codex` or `claude`), promptFile and memoryFile');
  }
  const [prompt, memory] = await Promise.all([relativeFile(config.promptFile), relativeFile(config.memoryFile)]);
  return {
    act(input) {
      return askModel(config.host, [
        'Act for one seat. Reply with only a JSON action ID or {"id":"…","params":{…}}.',
        'Select an ID from the legal mask. Include parameters only if the selected action declares them.',
        prompt,
        'Frozen memory for this policy:',
        memory,
        'Current decision (observation and legal actions):',
        JSON.stringify(input),
      ].join('\n'));
    },
  };
}

import { Dialogue, makeBubble } from './stage.js';

// Reuse H2's bubble, queue and witness. The host supplies scene styling and head projection.
export function makeDialogueBubble(element, { t, portrait, voice }) {
  const next = element.querySelector('[data-ga-dialogue-next]');
  const skip = element.querySelector('[data-ga-dialogue-skip]');
  const queue = new Dialogue();
  let showing = null;
  let rendered = null;
  let spokenId = null;
  let language = null;
  let renderId = 0;
  const bubble = makeBubble(element, {
    t,
    portrait(canvas, speaker) { portrait(canvas, speaker, showing.expression); },
  });

  function stopVoice() {
    if (spokenId !== null) voice?.stop();
    spokenId = null;
  }

  next.addEventListener('click', () => {
    stopVoice();
    queue.next();
    if (!queue.active) element.hidden = true;
  });
  skip.addEventListener('click', clear);

  function clear() {
    stopVoice();
    queue.clear();
    element.hidden = true;
  }

  return {
    clear,
    say(lines) {
      clear();
      queue.say(lines);
    },
    get active() { return queue.active; },
    draw(anchor, viewport, locale, { voiced = false } = {}) {
      showing = queue.active;
      if (showing !== rendered || locale !== language) {
        rendered = showing;
        language = locale;
        skip.setAttribute('aria-label', t('life.skip'));
        next.textContent = t('dialogue.next');
        renderId++;
      }
      // H2 caches text and portrait by ID. Invalidate that cache on a locale change.
      bubble.draw(showing && { ...showing, id: renderId }, anchor, viewport);
      if (!voiced || element.hidden) {
        stopVoice();
      } else if (voice && spokenId !== renderId) {
        spokenId = renderId;
        voice.play(showing, locale, t(showing.key, showing.vars));
      }
    },
  };
}

// Mount beside the speaking actor or their object. The existing rule dispatch remains the input path.
export function showDialogueChoices(element, choices, { t, dispatch }) {
  const buttons = choices.map(({ id, key }) => {
    const button = element.ownerDocument.createElement('button');
    button.type = 'button';
    button.dataset.gaAction = id;
    button.textContent = t(key);
    button.addEventListener('click', () => dispatch(id));
    return button;
  });
  element.replaceChildren(...buttons);
  element.hidden = !buttons.length;
}

// Recorded takes can ship offline. Browser speech is an optional fallback for missing takes.
export function makeDialogueVoice({
  casting,
  clips = {},
  synthesis = globalThis.speechSynthesis,
  Utterance = globalThis.SpeechSynthesisUtterance,
  makeAudio = (src) => new Audio(src),
}) {
  let audio = null;
  let utterance = null;
  let request = 0;
  function stop() {
    request++;
    audio?.pause();
    audio = null;
    if (utterance) synthesis.cancel();
    utterance = null;
  }

  function speak(line, locale, text) {
    if (!synthesis || !Utterance) return;
    const profile = casting[line.speaker]?.voices?.[locale] ?? {};
    const language = profile.language ?? locale;
    const matching = synthesis.getVoices().filter((voice) =>
      voice.lang.toLowerCase().split(/[-_]/)[0] === language.toLowerCase().split('-')[0]);
    utterance = new Utterance(text);
    utterance.lang = language;
    utterance.voice = matching.find((voice) => voice.name === profile.name)
      ?? matching.find((voice) => voice.lang.toLowerCase().replace('_', '-') === language.toLowerCase())
      ?? matching[0] ?? null;
    utterance.rate = profile.rate ?? 1;
    utterance.pitch = profile.pitch ?? 1;
    synthesis.speak(utterance);
  }

  return {
    stop,
    play(line, locale, text) {
      stop();
      const clip = clips[locale]?.[line.key];
      if (!clip) {
        speak(line, locale, text);
        return;
      }
      const pending = request;
      audio = makeAudio(clip);
      audio.play().catch(() => {
        if (request !== pending) return;
        audio = null;
        speak(line, locale, text);
      });
    },
  };
}

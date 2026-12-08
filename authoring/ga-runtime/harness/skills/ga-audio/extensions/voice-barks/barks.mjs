const priority = { normal: 0, tension: 1, reaction: 2, ending: 3 };
const defaultClock = {
  now: () => performance.now(),
  after: (ms, run) => setTimeout(run, ms),
  cancel: (timer) => clearTimeout(timer),
};

// One presentation controller per episode. Public rule events supply stable occurrence IDs.
export function createBarks({
  catalog,
  locale = catalog.locales[0],
  render,
  playVoice = () => null,
  trace = () => {},
  clock = defaultClock,
  cooldownMs = 2200,
}) {
  const seen = new Set();
  const lastShown = new Map();
  let active = null;

  function log(type, detail = {}) {
    trace({ ms: clock.now(), type, ...detail });
  }

  function reading(line, lineId, eventId) {
    const { caption, captionMs, recording } = line.locales[locale];
    return {
      lineId, eventId, locale, speakerId: line.actor,
      speaker: catalog.actors[line.actor].names[locale],
      text: caption, captionMs, recording,
    };
  }

  function stopVoice(reason) {
    const handle = active?.voice;
    if (!handle) return;
    active.voice = null;
    const audioStop = handle.stop();
    if (Number.isFinite(audioStop)) log('voice-stop-scheduled', { ...active.ids, reason, audioStop });
  }

  function close(reason) {
    if (!active) return;
    const { ids, timer } = active;
    clock.cancel(timer);
    stopVoice(reason);
    active = null;
    render(null);
    log('caption-clear', { ...ids, reason });
  }

  function show(current, withVoice) {
    const { line, ids } = current;
    const item = reading(line, ids.lineId, ids.eventId);
    render(item);
    log('caption-show', { ...ids, locale, speakerId: item.speakerId });
    if (withVoice) {
      try {
        current.voice = playVoice(item);
      } catch (error) {
        log('voice-error', { ...ids, locale, message: String(error) });
      }
      const handle = current.voice;
      if (handle) {
        log('voice-scheduled', {
          ...ids, locale, mode: handle.mode, audioStart: handle.at, audioEnd: handle.end,
        });
      } else {
        log('caption-only', { ...ids, locale });
      }
    }

    const duration = current.voice ? (current.voice.end - current.voice.at) * 1000 : 0;
    const revision = ++current.revision;
    current.timer = clock.after(Math.max(item.captionMs, duration), () => {
      if (active === current && current.revision === revision) close('elapsed');
    });
  }

  return {
    cue(lineId, eventId) {
      const ids = { lineId, eventId };
      const line = Object.hasOwn(catalog.lines, lineId) && catalog.lines[lineId];
      if (!line || typeof eventId !== 'string' || eventId.length === 0) return false;
      if (seen.has(eventId)) {
        log('cue-drop', { ...ids, reason: 'duplicate' });
        return false;
      }
      seen.add(eventId);
      const now = clock.now();
      if (now - (lastShown.get(lineId) ?? -Infinity) < cooldownMs) {
        log('cue-drop', { ...ids, reason: 'cooldown' });
        return false;
      }
      if (active && priority[line.beat] <= priority[active.line.beat]) {
        log('cue-drop', { ...ids, reason: 'busy' });
        return false;
      }
      close('preempt');
      active = { line, ids, revision: 0, timer: null, voice: null };
      lastShown.set(lineId, now);
      show(active, true);
      return true;
    },
    cancel(reason = 'cancel') {
      close(reason);
    },
    silence(reason = 'muted') {
      stopVoice(reason);
    },
    setLocale(next) {
      if (next === locale || !catalog.locales.includes(next)) return false;
      locale = next;
      if (active) {
        clock.cancel(active.timer);
        stopVoice('locale');
        show(active, false);
      }
      log('locale-change', { locale });
      return true;
    },
    reset() {
      close('reset');
      seen.clear();
      lastShown.clear();
    },
  };
}

function approved(recording) {
  return recording.file && recording.performer && recording.consent.status === 'approved'
    && recording.consent.recordId && recording.licence.id && recording.licence.redistributable;
}

// The cancellable kit entry point is additive. A legacy mixer still gets the same captions.
// getBuffer reads a predecoded take keyed by line, locale and revision. It never queues speech.
export function kitVoice(audio, { getBuffer = () => null, demoBuffer = () => null } = {}) {
  return (item) => {
    if (typeof audio?.playVoice !== 'function' || audio.context()?.state !== 'running' || audio.muted()) return null;
    const { voice, master } = audio.volumes();
    if (voice <= 0 || master <= 0) return null;

    const take = approved(item.recording) ? getBuffer(item) : null;
    const buffer = take || demoBuffer(item);
    if (!buffer) return null;
    const handle = audio.playVoice(`bark/${item.lineId}/${item.locale}`, { buffer, caption: '' });
    return handle && { ...handle, mode: take ? 'recorded' : 'synthetic-test' };
  };
}

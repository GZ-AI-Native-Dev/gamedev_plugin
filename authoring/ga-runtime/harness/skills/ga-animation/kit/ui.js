// Plain DOM and Web Animations API. The host owns focus, copy and semantic state.
const moods = {
  smooth: { duration: 190, offset: 8, scale: .97, press: .975, easing: 'cubic-bezier(.2,.72,.25,1)' },
  pixel: { duration: 150, offset: 6, scale: 1, press: 1, easing: 'steps(3, end)' },
  clay: { duration: 240, offset: 10, scale: .91, press: .94, easing: 'steps(6, end)' },
  paper: { duration: 168, offset: 9, scale: 1, press: .99, easing: 'steps(4, end)' },
};

export function createUiMotion(style = 'smooth', reduced = () => false) {
  const { duration, offset, scale, press, easing } = moods[style] ?? moods.smooth;
  const active = new Map();
  const enter = { opacity: 0, transform: `translateY(${offset}px) scale(${scale})` };
  const rest = { opacity: 1, transform: 'none' };

  function play(element, frames, time, finish = () => {}) {
    active.get(element)?.cancel();
    active.delete(element);
    if (reduced() || typeof element.animate !== 'function') {
      finish();
      return;
    }
    const animation = element.animate(frames, { duration: time, easing });
    const entry = { cancel: () => animation.cancel(), finish };
    active.set(element, entry);
    animation.onfinish = () => {
      if (active.get(element) !== entry) return;
      active.delete(element);
      finish();
    };
  }

  function show(element, frames) {
    element.hidden = false;
    element.inert = false;
    play(element, frames, duration);
  }

  return {
    enter: (element) => show(element, [enter, rest]),
    exit(element) {
      element.inert = true;
      play(element, [rest, enter], duration * .7, () => { element.hidden = true; });
    },
    press: (element) => play(element,
      [{ transform: 'none' }, { transform: `translateY(2px) scale(${press})`, offset: .30 },
        { transform: 'none' }], duration * .75),
    toast: (element) => show(element, [{ ...enter, transform: 'translateY(4px)' }, rest]),
    reveal: (element) => show(element, [enter, { opacity: 1, transform: `scale(${style === 'clay' ? 1.03 : 1})`, offset: .72 }, rest]),
    settle() {
      for (const { cancel, finish } of active.values()) {
        cancel();
        finish();
      }
      active.clear();
    },
  };
}

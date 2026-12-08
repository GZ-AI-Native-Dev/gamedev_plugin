import { brand, element, lang, localized, t } from './strings.mjs';

document.documentElement.lang = lang;
document.querySelector('#back').href = localized('../../#games');
document.querySelector('#back').textContent = t.back;
const links = document.querySelector('#language');
links.setAttribute('aria-label', t.gameLanguage);
const status = document.querySelector('#status');
status.textContent = t.playerLoading;

try {
  const response = await fetch('./launch.json');
  if (!response.ok) throw new Error('No launcher configuration');
  const { id, entry, titles, locales, defaultLocale, stats } = await response.json();
  const url = new URL(entry);
  const local = location.hostname === 'localhost' && url.hostname === '127.0.0.1' && url.protocol === 'http:';
  const remote = url.protocol === 'https:' && location.protocol === 'https:' && url.hostname !== location.hostname;
  if ((!local && !remote) || url.username || url.password || !url.pathname.startsWith('/game/')) {
    throw new Error('Game origin is not isolated');
  }
  const requested = new URLSearchParams(location.search).get('lang');
  const locale = locales.includes(requested) ? requested : defaultLocale;
  const names = new Intl.DisplayNames([locale], { type: 'language' });
  for (const alternate of locales.filter((value) => value !== locale)) {
    const link = element('a', names.of(alternate), 'language');
    link.href = localized(location.href, alternate);
    link.hreflang = alternate;
    links.append(link);
  }
  const title = titles[locale];
  document.querySelector('#game-title').lang = locale;
  document.querySelector('#game-title').dir = 'auto';
  document.querySelector('#game-title').textContent = title;
  document.title = `${title} | ${brand}`;
  const frame = element('iframe');
  frame.title = t.open(title);
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  frame.referrerPolicy = 'no-referrer';
  frame.src = localized(url, locale);
  frame.addEventListener('load', () => {
    status.hidden = true;
    if (!stats || typeof id !== 'string' || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) return;
    try {
      const origin = new URL(stats);
      if (origin.protocol !== 'https:' || origin.origin !== stats) return;
      void fetch(new URL('/event', origin), {
        method: 'POST', body: JSON.stringify({ game: id, kind: 'play' }),
        credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
        keepalive: true, signal: AbortSignal.timeout(1500),
      }).catch(() => {});
    } catch {}
  }, { once: true });
  document.body.append(frame);
} catch {
  status.textContent = t.playerError;
}

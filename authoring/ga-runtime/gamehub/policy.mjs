export const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const entryPattern = /^game\/(?!\.{1,2}\/|.*\/\.{1,2}\/)(?:[a-zA-Z0-9._-]+\/)*[a-zA-Z0-9_.-]+\.html$/;
export const safeHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
};

export function gameHeaders(hubOrigin) {
  return {
    ...safeHeaders,
    'Content-Security-Policy': "default-src 'none'; sandbox allow-scripts allow-same-origin; " +
      "script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; " +
      "media-src 'self' blob:; connect-src 'self'; object-src 'none'; worker-src 'none'; " +
      "frame-src 'none'; manifest-src 'none'; base-uri 'none'; form-action 'none'; " +
      `frame-ancestors ${hubOrigin}`,
  };
}

export function statsOrigin(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (/^https:\/\/(?:[a-z0-9.-]+|\[[a-f0-9:.]+\])(?::\d+)?$/.test(value) && url.origin === value) return url.origin;
  } catch {}
  throw new Error('GA_HUB_STATS must be an HTTPS origin');
}

export function hubHeaders(frameOrigin, embedOrigin, stats) {
  const origin = statsOrigin(stats);
  return {
    ...safeHeaders,
    'Content-Security-Policy': "default-src 'none'; script-src 'self'; style-src 'self'; " +
      `img-src 'self'; media-src 'self'; font-src 'self'; connect-src 'self'${origin ? ' ' + origin : ''}; ` +
      `base-uri 'none'; form-action 'none'; frame-ancestors ${embedOrigin || "'none'"}; frame-src ${frameOrigin || "'none'"}`,
  };
}

export function localeConfig(manifest) {
  const locales = [...new Set((Array.isArray(manifest.i18n?.locales) ? manifest.i18n.locales : ['en', 'zh-CN']).filter((lang) => {
    if (typeof lang !== 'string' || !/^[a-zA-Z0-9-]+$/.test(lang)) return false;
    try { return Intl.getCanonicalLocales(lang).length === 1; } catch { return false; }
  }))];
  if (!locales.length) throw new Error('No valid game locales');
  const preferred = manifest.i18n?.default;
  const defaultLocale = locales.includes(preferred) ? preferred : locales[0];
  const dir = manifest.i18n?.dir ?? 'game/i18n';
  return { locales, defaultLocale, files: locales.flatMap((lang) => {
    const file = `${dir}/${lang}.json`;
    return /^game\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9-]+\.json$/.test(file) ? [[lang, file]] : [];
  }) };
}

export function launch(entry, table, origin, { locales, defaultLocale }, stats = null) {
  if (!entryPattern.test(entry.entry)) throw new Error(`${entry.id}: invalid game entry`);
  return { id: entry.id, entry: new URL(entry.entry, origin).href, titles: titles(entry, table, locales),
    locales, defaultLocale, stats };
}

function titles(entry, table, locales) {
  const value = typeof entry.title === 'string' ? entry.title : entry.id;
  return Object.fromEntries(locales.map((lang) => {
    const strings = table[lang];
    const translated = [strings?.title, strings?.ui?.title].find((title) => typeof title === 'string' && title.trim());
    return [lang, translated || value];
  }));
}

export function listing(entry, table, cover, { locales, defaultLocale }) {
  return { id: entry.id, titles: titles(entry, table, locales), defaultLocale, cover, preview: entry.preview === true };
}

export function catalogModule(games) {
  return `export const catalog = ${JSON.stringify(games, null, 2)};\n`;
}

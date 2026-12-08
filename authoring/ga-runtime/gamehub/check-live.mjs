import { pathToFileURL } from 'node:url';

const policy = (response, directive) => response.headers.get('content-security-policy')?.split(';')
  .map((part) => part.trim().split(/\s+/)).find(([name]) => name === directive)?.slice(1) ?? [];

export async function checkLiveHub(url, { fetcher = fetch, gameId, embedOrigin } = {}) {
  const lobby = new URL(url);
  const get = async (address) => {
    if (address.protocol !== 'https:') throw new Error(`${address}: HTTPS required`);
    const response = await fetcher(address, { redirect: 'error', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`${address}: HTTP ${response.status}`);
    return response;
  };
  if (!lobby.pathname.endsWith('/hub/')) throw new Error('Use the published lobby URL ending in /hub/');
  const lobbyResponse = await get(lobby);
  if (!lobbyResponse.headers.get('content-type')?.startsWith('text/html')) throw new Error('Lobby must serve HTML');
  if (embedOrigin && !policy(lobbyResponse, 'frame-ancestors').includes(embedOrigin)) {
    throw new Error(`Lobby Content-Security-Policy frame-ancestors must include ${embedOrigin}`);
  }
  await lobbyResponse.body?.cancel();
  const { games } = await (await get(new URL('catalog.json', lobby))).json();
  const selected = games.filter((game) => game.playable && (!gameId || gameId === game.id));
  if (!selected.length) throw new Error(gameId ? `No playable listing for ${gameId}` : 'No playable listings in the catalogue');
  for (const { id } of selected) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)) throw new Error(`Invalid catalogue ID ${id}`);
    const launcherUrl = new URL(`play/${id}/`, lobby);
    const config = await (await get(new URL('launch.json', launcherUrl))).json();
    const entry = new URL(config.entry);
    if (config.id !== id || entry.origin === lobby.origin || !entry.pathname.startsWith('/game/')) {
      throw new Error(`${id}: launch.json must identify the game on an isolated /game/ origin`);
    }
    const launcher = await get(launcherUrl);
    const frameOrigins = policy(launcher, 'frame-src');
    const html = await launcher.text();
    // Static lobby hosts can serve the launcher policy in HTML.
    if (!(frameOrigins.length ? frameOrigins.includes(entry.origin) :
      html.includes(`frame-src ${entry.origin}`))) {
      throw new Error(`${id}: launcher frame-src must name ${entry.origin}`);
    }
    const game = await get(entry);
    if (!game.headers.get('content-type')?.startsWith('text/html')) throw new Error(`${id}: game entry must serve HTML`);
    for (const [name, value] of [['x-content-type-options', 'nosniff'], ['referrer-policy', 'no-referrer']]) {
      if (game.headers.get(name) !== value) throw new Error(`${id}: game response needs ${name}: ${value}`);
    }
    if (!policy(game, 'frame-ancestors').includes(lobby.origin)) {
      throw new Error(`${id}: game Content-Security-Policy frame-ancestors must include ${lobby.origin}`);
    }
    await game.body?.cancel();
  }
  return selected.map(({ id }) => id);
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const [url, gameId] = process.argv.slice(2);
  try {
    if (!url) throw new Error('Usage: node gamehub/check-live.mjs <https://host/hub/> [game-id]');
    const ids = await checkLiveHub(url, { gameId, embedOrigin: process.env.GA_AGX_ORIGIN });
    console.log(`Live Hub checked ${ids.length} isolated launch(es): ${ids.join(', ')}`);
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}

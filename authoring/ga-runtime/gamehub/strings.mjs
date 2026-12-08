const copy = {
  en: {
    docTitle: 'GameHub — games that run on real rules',
    tagline: 'Games that run on real rules, from the courtroom to orbit. Play in your browser, or hand the same game to an AI agent.',
    skip: 'Skip to games',
    navGames: 'Games',
    navAi: 'For AI players',
    navSubmit: 'Submit a game',
    siteStats: 'GameHub in numbers',
    statGames: (n) => (n === 1 ? 'game' : 'games'),
    statMakers: (n) => (n === 1 ? 'maker' : 'makers'),
    statPlays: 'plays',
    statRuns: 'agent env downloads',
    statDownloads: 'downloads',
    loading: 'Loading games…',
    loadError: 'Couldn’t load the game list. Refresh to try again.',
    empty: 'No games here yet. Yours could be the first.',
    featured: 'Featured',
    gallery: 'All games',
    count: (total) => `${total} ${total === 1 ? 'game' : 'games'}`,
    filtered: (shown, total) => `${shown} of ${total}`,
    sortLabel: 'Sort',
    sorts: { picks: 'Picks', plays: 'Most played', updated: 'Newest', title: 'A–Z' },
    filterLabel: 'Genre',
    allGenres: 'All',
    community: 'Community',
    by: 'by',
    and: ' & ',
    more: (n) => ` +${n}`,
    updated: (date) => `Updated ${date}`,
    plays: (n) => `${n} plays`,
    runs: (n) => `${n} agent env downloads`,
    downloads: (n) => `${n} downloads`,
    play: 'Play',
    open: (title) => `Play ${title}`,
    playUnavailable: 'Not playable yet',
    download: 'Download',
    downloadLabel: (title, size) => `Download ${title} (${size})`,
    local: 'Local preview',
    preview: 'Preview',
    stopPreview: 'Stop',
    stopPreviewLabel: 'Stop preview',
    previewError: 'Preview unavailable',
    agentLink: 'For AI players',
    aiHeading: 'Built for AI players too',
    aiIntro: 'Every game opens to AI agents with the same rules, seeds and scoring as the version you play. Start with the AI notes, then follow the run guide.',
    environment: 'AI notes',
    run: 'Run guide',
    submit: 'Put your game on GameHub',
    submitIntro: 'Open a pull request to add the game to the repository or point to a tagged release of your own. Once it’s merged, it shows up here by itself. Nothing to redeploy.',
    steps: [
      ['Open a pull request', 'Add your game folder, or one line to the registry.'],
      ['We play it and merge', 'Every game is checked against our listing bar.'],
      ['It goes live here', 'The catalog rebuilds from main. This page picks it up.'],
    ],
    guide: 'Read the submission guide',
    repo: 'View the project repository',
    review: 'What gets a game listed',
    checks: [
      'Opens and plays in a browser, nothing to install',
      'A new player knows what to do within a minute',
      'Has a look of its own',
      'Gets harder without getting unfair',
      'The real rules of the field decide every outcome',
      'An agent can replay the exact same run',
    ],
    footer: 'GameHub is the game shelf of Game-Anything.',
    catalogUpdated: (date) => `Catalog updated ${date}`,
    back: 'Back to GameHub',
    gameLanguage: 'Game language',
    playerLoading: 'Opening game…',
    playerError: 'This game could not open. Go back to GameHub and try again.',
    locales: { en: 'English', 'zh-CN': '简体中文' },
  },
  'zh-CN': {
    docTitle: 'GameHub · 按真实规则运转的游戏',
    tagline: '从法庭到轨道，每款游戏都按真实规则运转。打开浏览器就能玩，也能交给 AI 智能体来玩。',
    skip: '跳到游戏列表',
    navGames: '游戏',
    navAi: 'AI 也能玩',
    navSubmit: '投稿',
    siteStats: 'GameHub 数据',
    statGames: () => '款游戏',
    statMakers: () => '位作者',
    statPlays: '次游玩',
    statRuns: '次 Agent 环境下载',
    statDownloads: '次下载',
    loading: '正在加载游戏…',
    loadError: '游戏列表没能加载出来，刷新一下再试试。',
    empty: '这里还没有游戏，第一款可以是你的。',
    featured: '编辑推荐',
    gallery: '全部游戏',
    count: (total) => `共 ${total} 款`,
    filtered: (shown, total) => `${total} 款中的 ${shown} 款`,
    sortLabel: '排序',
    sorts: { picks: '推荐', plays: '最多人玩', updated: '最近更新', title: '按名称' },
    filterLabel: '类型',
    allGenres: '全部',
    community: '社区投稿',
    by: '作者',
    and: '、',
    more: (n) => ` 等 ${n + 1} 人`,
    updated: (date) => `${date}更新`,
    plays: (n) => `${n} 次游玩`,
    runs: (n) => `${n} 次 Agent 环境下载`,
    downloads: (n) => `${n} 次下载`,
    play: '开始玩',
    open: (title) => `开始玩《${title}》`,
    playUnavailable: '暂时还不能玩',
    download: '下载',
    downloadLabel: (title, size) => `下载《${title}》（${size}）`,
    local: '本地预览',
    preview: '预览',
    stopPreview: '停止',
    stopPreviewLabel: '停止预览',
    previewError: '暂时无法预览',
    agentLink: 'AI 接入说明',
    aiHeading: 'AI 也能玩',
    aiIntro: '每款游戏都向 AI 智能体开放，规则、随机种子和计分都和你玩的那一局一样。先看接入说明，再照着运行手册跑起来。',
    environment: 'AI 接入说明',
    run: '运行手册',
    submit: '把你的游戏放上 GameHub',
    submitIntro: '提交 PR，把游戏放进项目仓库，或者链接到你自己仓库的某个发布版本。合并之后，游戏会自动出现在这里，不用重新部署。',
    steps: [
      ['提交 PR', '放进游戏目录，或者在登记表里加一行。'],
      ['试玩后合并', '每款游戏都会对照上架标准过一遍。'],
      ['自动上架', '目录从 main 分支重新生成，这个页面随之更新。'],
    ],
    guide: '查看投稿指南',
    repo: '查看项目仓库',
    review: '上架标准',
    checks: [
      '浏览器打开就能玩，不用安装',
      '新玩家一分钟内知道该干什么',
      '画面有自己的样子',
      '越玩越难，但始终公平',
      '胜负由这个领域的真实规则决定',
      '同一局能让智能体原样重跑',
    ],
    footer: 'GameHub 是 Game-Anything 的游戏货架。',
    catalogUpdated: (date) => `目录更新于 ${date}`,
    back: '返回 GameHub',
    gameLanguage: '游戏语言',
    playerLoading: '正在打开游戏…',
    playerError: '这款游戏没能打开。请返回 GameHub 再试一次。',
    locales: { en: 'English', 'zh-CN': '简体中文' },
  },
};

export const brand = 'GameHub';
export const lang = new URLSearchParams(location.search).get('lang') === 'zh-CN' ? 'zh-CN' : 'en';
export const t = copy[lang];

export function localized(url, locale = lang) {
  const target = new URL(url, location.href);
  target.searchParams.set('lang', locale);
  return target.href;
}

export function setLanguage() {
  document.documentElement.lang = lang;
  const other = lang === 'en' ? 'zh-CN' : 'en';
  const link = document.querySelector('#language');
  link.textContent = t.locales[other];
  link.lang = link.hreflang = other;
  link.href = localized(location.href, other);
}

export function element(tag, text, className) {
  const item = document.createElement(tag);
  if (text != null) item.textContent = text;
  if (className) item.className = className;
  return item;
}

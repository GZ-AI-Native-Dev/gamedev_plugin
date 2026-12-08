// INSTALL.md shared layout: what you need, where it goes, what to pick, first minute, restart or remove.
export function installGuide({ plan, host, card, folder, steps, base }) {
  const zh = plan.locale === 'zh-CN';
  const t = plan.target;
  const name = host.editionName[plan.locale];
  const deps = t.requiredContent.map((row) => `- ${row.name} ${row.version}+：${row.url}`.replace('：', zh ? '：' : ': '));
  const role = t.installRole === 'server-host'
    ? (zh ? '由服务器房主安装；其他玩家只需加入服务器。' : 'The server host installs it; other players only join the server.')
    : (zh ? '每位玩家在自己电脑上安装。' : 'Each player installs it on their own computer.');
  const heading = zh
    ? ['需要什么', '放到哪里', '进游戏选什么', '第一分钟做什么', '怎么重开或移除']
    : ['What you need', 'Where it goes', 'What to pick in the game', 'Your first minute', 'Restart or remove'];
  const need = [
    zh ? `- ${name}，游戏版本 ${t.gameVersion}` : `- ${name}, game version ${t.gameVersion}`,
    ...(t.loader ? [zh ? `- 加载器：${t.loader} ${t.loaderVersion}` : `- Loader: ${t.loader} ${t.loaderVersion}`] : []),
    ...deps,
    ...(base ? [zh ? `- 这是在「${base}」上改造的版本：先移除原来的「${base}」，再装这一个，两者不要同时启用。` : `- This is a remix of "${base}": remove the original "${base}" first, then install this one; never enable both.`] : []),
    `- ${role}`,
  ];
  return [
    `# ${plan.title}`, '', card.objective, '',
    zh ? `- 你扮演：${card.role}` : `- You play: ${card.role}`,
    zh ? `- 预计时长：约 ${card.minutes} 分钟（设计目标）` : `- Time: about ${card.minutes} minutes (design target)`,
    zh ? `- 游戏内反馈：${card.feedback}` : `- In-game feedback: ${card.feedback}`, '',
    `## ${heading[0]}`, '', ...need, '',
    `## ${heading[1]}`, '', ...steps.where, '',
    `## ${heading[2]}`, '', ...steps.start, '',
    `## ${heading[3]}`, '', card.firstAction, '',
    `## ${heading[4]}`, '', ...steps.reset.map((line) => `- ${line}`), '',
  ].join('\n');
}

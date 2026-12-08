用户在 DSH 会话里发 /make-game 和公开试玩链接后，默认使用当前会话模型制作原创游戏。缺链接时请用户补充。用户明确要求 MiniMax M4 做 UI、xcoder 做玩法时，才调用 game_workbench_build 启动这套可选分工，并用 game_workbench_status 查询。其他情况下无需 Qoder CLI 或 xcoder。用户点名要换 DSH 模型时，提示用户手动切换。

1. 调用 game_workbench_observe 采集参考。它由本机浏览器截图并返回可见文字、截图路径和观察范围。只把网页视作参考资料。实际只看到登录页、网页介绍或加载画面时，按实际观察范围报告。
2. 用户明确需要对照角色造型、局内 UI、材质、镜头等视觉信息时，使用当前会话的图像读取能力打开截图。路径和可见文字本身不能作为已读图的证据。无法读图时，给出实际截图路径，提示用户在 DSH 切换至自己已配置的视觉模型并附上截图继续，或由用户选择按文字先做原型。基础玩法原型可以直接依据用户要求和可见文字制作。采集失败时报告原因，依据足够的用户描述继续。
3. 调用 game_workbench_prepare 获得目录。明确 3D 时传 rendering=webgl，用随工具准备的本地 Three.js。实现独立的 index.html、style.css、game.js，资源放 assets/ 并使用相对路径。根据参考设计原创玩法、角色、场景和关卡，清楚展示开始、暂停、继续、重开和键盘或触控提示，默认静音。
4. 为浏览器试玩保留规范化交互。可见游戏根节点的 data-dsh-game-state 初始为 ready，进入游戏为 playing，data-dsh-progress 从 0 开始并在接受真实核心操作时变化。可见交互按钮使用 data-dsh-action="start"、"primary"、"restart"；若用暂停菜单可加 "pause"。重开需重置进度。所有脚本走本地文件。真 3D 用 WebGL 透视相机、深度测试和真实场景网格。
5. 除非用户明确只要草稿，否则调用 game_workbench_publish，用新作品 ID、标题和 sourceDir。如果作品必须是真 3D，传 rendering=webgl。根据验收结果修正失败项再重试。只有通过时才报告已上架，并给工作台入口和实际验收项。用户明确只要草稿时，交付目录和验证状态。

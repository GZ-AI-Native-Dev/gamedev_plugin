# DSH 游戏工具箱

适用于 Windows 上的 DeepSeek Harness Desktop。用 `/make-game` 从公开试玩页面获取参考，制作原创网页游戏。通过浏览器试玩验收的作品会出现在「游戏工具箱 → 我的作品」。仓库附带可直接试玩的 Neon Rush 示例。

## 安装到 DSH Desktop

1. 准备 DeepSeek Harness Desktop、Node.js 和 Chrome，并在 DSH 里配置一个能使用工作区工具的模型。
2. 在 PowerShell 下载源码并安装依赖。

   ```powershell
   git clone https://github.com/GZ-AI-Native-Dev/gamedev_plugin.git
   cd gamedev_plugin
   npm ci
   (Resolve-Path .).Path
   ```

   也可以从 GitHub 的 **Code → Download ZIP** 下载，解压后在含有 `package.json` 的目录执行 `npm ci`。把源码保留在固定目录。

3. 在 DSH Desktop 的普通会话里发送下面的指令，把示例路径替换为上一步得到的绝对路径。

   > 请调用 `plugin_manager` 的 `install_bundle`，把 `C:/你的目录/gamedev_plugin` 安装到当前 Desktop 配置。

4. 安装成功后打开左侧「游戏工具箱」。如果 DSH 提示需要重启，退出并重新打开 Desktop。可以先到「我的作品」打开 Neon Rush 验证试玩入口。

## 先试玩

安装后，从左侧打开「游戏工具箱」，在工作台点 **打开我的作品**。

![工作台首页，主入口为打开我的作品](docs/images/workbench.png)

在「我的作品」中搜索 **Neon Rush**，点击游戏卡片，再点击游戏内的 **START RUN**。用方向键换道，空格跳跃，下方向键滑铲。试玩结束后，点 **返回作品列表**。

![我的作品页面，可搜索作品或点卡片打开](docs/images/my-games.png)

![Neon Rush 实际运行画面](neon-runner/created/neon-rush-cover.png)

截图展示工作台页面和实机游戏画面。发布包自带 Neon Rush，作品库随各自的发布记录变化。

## 使用 /make-game

在普通会话里发一条消息，把示例地址替换为实际的公开试玩链接。

```text
/make-game https://example.org/game 参考这个游戏，做一个原创的最小可玩版本。
```

默认由**当前会话选中的模型**制作。Craft Anything 采集参考网页的可见文字和截图，游戏工具箱检查资源、开局、核心操作与重开，真 3D 还会检查 WebGL 绘制。通过后自动上架。如果只想拿草稿，在指令后加「只做预览，暂不上架」。

截图由浏览器生成。要参考角色、材质、局内 UI 或镜头，使用能读取图片的模型。如果当前会话读不了图，可手动切换到 DSH 已配置的视觉模型并附上截图继续，也可选择先按文字做原型。

### 可选构建和验收

- **指定模型分工**：仅在显式要求 MiniMax M4 做 UI、xcoder 做玩法时使用。需要可调用 MiniMax-M4 的 Qoder CLI、DSH CLI，以及 Desktop 中配置好的 xcoder 模型 `Xcoder1.0`。
- **运行完整 Game-Anything 审计**：在源码的 `authoring/ga-runtime` 目录运行 `npm ci --omit=dev`，然后在游戏工具箱打开「游戏验收」。也可以设置 `DSH_GAME_GA_CLI` 指向已安装的 `ga.mjs`。这项审计与自动上架的浏览器试玩检查分开运行。
- **非默认工具路径**：可用 `DSH_GAME_NODE`、`DSH_GAME_CHROME`、`DSH_GAME_QODER_ENTRY`、`DSH_GAME_DSH_ENTRY`、`DSH_GAME_CRAFT_CLI` 指定对应程序。

## 制作安装包

在仓库根目录运行 `npm pack`，生成 `local-bubble-arena-1.2.0.tgz`。收到压缩包后，解压并进入 `package` 目录，运行 `npm install --omit=dev`，再用上面的 `install_bundle` 方法安装该目录。

插件自有代码和文档采用 [MIT License](LICENSE)。第三方代码、运行时及素材适用各自的许可证，见 [THIRD-PARTY.md](THIRD-PARTY.md)。

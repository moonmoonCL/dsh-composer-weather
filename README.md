# 输入框天气 · Composer weather

[中文](README.md) | [English](README.en.md)

[GitHub](https://github.com/moonmoonCL/dsh-composer-weather) · [Releases](https://github.com/moonmoonCL/dsh-composer-weather/releases) · [npm](https://www.npmjs.com/package/dsh-composer-weather) · [Issues](https://github.com/moonmoonCL/dsh-composer-weather/issues) · [CHANGELOG](CHANGELOG.md) · [设计说明](docs/DESIGN.md)

> 不是主题，不是天气预报，也不是小游戏。只是 DSH 输入框上方约 160px 的一小片安静天气：**只有细雪（默认）和细雨**。

**当前版本：`v0.1.2`** · 目标宿主：DeepSeek Harness `0.3.0-rc.2`（`engines.dsh: ^0.3.0-rc.2`）· 包名 / bundle：`dsh-composer-weather` · 非官方 MIT 社区插件

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

## 看它动起来

| 细雪（默认） | 细雨 |
| --- | --- |
| ![真实 DSH 有会话页面：输入框上方的细雪](docs/media/snow.gif) | ![真实 DSH 有会话页面：输入框上方的细雨](docs/media/rain.gif) |

*以上 3.2 秒 GIF 拍自**真实 DSH `0.3.0-rc.2` 有会话页面**（隔离 profile + 本地 mock 模型端点，Web/Chromium 视口 1440×757），只裁切输入框附近的局部。不是离线 harness，不含真实用户数据。*

真实页面静态截图（雪 / 雨 × 浅 / 深）：[细雪·浅色](docs/media/active-session-snow-light.png) · [细雨·浅色](docs/media/active-session-rain-light.png) · [细雪·深色](docs/media/active-session-snow-dark.png) · [细雨·深色](docs/media/active-session-rain-dark.png)。离线 harness 配置卡预览见[天气配置卡·浅色](docs/preview-config-light.png)。完整验证记录：[docs/VERIFICATION.md](docs/VERIFICATION.md)。

## 安装

在 DeepSeek Harness 的 **插件（Plugins）→ 添加插件（Add plugin）** 中选一种：

```text
dsh-composer-weather                 # npm 包名（v0.1.2）
https://github.com/moonmoonCL/dsh-composer-weather
```

也可以下载 Release 的 `dsh-composer-weather-0.1.2.tgz` 后在 **添加插件** 中选择该文件。

Web 命令行：

```sh
dsh plugin --profile web add dsh-composer-weather
# 或从 GitHub 安装：
dsh plugin --profile web add github:moonmoonCL/dsh-composer-weather
```

安装后确认并启用 **输入框天气 / Composer weather**。启用即显示，默认细雪；没有季节窗口、日期过期或自动切换。桌面端请优先使用应用内的 **插件 → 添加插件**。

## 切换天气

1. **插件 → 输入框天气** 打开详情页。
2. 在描述下方的 **天气** 卡片里选 **细雪** 或 **细雨**。选项右侧有跟随主题的静态缩略图；选择立即生效并保存在当前浏览器 `localStorage`（`dsh.composerWeather.v1`）。
3. 保存失败时本页仍生效并提示未保存；存储值非法时回退默认细雪。关闭整个 bundle 开关即可完全停止并清理效果，再次启用恢复上次选择。

天气是唯一配置项，没有输入框按钮或悬停控件。

## 它做什么，又刻意不做什么

- **只在输入框上方**：约 160px 高的局部天气带，宽度与输入框卡片一致；不占正文高度、不降正文透明度、不改宿主主题、布局、边框、按钮或字体。
- **细雪**：稀疏雪尘慢落、轻摆；上沿一条 1–3px 起伏的薄雪檐；落雪只留下很快回落的局部小隆起（上限 4.6px）；右上为主、左下为辅的羽状霜花。
- **细雨**：细斜雨丝落在上沿，溅起很小的扩散水环；顶边只有一线很淡的湿亮高光，不积水、不做雷暴。
- **深 / 浅主题**：跟随 DSH 的 `data-ds-dark-theme`；配置说明和状态在两种主题下达到 WCAG AA 4.5:1。
- **纯氛围与输入边界**：不读取草稿或会话正文，不响应发送 / 回车，不接管键盘、鼠标、滚轮或点击，没有声音和网络请求。
- **减少动态效果**：`prefers-reduced-motion: reduce` 只画静态代表帧。
- **节流机制（不是功耗承诺）**：隐藏或离屏暂停 `requestAnimationFrame`；DPR ≤ 2；渲染上限 60fps；整张霜花纹理按几何、圆角、DPR、主题缓存到离屏 Canvas，稳定帧只贴图。未实测长时间功耗或低端 GPU 帧率。

## 在 DSH 中的挂载方式

- **有会话 / 已选工作区的输入框**：通过官方 `conversation.input.overlay` 槽位挂在 `[data-composer-overlay]` 中。卡片建立 `isolation: isolate` 层叠上下文，Canvas 位于 `z-index: -1`：在卡片背景之上，文字与真实工具栏、底部 dock 之下。
- **空白新会话**：官方 overlay 锚点不出现；通过官方 `conversation.hero.frame` HOC（仅 `hero === true`）挂载。主 Canvas portal 进卡片并裁切到卡片区域，第二张镜像天空 Canvas 在对话内容的隔离开层后方，因此 hero 标题、工作区行与卡片都在天气之上；布局改变时两个 `ResizeObserver` 跟随；进入会话或离开首页即卸载全部兜底与观察器。
- 仅面向 Web / Chromium 渲染路径；DSH 升级后应重新核对这些槽位与 DOM 契约。

## 验证到哪一步

- **自动回归**：`npm test` 通过清单/静态检查与 **67 项无头 Chrome 浏览器检查**；GitHub Actions 在 Ubuntu 上运行同样测试与 `npm pack --dry-run`。
- **真实 DSH `0.3.0-rc.2`（2026-12-17，隔离临时 profile）**：
  - **有会话页面已现场验证**：真实 UI 输入并发送消息、收到本地 mock 助手回复后，Canvas 位于官方 overlay slot（774×260，卡片上方 160px + 卡片高度），卡片 `isolation: isolate`、Canvas `z-index:-1`，`row` 与 `dock` 保持 `auto`；无空白兜底残留。
  - 真实 Plugins 页面切换细雨 → `localStorage=rain`、页脚更新；返回有会话页仍为雨丝与小水环；浅 / 深主题实际重绘；无运行时异常、console error 或 warning。
  - 另在无工作区临时 profile 验证空白首页兜底：主 Canvas 在卡片内裁切，天空带在背景层，hero 内容位于天气之上；切雨保存后返回首页正确重绘。
- **仍未单独验收**：真实 DSH Desktop / Electron 窗口、`0.3.0-rc.3` 等其他版本、真实第三方模型 API 端到端（会话实测用的是本地 mock 模型端点，不是真实模型能力测试）、其他 DSH 语言、移动端；长时间功耗与低端 GPU 帧率也未实测。
- UI 文案支持中文与英文；其他 DSH locale 回退英文。偏好只存当前浏览器，不跨设备同步。

完整环境、证据与限制见 [docs/VERIFICATION.md](docs/VERIFICATION.md)。

## 开发、贡献与自检

```sh
npm test                       # 静态验证 + 无头 Chrome 集成测试
node test/validate.mjs         # 只跑清单、资源与静态约束
node test/browser-test.mjs     # 只跑离线 harness 浏览器回归
```

浏览器测试需要本机 Chrome / Chromium，可用 `CHROME_PATH` 指定。`test/harness.html` 与 `test/vendor/` 只用于离线测试，不随包发布，也不安装到 DSH profile。详见 [CONTRIBUTING.md](CONTRIBUTING.md)、[CHANGELOG.md](CHANGELOG.md)、[docs/DESIGN.md](docs/DESIGN.md)。

## 文件

| 文件 | 职责 |
| --- | --- |
| `index.js` | Host 空入口，让 Loader 为 bundle 挂载 Client 模块 |
| `client.js` | 全部实现：雪 / 雨 Canvas 引擎、离屏霜花缓存、主题、偏好、槽位与配置卡 |
| `cordis.patch.yml` / `package.json` | Host patch 行；bundle / Client 清单、版本、出口与打包文件 |
| `locale/zh.json`、`locale/en.json` | 插件列表与详情页标题、描述 |
| `icon.svg` / `docs/icon-180.png` | 36×36 原始矢量图标与 180×180 商店位图 |
| `screenshots.json` | 市场截图声明（4 张真实有会话页面截图） |
| `docs/media/` | 真实有会话页面的雪 / 雨 GIF 与浅 / 深色截图 |
| `docs/VERIFICATION.md`、`docs/DESIGN.md` | 真实验证记录；设计与来源说明 |
| `test/` | 静态验证、离线 harness 与浏览器回归（不随包发布） |

## License

MIT（见 [LICENSE](LICENSE)）。实现、图标、文案与测试均为原创；设计研究参考的社区项目见 [docs/DESIGN.md](docs/DESIGN.md#来源与原创边界)。

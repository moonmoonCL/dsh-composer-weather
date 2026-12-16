# 输入框天气 · Composer weather

[中文](README.md) | [English](README.en.md)

给 DeepSeek Harness 的输入框上方加一小片克制的天气。当前版本提供 **细雪（默认）** 和 **细雨** 两种，插件启用即显示，纯氛围动画。

[GitHub 仓库](https://github.com/moonmoonCL/dsh-composer-weather) · [Releases](https://github.com/moonmoonCL/dsh-composer-weather/releases) · [Issues](https://github.com/moonmoonCL/dsh-composer-weather/issues) · [CHANGELOG](CHANGELOG.md) · [设计说明](docs/DESIGN.md)

> 包名 / bundle：`dsh-composer-weather` · Host patch 行 id：`composer-weather` · 版本：`0.1.1`  
> 目标宿主：DeepSeek Harness `0.3.0-rc.2`（`engines.dsh: ^0.3.0-rc.2`）

## 预览

> 以下截图来自离线测试 harness 加载**真实 `client.js`**，按 DSH `0.3.0-rc.2` 输入框 DOM 形状复现；不是真实 DSH 页面截图。

| 细雪 · 深色主题 | 细雨 · 深色主题 |
| --- | --- |
| ![细雪：雪尘、薄雪檐与两角霜花](docs/preview-snow-dark.png) | ![细雨：细斜雨丝、顶边小水环与湿亮高光](docs/preview-rain-dark.png) |
| **细雪 · 浅色主题** | **天气配置卡片 · 浅色主题** |
| ![细雪浅色主题](docs/preview-snow-light.png) | ![天气配置卡片：可选细雪或细雨，带静态预览](docs/preview-config-light.png) |

## 它做什么

- **只在输入框上方**：约 160px 高的局部天气带，宽度与输入框对齐。不占正文高度、不挡字、不改输入框与宿主的背景、边框、按钮或字体。
- **细雪**：稀疏雪尘慢落、轻摆；输入框上沿一条 1–3px 起伏的薄雪檐，落雪只留下很快回落的局部小隆起（上限 4.6px）；右上为主、左下为辅的羽状霜花。
- **细雨**：细斜雨丝落在输入框上沿，溅起很小的扩散水环；顶边只有一线很淡的湿亮高光，不积水、不做雷暴。
- **纯氛围**：不读取草稿、不接管点击 / 键盘 / 滚轮、不响应发送或回车、没有悬停按钮、没有右键菜单、没有声音、没有网络请求。
- **深 / 浅主题**：深色为冷白 / 淡蓝，浅色为柔和冰蓝 / 蓝雨丝，自动跟随 DSH 主题；配置说明和保存状态在两种主题下都达到 WCAG AA 4.5:1。
- **尊重减少动态效果**：开启 `prefers-reduced-motion` 时只绘制有代表性的静态帧，不运行动画。
- **省电**：页面隐藏或输入框离屏时暂停 `requestAnimationFrame`；DPR 封顶为 2，变化时重建缓存；渲染循环上限 60fps。**整张霜花纹理按几何、圆角、DPR、主题缓存到离屏 Canvas**，稳定帧只做贴图与动态雪尘 / 雪檐，不再每帧重画霜针。
- **启用即生效**：启用本 bundle 后立即显示（默认细雪，或上次保存的选择）。没有日期过期，也不随月份自动切换。
- **配置更直观**：天气卡片内提供两张静态、跟随主题的雪 / 雨缩略图；选择后本页立即生效并保存在当前浏览器。

## 安装

本插件发布在 GitHub，尚未发布到 npm。在 DSH 的侧边栏进入 **Plugins（插件）** → **Add plugin（添加插件）**，填入：

```text
https://github.com/moonmoonCL/dsh-composer-weather
```

或者使用 DSH CLI：

```sh
dsh plugin --profile web add github:moonmoonCL/dsh-composer-weather
```

也可以下载 [v0.1.1 Release](https://github.com/moonmoonCL/dsh-composer-weather/releases/tag/v0.1.1) 里的 `.tgz` 安装包，在 **Add plugin** 中选择该文件。

安装后确认并启用 **输入框天气 / Composer weather**。

本地开发时，也可以在 **Add plugin** 里直接选择克隆下来的仓库目录。

## 切换天气

1. 在 **Plugins（插件）** 页面打开 **输入框天气 / Composer weather** 的 bundle 页面。
2. 在描述下方的 **天气** 配置卡片里选择 **细雪** 或 **细雨**。选择立即生效，并保存在当前浏览器的 `localStorage`（键 `dsh.composerWeather.v1`）。保存失败时本页仍会应用并提示未保存；存储损坏或值非法时回退默认细雪。
3. 关闭整个 bundle 的开关即可完全停止并移除天气效果；再次启用时恢复上次选择。

天气设置是唯一配置项。没有输入框按钮或悬停控件，默认细雪。

## 挂载方式与限制

- **有会话的输入框**：通过官方 `conversation.input.overlay` 槽位，在自己的 Canvas 中绘制。卡片自身建立隔离开层，Canvas 位于 `z-index:-1`：在卡片背景之上，在文字以及真实 `row` + `dock` 工具行之下。
- **空白新会话页**：DSH `0.3.0-rc.2` 的空白输入框不渲染上述锚点，因此使用官方 `conversation.hero.frame` HOC（仅 `hero === true` 时挂载）：
  - 主 Canvas 通过 portal 在卡片内绘制并裁掉卡片以上的天空部分，位于卡片背景之上、文字与控件之下；
  - 天空带由第二张背景 Canvas 镜像，在同一对话视口的隔离开层中 `z-index:-1`，因此 hero 标题、工作区行和卡片都在它上方；
  - 两个 `ResizeObserver` 分别跟随卡片与对话视口，不依赖固定坐标快照；
  - 离开空白首页或进入 Session 时整个 fallback 卸载；Session 期间不再保留全局 DOM 观察器或隐藏引擎。
- 这是对当前宿主槽位与 DOM 的适配点；DSH 升级后应重新验证。只适配 Web / Chromium 渲染路径（DSH Desktop 基于 Electron）。其他宿主、移动端、长时间功耗与低端 GPU 帧率未实测。
- 偏好只存在浏览器本地，不跨设备同步；换浏览器或清除站点数据会回到默认细雪。
- UI 文案有中文与英文两套；其他 DSH 语言回退英文。
- 当前只提供两种天气；其他研究原型天气（落樱、秋叶、薄雾、晴光）**未包含在本插件中**。

## 验证范围

- **自动回归**：`npm test` 运行静态验证（清单、出口、补丁、资源、权限边界、文档要求）和 67 项无头 Chrome 浏览器检查，全部通过；GitHub Actions 在每次推送与 PR 运行同样测试。
- **真实隔离 DSH `0.3.0-rc.2`（v0.1.1）**：安装到临时 `DSH_HOME` 后验证空白新会话的雪 / 雨（分层 Canvas 结构、尺寸、像素、层级）、插件列表图标与文案、详情页配置卡（缩略图、中文文案、对比度）、切换细雨并本地保存 / 返回新会话重绘，无运行时异常或 console 错误/警告。
- **尚未在真实页面验收**：临时 profile 没有工作区与 API Key，无法进入有会话的对话页，所以 `conversation.input.overlay` 路径仍由宿主源码核对、离线 harness 与合成像素断言覆盖；真实宿主上的深色主题切换、长时间功耗与低端 GPU 帧率也未实测。安装后请在任一会话页面确认一次。
- 离线 harness 按宿主源码复现输入框的 `overlayAnchor → grow → row → dock` 结构，并用真实 Chrome 合成截图检查工具行在雪层之上；详情见 [设计说明](docs/DESIGN.md)。

## 隐私

不联网、不读取会话正文或草稿、不收集遥测、不修改会话记录。只读取输入框卡片的位置、尺寸、圆角、DSH 当前深浅主题，以及自身背景层的布局，以便对齐和配色；唯一的持久化是浏览器本地的天气选择。

## 开发与自检

```sh
npm test                       # 静态验证 + 无头 Chrome 集成测试
node test/validate.mjs         # 只跑清单、资源与静态边界检查
node test/browser-test.mjs     # 只跑离线浏览器回归
```

`browser-test.mjs` 需要本机有 Chrome / Chromium，可用 `CHROME_PATH` 指定。`test/harness.html` 与 `test/vendor/` 只用于离线测试，不随 npm 包发布，也不会安装到 DSH profile。测试覆盖：

- 三个槽位注册（会话 overlay、`conversation.hero.frame` 空白兜底、bundle 配置）与卸载清理
- 默认细雪与细雨的像素、动画、真实 `row` + `dock` 结构下工具行 / 停靠行合成像素位于雪层之上
- 霜花纹理缓存（稳定帧无霜针重绘）、60fps 上限、页面隐藏与离屏暂停 / 恢复
- 主题实时切换的雨丝亮度差异与 4.5:1 对比度；中英文文案与静态缩略图
- 选择、重载恢复、`localStorage.setItem` 抛错、非法存储值回退
- `prefers-reduced-motion` 静态帧与恢复
- 空白首页 portal + 镜像天空层、hero 在天空带之上、布局移动跟随、进入 Session 后只保留一个动画循环
- 卸载 / 停用后的 DOM、样式、词典与帧静默

更多约定见 [CONTRIBUTING.md](CONTRIBUTING.md)，版本变更见 [CHANGELOG.md](CHANGELOG.md)。

## 文件

| 文件 | 职责 |
| --- | --- |
| `index.js` | Host 空入口，让 Loader 为本 bundle 挂载 Client 模块 |
| `client.js` | 全部实现：雪 / 雨 Canvas 引擎、缓存与主题、偏好、三个槽位与配置卡片 |
| `cordis.patch.yml` | 插入 `composer-weather` 行，包名为 `dsh-composer-weather` |
| `package.json` | bundle / Client 清单、版本范围、出口与打包文件 |
| `locale/zh.json`、`locale/en.json` | 插件列表与详情页的标题和描述 |
| `icon.svg` | 原创 36×36 图标：输入框胶囊上方的雪花与雨滴 |
| `docs/DESIGN.md` | 设计、挂载层级、性能与来源说明 |
| `test/` | 静态验证、离线 harness 与浏览器集成测试（不随 npm 包发布） |

## License

MIT。视觉与交互为本项目的原创实现；灵感背景与社区调研见 [设计说明](docs/DESIGN.md)。

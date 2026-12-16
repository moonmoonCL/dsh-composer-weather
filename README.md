# 输入框天气 · Composer weather

给 DeepSeek Harness 的输入框上方加一小片克制的天气。当前版本提供 **细雪（默认）** 和 **细雨** 两种，插件启用即显示，纯氛围动画。

[GitHub 仓库](https://github.com/moonmoonCL/dsh-composer-weather) · [Releases](https://github.com/moonmoonCL/dsh-composer-weather/releases) · [Issues](https://github.com/moonmoonCL/dsh-composer-weather/issues)

> 包名 / bundle：`dsh-composer-weather` · Host patch 行 id：`composer-weather` · 版本：`0.1.0`  
> 目标宿主：DeepSeek Harness `0.3.0-rc.2`（`engines.dsh: ^0.3.0-rc.2`）

## 预览

> 以下截图来自离线测试 harness 加载**真实 `client.js`**，按 DSH `0.3.0-rc.2` 输入框 DOM 形状复现；不是真实 DSH 页面截图。

| 细雪 · 深色主题 | 细雨 · 深色主题 |
| --- | --- |
| ![细雪：雪尘、薄雪檐与两角霜花](docs/preview-snow-dark.png) | ![细雨：细斜雨丝、顶边小水环与湿亮高光](docs/preview-rain-dark.png) |
| **细雪 · 浅色主题** | **天气配置卡片 · 浅色主题** |
| ![细雪浅色主题](docs/preview-snow-light.png) | ![天气配置卡片：可选细雪或细雨](docs/preview-config-light.png) |

## 它做什么

- **只在输入框上方**：约 160px 高的局部天气带，宽度与输入框对齐。不占正文高度、不挡字、不改输入框与宿主的背景、边框、按钮或字体。
- **细雪**：稀疏雪尘慢落、轻摆；输入框上沿一条 1–3px 起伏的薄雪檐，落雪只留下很快回落的局部小隆起（上限 4.6px）；右上为主、左下为辅的羽状霜花。
- **细雨**：细斜雨丝落在输入框上沿，溅起很小的扩散水环；顶边只有一线很淡的湿亮高光，不积水、不做雷暴。
- **纯氛围**：不读取草稿、不接管点击 / 键盘 / 滚轮、不响应发送或回车、没有悬停按钮、没有右键菜单、没有声音、没有网络请求。
- **深 / 浅主题**：深色为冷白与淡金 / 冷蓝雨丝；浅色为柔和冰蓝、蓝雨丝，自动跟随 DSH 主题。
- **尊重减少动态效果**：开启 `prefers-reduced-motion` 时只绘制有代表性的静态帧，不运行动画。
- **省电**：页面隐藏或输入框离屏时暂停 `requestAnimationFrame`；DPR 封顶为 2；渲染循环上限 60fps；霜花只在几何 / 主题变化时重绘。
- **启用即生效**：启用本 bundle 后立即显示（默认细雪，或上次保存的选择）。没有日期过期，也不随月份自动切换。

## 安装

本插件发布在 GitHub，尚未发布到 npm。在 DSH 的侧边栏进入 **Plugins（插件）** → **Add plugin（添加插件）**，填入：

```text
https://github.com/moonmoonCL/dsh-composer-weather
```

或者使用 DSH CLI：

```sh
dsh plugin --profile web add github:moonmoonCL/dsh-composer-weather
```

也可以下载 [v0.1.0 Release](https://github.com/moonmoonCL/dsh-composer-weather/releases/tag/v0.1.0) 里的 `.tgz` 安装包，在 **Add plugin** 中选择该文件。

安装后确认并启用 **输入框天气 / Composer weather**。

本地开发时，也可以在 **Add plugin** 里直接选择克隆下来的仓库目录。

## 切换天气

1. 在 **Plugins（插件）** 页面打开 **输入框天气 / Composer weather** 的 bundle 页面。
2. 在描述下方的 **天气** 配置卡片里选择 **细雪** 或 **细雨**。选择立即生效，并保存在当前浏览器的 `localStorage`（键 `dsh.composerWeather.v1`）。
3. 关闭整个 bundle 的开关即可完全停止并移除天气效果；再次启用时恢复上次选择。

天气设置是唯一配置项。没有输入框按钮或悬停控件，默认细雪。

## 挂载方式与限制

- 有会话的输入框：通过官方 `conversation.input.overlay` 槽位，在自己的 Canvas 中绘制；Canvas 位于卡片背景之上、文字与工具行之下。
- 空白新会话页：DSH `0.3.0-rc.2` 的空白输入框不渲染上述锚点，因此由 `shell.overlay` 槽位做兜底绘制，检测到正式锚点出现后自动退场。这是对当前宿主 DOM 的适配点；DSH 升级后应重新验证。
- 只适配 Web / Chromium 渲染路径（DSH Desktop 基于 Electron）。其他宿主或 DSH 版本未验证。
- 偏好只存在浏览器本地，不跨设备同步；换浏览器或清除站点数据会回到默认细雪。
- 当前只提供两种天气；其他研究原型天气（落樱、秋叶、薄雾、晴光）**未包含在本插件中**。

## 隐私

不联网、不读取会话正文或草稿、不收集遥测、不修改会话记录。只读取输入框卡片的位置、尺寸、圆角与 DSH 当前深浅主题，以便对齐和配色；唯一的持久化是浏览器本地的天气选择。

## 开发与自检

```sh
node test/validate.mjs      # 清单、出口、补丁、资源、静态行为检查
node test/browser-test.mjs  # 无头 Chrome + 离线宿主 DOM harness；零外部网络
```

`browser-test.mjs` 需要本机有 Chrome / Chromium，可用 `CHROME_PATH` 指定。`test/harness.html` 与 `test/vendor/` 只用于离线测试，不在 npm 包 `files` 内，也不会安装到 DSH profile。测试用的真实 `client.js` 覆盖：

- 三个槽位注册（会话 overlay、空白新会话兜底、bundle 配置）
- 默认细雪与细雨的 Canvas 像素输出、动画、主题切换
- 细雪霜花只出现在卡片内；细雨不画雪檐
- 天气选择、本地保存、重载后恢复、英文 / 中文文案
- `prefers-reduced-motion` 静态帧与恢复动画
- 空白新会话兜底画布的位置、尺寸与交接
- 卸载 / 停用后的 DOM、样式与词典清理

> 离线 harness 按 DSH `0.3.0-rc.2` 的真实组件源码复现输入框 DOM 形状与槽位 / locale 接口；它不等同于在真实 DSH 页面内验收。安装后仍应在真实对话页、空白新会话页、Plugins 配置页分别检查一次。

## 文件

| 文件 | 职责 |
| --- | --- |
| `index.js` | Host 空入口，让 Loader 为本 bundle 挂载 Client 模块 |
| `client.js` | 全部实现：雪 / 雨 Canvas 引擎、主题、偏好、三个槽位与配置卡片 |
| `cordis.patch.yml` | 插入 `composer-weather` 行，包名为 `dsh-composer-weather` |
| `package.json` | bundle / Client 清单、版本范围、出口与打包文件 |
| `locale/zh.json`、`locale/en.json` | 插件列表与详情页的标题和描述 |
| `icon.svg` | 原创 36×36 图标：输入框胶囊上方的雪花与雨滴 |
| `test/` | 静态验证、离线 harness 与浏览器集成测试（不随 npm 包发布） |

## License

MIT。视觉与交互为本项目的原创实现；灵感背景与社区调研见项目仓库的 `docs/`。

# 设计说明 · Design notes

输入框天气（`dsh-composer-weather`）只做一件事：在 DeepSeek Harness 的输入框上方保留一小片克制的氛围天气。它有意不读取草稿、不响应发送、不提供交互彩蛋，也不充当全屏主题。

## 范围

- 只提供 **细雪（默认）** 与 **细雨**；其他研究期间出现的天气概念（落樱、秋叶、薄雾、晴光）不属于本插件。
- 插件启用即显示，不按日期、月份、季节自动切换或到期。
- 唯一设置是天气二选一，位于 **Plugins → 输入框天气** 的 bundle 配置卡片里，保存在当前浏览器的 `localStorage`（`dsh.composerWeather.v1`）。
- 纯氛围：无网络请求、无声音、无草稿读取、无键盘/指针/滚轮/点击接管，无悬停控制。

## 视觉语言

- **局部带**：主 Canvas 从卡片顶部向上延伸 160px，宽度与输入框卡片一致；y = 0..160 是天空带，下方是卡片区域。画在卡片内的部分位于卡片背景之上、文字与控件之下。
- **细雪**：稀疏慢落、轻微横摆的雪尘；上沿是 1–3px 的呼吸式薄雪檐；落雪只造成局部、很快回落的抵押（上限 4.6px）；右上为主、左下为辅的羽状递归霜针、晶粒与淡雾光。
- **细雨**：斜向细丝，速度约 170–330px/s；落到卡片上沿溅起 4–11px 的扩散水环，顶边只有一条低透明度湿亮线；不画雪檐，不做雷暴。
- **主题**：读取 DSH 的 `data-ds-dark-theme` 属性；深色用冷白 / 淡蓝，浅色用柔和冰蓝 / 蓝色雨丝。`prefers-reduced-motion: reduce` 时只显示确定性静态代表帧。

## 宿主挂载（DSH `0.3.0-rc.2`）

| 场景 | 官方槽位 / 机制 | 层级与清理 |
| --- | --- | --- |
| 有会话的输入框 | `conversation.input.overlay` list slot | Canvas 位于官方 `[data-composer-overlay]` 锚点内；卡片通过 `:has([data-dcw-session]) { isolation: isolate }` 建立自己的层叠上下文，Canvas `z-index:-1`，因此在卡片背景之上、文字和真实 `row` + `dock` 工具行之下。 |
| 空白新会话 | `conversation.hero.frame` HOC（仅 `hero === true`） | 主 Canvas 通过 React portal 挂在卡片内，并 `clip-path: inset(160px 0 0 0)` 裁掉卡片以上的天空部分；天空带由第二张背景 Canvas 镜像，在 `[data-conversation-content]` 的隔离开层内 `z-index:-1`，位于 hero 标题、工作区行与卡片之后。两个 `ResizeObserver` 分别跟随卡片和对话视口。离开空白首页/Session 时全部卸载。 |
| 插件详情配置 | `plugins.bundle.config`，key 为包名 | 原生 radio、`radiogroup`、`role=status` / `aria-live`；两个静态 SVG 缩略图。 |

DSH 升级后应重新检查这些槽位、卡片 DOM 顺序、主题属性和 `hero` HOC 契约。

## 性能与健壮性

- 动画用 `requestAnimationFrame`，按 `now + 1000/60` 限制到约 60fps；`document.hidden`、`IntersectionObserver`、`prefers-reduced-motion` 都会暂停/冻结。
- 霜花整张纹理按 `width|height|radius|DPR|theme` 缓存到离屏 Canvas；稳定帧只做一次 `drawImage` 贴图和动态雪尘/雪檐。DPR 封顶 2，变化时重建缓存。细雨不需要霜层。
- `localStorage` 抛错时本页仍应用选择并报告未保存；非法存储值回退默认细雪，不写回污染数据。
- 所有观察器、定时器、主题监听与引擎在卸载或离开空白首页时释放；会话期间不保留空白页兜底的全局 DOM 观察器。

## 已知限制

- 真实隔离 DSH `0.3.0-rc.2` 中已验证：**有会话页面的正式 `conversation.input.overlay` 挂载**（2026-12-17，真实 UI 会话 + 本地 mock 模型端点）、空白首页、插件列表与图标、详情页配置切换与持久化、浅 / 深主题重绘。证据见 [`VERIFICATION.md`](VERIFICATION.md) 与 `docs/media/`。
- 仍未单独验收：DSH Desktop / Electron 窗口、除 `0.3.0-rc.2` 外的版本、会话实测使用本地 mock 模型而非真实第三方模型服务、长时间功耗和低端 GPU 帧率；UI 只有中英文，其他 DSH locale 回退英文。
- 仅面向 Web / Chromium 渲染路径（DSH Desktop 为 Electron）；其他宿主、移动端与长时间功耗/低端 GPU 帧率未实测。
- 偏好只存在浏览器本地，不跨设备同步；只提供中英文文案，其余 DSH 语言回退英文。

## 来源与原创边界

实现代码、图标、文案与测试均为本项目原创。设计研究阶段参考了以下公开社区项目与 Antigravity 的 `Frost & Snow Dust` 氛围效果，但不包含它们的代码或素材：

- [cpf505213159/dsh-season-fx](https://github.com/cpf505213159/dsh-season-fx)
- [YttriumWillow/dsh-seasonal-animation](https://github.com/YttriumWillow/dsh-seasonal-animation)
- [hell13627/dsh-composer-snow](https://github.com/hell13627/dsh-composer-snow)
- [ligengxs/composer-snow](https://github.com/ligengxs/composer-snow)
- [hamster4477/western-frost-eastern-drift](https://github.com/hamster4477/western-frost-eastern-drift)
- [ifer47/dsh-theme-shelter](https://github.com/ifer47/dsh-theme-shelter)

`.github/workflows/test.yml` 每次提交运行静态检查与无头 Chromium 回归。

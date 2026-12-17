# 真实 DSH 验证记录

验证日期：**2026-12-17**（Asia/Shanghai）  
目标宿主：DeepSeek Harness **0.3.0-rc.2**（Web / 无头 Chromium 1440×757 视口）

所有验证都在隔离的临时 `DSH_HOME` 和临时 Chrome profile 中进行；没有使用或改写用户实际使用的 `web` profile，也没有使用真实的第三方模型 API 凭据。

## 有会话页面（本次新增）

### 环境

- DSH CLI 把本地 `dsh-composer-weather` bundle 链接进临时 profile 的 `web` 配置。
- 临时 profile 通过 `cordis.patch.yml` 配置一个本地 OpenAI-compatible mock 模型（`127.0.0.1:4199`），只用于生成真实会话过程；模型回复是预设文案，不代表模型质量或 DSH 官方服务。
- 临时 `storages/workspace.json` 注册一个名为 `Weather preview` 的本地工作区，路径为临时目录。
- 在真实 DSH Web UI 中新建会话、输入消息、点击发送；助手回复完成后读取真实 React 挂载的 Canvas 和卡片 DOM。截图拍摄的是真实 DSH 界面，不是离线 harness。

### 检查结果

| 检查 | 结果 |
| --- | --- |
| 正式槽位 | Canvas 位于 `[data-composer-overlay]` 的 `conversation.input.overlay` slot 树中（中间有 DSH 的 `data-slot-item` / `data-slot` 包装） |
| Canvas 尺寸 / 位置 | 774×260 CSS px，`rect = [327, 467, 774, 260]`；卡片 `rect = [327, 627, 774, 100]`，即 Canvas 从卡片上方 160px 延伸到卡片底部 |
| 层级 | 卡片 `position: relative`、`isolation: isolate`；Canvas `position: absolute`、`z-index: -1`；工具栏 `row` 与底部 `dock` 的 `z-index` 保持 `auto` |
| 兜底退场 | 有会话时 `canvas[data-dcw-blank-session]` 不存在 |
| 默认天气 | 新浏览器中未写入偏好时使用细雪；已绘制约 2.58 万个非透明像素 |
| 真实配置卡 | 打开 Plugins → 输入框天气，配置卡显示 2 个静态缩略图；点击细雨后 `localStorage` 为 `rain`，选中项与页脚更新为「当前：细雨 · 选择已保存在此浏览器。」 |
| 返回会话 | 细雨沿用；Canvas 774×260，细雨水丝与顶沿小水环正常重绘，无雪檐/霜花残影 |
| 主题 | 通过 Chrome `prefers-color-scheme` 媒体模拟切换：真实宿主设置/移除 `data-ds-dark-theme`，卡片、文字与 Canvas 配色同步变化；浅 / 深截图均保留在 `docs/media/` |
| 运行时健康 | 浏览器 Runtime exception 0，console error / warning 0；mock 端点仅收到本地预览会话的模型与标题请求 |

### 证据文件

- 细雪 / 浅色：`docs/media/active-session-snow-light.png`
- 细雨 / 浅色：`docs/media/active-session-rain-light.png`
- 细雪 / 深色：`docs/media/active-session-snow-dark.png`
- 细雨 / 深色：`docs/media/active-session-rain-dark.png`
- 真实动画 GIF（40 帧、12.5fps、3.2 秒、810×288）：`docs/media/snow.gif`、`docs/media/rain.gif`
- 真实截图取自有会话的对话页；GIF 为真实页面的局部裁切，裁切位置相同，只保留输入框上方的天气带与卡片控件。

## 空白新会话页面

在另一个隔离临时 profile 中验证（无工作区，默认细雪）：

- 空白首页没有官方 `[data-composer-overlay]`；插件通过官方 `conversation.hero.frame` HOC（仅 `hero === true`）挂载。
- 主 Canvas 在卡片内并被 `clip-path: inset(160px 0 0 0)` 裁切；镜像天空 Canvas 在隔离的 `[data-conversation-content]` 背景层，`z-index: -1`。
- hero 标题、工作区行和卡片绘制在天空带之上；卡片内霜花在文字和工具行之下。
- 真实切换细雨并返回空白首页后，Canvas 只绘制细雨与水环，没有细雪霜花。
- 临时 profile 因无可写 Documents 目录而出现的「无法创建默认工作区」提示来自测试环境，与插件无关；在干净有工作区的会话验证中不出现。

## 自动化回归

- `node test/validate.mjs`：静态、清单、资源与边界校验。
- `node test/browser-test.mjs`：无头 Chrome + 离线 DSH DOM 形状 harness，加载真实 `client.js`；覆盖注册、层级合成像素、霜花缓存、可见性/离屏暂停、渲染速率、主题、对比度、存储异常、空白页分层与清理。
- GitHub Actions 在 Ubuntu 上运行同样的静态检查、浏览器测试与 `npm pack --dry-run`。

## 未单独验收的范围

- 真实 DSH Desktop / Electron 应用、`0.3.0-rc.3`、其它 DSH 语言、移动端小屏。
- 真实 DeepSeek 或第三方生产模型 API 的完整推理链路（本次只验证真实 DSH UI 与本地 mock 模型端点）。
- 真实宿主长时间运行功耗、低端 GPU 帧率、全部窗口尺寸/缩放。
- 所有结论只针对 `0.3.0-rc.2` Web/Chromium 的上述检查环境。

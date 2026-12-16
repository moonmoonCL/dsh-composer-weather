# Contributing

感谢愿意改进输入框天气。提交前请先阅读下面的边界，尤其是“保持纯氛围”。

## 范围约定

- 当前只提供 **细雪（默认）** 与 **细雨**。新增天气或配置项之前请先开 Issue 讨论，不要直接提交大改。
- 保持克制：只在输入框上方局部绘制；不读草稿，不接管键盘、指针或滚轮，不响应发送/回车，不做悬停按钮、声音或联网。
- 不改变宿主主题、字体、布局或控件行为；只读取卡片几何、圆角与深浅主题属性。
- 不提交真实的 DSH profile、`node_modules`、日志或包含 token 的测试输出。

## 本地开发

```sh
git clone https://github.com/moonmoonCL/dsh-composer-weather.git
cd dsh-composer-weather
npm test
```

- 静态检查直接运行 `node test/validate.mjs`。
- 浏览器集成测试直接运行 `node test/browser-test.mjs`，需要本机 Chrome / Chromium；非默认路径可通过 `CHROME_PATH` 指定。
- 测试通过 `file://` 加载离线 harness 与真实 `client.js`，不会安装插件或连接网络，也不会触碰你的 DSH profile。
- 修改 `client.js` 后请为行为变化在 `test/browser-test.mjs` 或 `test/validate.mjs` 增加可失败的断言；不要只检查“有 DOM”而忽略合成后的像素与层级。

如果要在真实 DSH 里手动验证，请使用**隔离的临时 `DSH_HOME`** 和独立端口，不要在贡献流程中改写他人的 profile。真实有会话页的 `conversation.input.overlay` 视觉回归仍需要人工截图确认。

## 提交与发布

1. 小范围、单一目的的提交；说明改了什么与如何验证。
2. 同步更新 `CHANGELOG.md`；用户可见行为变化请更新 `README.md`、`README.en.md` 与相关 locale。
3. 保持版本与 GitHub tag / Release 同步；发布包由 `npm pack` 生成，不应包含测试 vendor 或临时文件。
4. CI 在 Ubuntu 上运行 `npm test`。如果改动只验证于某个系统或 DSH 版本，请在 PR 中明确说明。

## 问题反馈

请通过 [Issues](https://github.com/moonmoonCL/dsh-composer-weather/issues) 提交，并尽量附上 DSH 版本、安装方式、主题、天气、浏览器控制台报错与截图。安全问题（例如意外读取输入或联网）请先私密报告给维护者，不要公开利用细节。

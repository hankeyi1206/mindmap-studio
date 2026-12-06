# 导图工坊 MindMap Studio

一键思维导图：点 ＋ 添加主题和分支，直接在导图上编辑。纯静态网页，无需构建、无后端，数据只保存在你的浏览器中。界面为 iOS / macOS 风格，手机优先。

在线地址：<https://hankeyi1206.github.io/mindmap-studio/>

## 功能

- **可视化编辑（主界面）**：空白导图中央只有一个 ＋，点它输入中心主题；每个节点右侧都有小 ＋，点一下新增子分支并直接输入。点节点选中（出现「子分支 / 同级 / 编辑 / 删除」小工具栏），再点一次修改文字。撤销 / 重做。电脑上：Tab 加子分支、Enter 加同级、Delete 删除、方向键切换、Ctrl+Z 撤销。
- **自绘 SVG 渲染**：从左到右水平树，按一级分支着色（苹果系统色），平滑贝塞尔连线，圆角胶囊节点；单指拖动、双指 / 滚轮缩放、适应屏幕，增删节点有过渡动画。
- **文本大纲（次要视图）**：仍可用 Markdown 编辑（`#` 中心、`##` 一级、`-` 列表缩进为更深层），与导图双向同步。桌面在顶栏分段控件切换，手机在「更多」里。
- **模板**：读书笔记、考研知识点、项目规划、会议纪要。
- **AI 生成**：经 Cloudflare Worker 中转智谱 GLM；接口地址在 `js/config.js`，超时 25 秒，失败给出友好提示。
- **导出**：PNG（2 倍、白底）、SVG（矢量），导出的是浅色导图，不含 ＋ 等编辑控件。
- **分享**：把 Markdown 用 lz-string 压缩进链接 `#md=`（CDN 不可用时回退 `#b64=`）。
- **我的导图**：localStorage 自动保存，最多 20 篇，可打开、重命名、删除。
- **深色模式**：默认跟随系统，可手动切换并记住。

数据仍以 Markdown 存储（树 ⇄ Markdown 互转见 `js/tree.js`），旧文档、旧分享链接可正常打开。

## 目录结构

```
mindmap-studio/
├── index.html          页面结构、内联 SVG 图标
├── css/app.css         iOS 风格样式（浅色 / 深色、手机底部标签栏、底部弹层）
├── js/main.js          入口：弹层、主题、文档、模板、导出、分享、AI、大纲切换
├── js/render.js        可视化导图编辑器（布局、绘制、手势、编辑、撤销、导出 SVG）
├── js/tree.js          树结构 ⇄ Markdown
├── js/editor.js        文本大纲编辑器（行号、Tab 缩进）
├── js/storage.js       localStorage：多文档、当前文档、主题
├── js/export.js        导出 SVG / PNG
├── js/share.js         分享链接编码 / 解码、复制到剪贴板
├── js/templates.js     内置模板与欢迎文档
├── js/ai.js            AI 生成（调用 Worker 中转）
├── js/config.js        AI_ENDPOINT 等配置
├── .nojekyll
├── LICENSE             MIT
└── README.md
```

第三方库：仅 lz-string 1.5.0（MIT，jsDelivr 固定版本 + SRI）。已移除 markmap 与 d3。

## 本地运行

ES 模块不能通过 `file://` 打开，需要起一个本地静态服务器：

```bash
cd mindmap-studio
python3 -m http.server 8000
# 浏览器打开 http://localhost:8000/
```

所有路径均为相对路径，可直接部署到 GitHub Pages 的子路径（如 `/mindmap-studio/`）。

## 下一步路线

1. **AI 接入**：在 `js/ai.js` 中实现 `generateOutline(input)`，调用自建后端（前端不放任何模型密钥），后端调用大模型并返回规范化的 Markdown 大纲；前端启用「AI 生成」按钮，支持输入主题或粘贴长文。
2. **登录与次数**：账号登录（邮箱 / 微信 / GitHub 等），按用户统计 AI 生成次数，免费额度与用量提示；可选云端同步「我的导图」。
3. **付费**：会员 / 次数包，接入支付（微信支付、支付宝或 Stripe），后端校验权益。
4. **PDF / 视频输入**：上传 PDF、文档或视频链接，后端解析文本 / 转写字幕后生成导图大纲。

## 许可证

本项目以 [MIT](LICENSE) 许可证发布，Copyright (c) 2026 hankeyi1206。
第三方库版权归各自作者所有，详见应用内「关于」。

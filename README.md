# 导图工坊 MindMap Studio

一键思维导图：用 Markdown 写大纲，实时生成思维导图。纯静态网页，无需构建、无后端，数据只保存在你的浏览器中。

在线地址：<https://hankeyi1206.github.io/mindmap-studio/>

## 功能

- **大纲编辑 + 实时预览**：左侧 Markdown 大纲（带行号，Tab / Shift+Tab 缩进），右侧导图约 300 ms 防抖实时刷新；手机端以「大纲 / 导图」标签切换。
- **模板**：读书笔记、考研知识点、项目规划、会议纪要（均为三级大纲），选择后新建一篇导图。
- **导出**：SVG（矢量）、PNG（2 倍清晰度、白底）。导出时会内联样式并固定使用浅色配色。
- **分享**：把大纲用 lz-string 压缩进链接的 `#md=` 部分，复制即可分享；打开链接时自动导入为一篇新导图。
- **预览控制**：适应窗口、展开全部、折叠（保留一级分支）、放大 / 缩小；滚轮 / 双指缩放、拖动平移；点击节点圆点折叠单个分支。
- **自动保存与「我的导图」**：自动保存到 localStorage，下次打开恢复；最多保存 20 篇（超出时移除最早修改的一篇），可打开、重命名、删除。标题默认取第一个标题行。
- **浅色 / 深色主题**：默认跟随系统，可手动切换并记住。
- **关于**：第三方开源软件的版权与许可声明。
- **AI 生成**：已接入，经 Cloudflare Worker（mindmap-ai）中转智谱 GLM，先用 GLM-5.3-Flash，失败自动切 GLM-4.7-Flash。

## 目录结构

```
mindmap-studio/
├── index.html          页面结构、第三方脚本（固定版本 + SRI）
├── css/app.css         样式（浅色 / 深色、手机适配）
├── js/main.js          入口：组装各模块、菜单、对话框、主题、视图切换
├── js/editor.js        大纲编辑器（行号、Tab 缩进）
├── js/render.js        markmap 渲染、适应窗口、展开 / 折叠、缩放
├── js/storage.js       localStorage：多文档、当前文档、主题
├── js/export.js        导出 SVG / PNG
├── js/share.js         分享链接编码 / 解码、复制到剪贴板
├── js/templates.js     内置模板与欢迎文档
├── js/ai.js            AI 生成（调用 Worker 中转）
├── .nojekyll           让 GitHub Pages 原样发布
├── LICENSE             MIT
└── README.md
```

第三方库通过 jsDelivr 加载（固定版本）：

| 库 | 版本 | 许可证 |
| --- | --- | --- |
| d3 | 7.9.2 | ISC |
| markmap-view | 0.18.13 | MIT |
| markmap-lib | 0.18.13 | MIT |
| lz-string | 1.5.0 | MIT |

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

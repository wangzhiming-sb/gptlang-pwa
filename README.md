# 龙语生成器 · 手机版（PWA）

把 [com-in/GPTLangGenerator](https://github.com/com-in/GPTLangGenerator) 的两段提示词搬进一个可以「添加到主屏幕」的网页 App。
专为 iPhone（Safari）设计，不需要 Mac、Xcode、开发者账号或 App Store 上架。

## 功能

- **回复模式**：输入对方的消息，生成一条「龙语」回复
- **翻译模式**：把你自己的话以原作者口吻改写成龙语（不回复原文）
- **流式输出**：边生成边显示 Markdown（加粗、列表、表格、引用、代码块）
- **复制结果**、停止生成
- 设置：DeepSeek API Key、模型（`deepseek-chat` / `deepseek-reasoner`）、API Base URL（高级）
- API Key 只保存在本机浏览器的 `localStorage`，只发送给你填写的 API 地址（默认 `https://api.deepseek.com`）
- 无第三方脚本或统计：`marked`、`DOMPurify` 都已放在本地 `vendor/`，页面外壳由 Service Worker 缓存

## 文件

| 文件 | 说明 |
|---|---|
| `index.html` / `styles.css` / `app.js` | 界面与交互 |
| `core.js` | 纯逻辑：请求体、max_tokens、Base URL 规范化（可用 Node 测试） |
| `prompts.js` | 从原项目 `main.py` 原样提取的 `SYSTEM_PROMPT` / `TRANSLATE_PROMPT` |
| `sw.js` / `manifest.webmanifest` / `icons/` | PWA 外壳、图标 |
| `vendor/marked.min.js` | marked v18.4.5（MIT） |
| `vendor/purify.min.js` | DOMPurify 3.5.2（Apache-2.0 / MPL-2.0） |

提示词和产品概念来自 [com-in/GPTLangGenerator](https://github.com/com-in/GPTLangGenerator)（MIT，Copyright (c) 2026 Ctoy）；完整的 MIT 许可证见 `LICENSE`。

## 部署到 GitHub Pages

1. 新建一个 **public** 仓库，例如 `gptlang-pwa`
2. 把本目录里的所有文件（保持 `vendor/`、`icons/` 子目录）上传到仓库根目录
3. 仓库 **Settings → Pages**：Source 选 **Deploy from a branch**，Branch 选 **main**，目录选 **/ (root)**，Save
4. 等 1–3 分钟，访问：
   - `https://<你的用户名>.github.io/gptlang-pwa/`
   - 例如：`https://wangzhiming-sb.github.io/gptlang-pwa/`
5. **iPhone Safari** 打开这个网址 → 点分享按钮 → **添加到主屏幕** → 从主屏幕图标打开

> GitHub Pages 在国内网络下有时不稳；首次加载需要能打开页面。之后界面外壳会被 service worker 缓存，且 DeepSeek API（`api.deepseek.com`）国内可以直连。
> 原「中证500策略」里的 `gh-proxy` 是给 `raw.githubusercontent.com` 用的镜像，不是 Git 的 push 镜像，也不适合用来托管这个 PWA；如果 Pages 一直打不开，可以把同一套静态文件放到 Cloudflare Pages / 其他 HTTPS 托管上。

## 在手机上首次使用

1. 点右上角 **⚙ 设置**
2. 粘贴 DeepSeek API Key（在 <https://platform.deepseek.com/api_keys> 获取）
3. 模型保持 `deepseek-chat` 即可
4. 保存后回到主界面，输入内容 → **生成龙语**

调用会消耗 DeepSeek 账户余额。两段提示词合计约 4,150 字符，每次请求都会带上；`deepseek-chat` 很便宜，`deepseek-reasoner` 更慢、更贵。

## 注意与限制

- **必须联网**：本 App 不包含模型，只调用 DeepSeek API；不是在手机上离线推理
- **API Key 明文存在 Safari 的本地存储里**（和原项目存 `config.json` 性质相同）；不要在公共设备上使用，清除 Safari 网站数据 / 卸载主屏幕 App 后需要重新填写
- 生成期间切到后台，iOS 可能暂停网络请求；回到前台如果失败，请重新生成
- 需要较新的 iOS（支持 `fetch` 流式读取、`AbortController`、Service Worker；近几年的 iPhone 都可以）
- 主题跟随系统深浅色
- 修改文件后发布更新时，记得把 `sw.js` 顶部的 `VERSION` 加一并刷新缓存

## 本地预览 / 测试

```bash
cd gptlang-pwa
python -m http.server 8000
# 浏览器打开 http://localhost:8000/
```

Node 测试（纯逻辑）：

```bash
node tests/core.test.mjs
```

结构上这只是一个静态网站，没有构建步骤、没有后端、没有数据库。

# DeepSeek 默认搜索

> 把浏览器地址栏变成 DeepSeek 提问框：输入问题回车，自动打开 `chat.deepseek.com`、把问题填入输入框并发送，随后地址栏变成 `https://chat.deepseek.com/a/chat/s/<uuid>` 这样的会话链接。

一个开箱即用的 **Chrome / Edge / 狐猴浏览器** 扩展（Manifest V3），把 DeepSeek 网页版（免费）变成你的默认搜索引擎。

- 无需 API Key，用的是 DeepSeek 网页版免费对话
- 不收集、不上传任何数据，只在 `chat.deepseek.com` 页面内运行
- 已在安卓电视盒子狐猴浏览器（Chromium 110）实测通过；桌面 Chrome / Edge 基于同一套 Chromium 扩展机制，按下方教程安装即可

---

## 目录

- [功能特性](#功能特性)
- [工作原理](#工作原理)
- [安装教程](#安装教程)
  - [桌面 Chrome / Edge（Windows、macOS、Linux）](#桌面-chrome--edgewindowsmacoslinux)
  - [狐猴浏览器（安卓 / 电视盒子）](#狐猴浏览器安卓--电视盒子)
- [设置为默认搜索引擎](#设置为默认搜索引擎)
  - [Chrome / Edge 桌面](#chrome--edge-桌面)
  - [不修改默认搜索的临时用法](#不修改默认搜索的临时用法)
- [使用与验证](#使用与验证)
- [常见问题（FAQ）](#常见问题faq)
- [隐私说明](#隐私说明)
- [技术细节](#技术细节)
- [开发者指南](#开发者指南)
- [更新日志](#更新日志)
- [License](#license)

---

## 功能特性

| 功能 | 说明 |
|---|---|
| 地址栏直接提问 | 在地址栏输入问题回车，自动发送给 DeepSeek |
| 自动生成会话链接 | 发送后地址栏变为 `chat.deepseek.com/a/chat/s/<uuid>`，也就是 DeepSeek 的会话分享格式 |
| 可设为默认搜索 | 添加自定义搜索引擎后设为默认，或输入 `ds` + `Tab` 临时使用 |
| 未登录自动补发 | 未登录时先把问题暂存（10 分钟有效），登录后自动补发一次 |
| 不依赖任何服务端 | 纯前端 content script，不请求第三方接口 |
| 抗改版兜底 | 输入框、发送按钮均有多重选择器，找不到时降级提示手动发送 |

## 工作原理

很多人第一次尝试时只做一半：DeepSeek 网页版**原生支持**用 URL 参数预填问题，但它**不会自动发送**。本扩展补上了「发送」这一步。

1. **搜索引擎模板**：在浏览器里添加一个搜索引擎，网址为

   ```
   https://chat.deepseek.com/?q=%s
   ```

   `%s` 会被替换成你输入的问题。
2. **DeepSeek 预填**：打开带 `?q=` 的页面后，DeepSeek 自己会把问题填进输入框（但它不会发送，还会把地址栏里的 `?q=` 清掉）。
3. **扩展发送**：扩展在页面加载完成后读取原始问题（用 Navigation Timing 记录，避免被 DeepSeek 清掉），确认输入框内容，然后**点击输入框旁的发送按钮**完成提问。

### 为什么是「点击按钮」而不是模拟回车？

实测（2026 版 DeepSeek 网页端）**模拟键盘回车事件不会触发发送**，页面只响应用户手动按键或真实点击。因此扩展直接点击发送按钮（`div.ds-button--circle` 圆形主按钮），兼容性最好。

## 安装教程

### 桌面 Chrome / Edge（Windows、macOS、Linux）

1. **下载源码**：在本仓库页面点 `Code` → `Download ZIP`，或从 Releases 下载 zip。
2. **解压**：解压后找到**直接包含 `manifest.json`** 的文件夹。
   - 从 GitHub `Code → Download ZIP` 下载的源码包，解压后是 `deepseek-default-search-main/`；
   - 从 Releases 下载的 zip，解压后是 `deepseek-search/`；
   - 如果多套了一层目录，进入直到看见 `manifest.json` 那一层为准。
3. **打开扩展管理页**：
   - Chrome：地址栏输入 `chrome://extensions/`
   - Edge：地址栏输入 `edge://extensions/`
4. **开启开发者模式**：Chrome 点右上角「开发者模式」开关；Edge 点左侧「开发人员模式」。
5. **加载扩展**：点「加载已解压的扩展程序」（Edge 是「加载解压缩的扩展」），选择第 2 步的文件夹。
6. **确认安装成功**：列表中出现「DeepSeek 默认搜索」，且开关为蓝色（启用）。

> ⚠️ 不要直接把 `.crx` 拖进 Chrome —— Chrome 会拦截商店外扩展。请使用上面的「加载已解压」方式。

> 每次启动浏览器可能会提示「请停用以开发者模式运行的扩展程序」，点「保留」即可，这是开发者模式的正常提示。

### 狐猴浏览器（安卓 / 电视盒子）

狐猴浏览器等支持 Chrome 扩展的 Android 浏览器可以直接安装 CRX：

1. 自行打包一个 CRX（本仓库不提供签名私钥，打包方法见[开发者指南](#开发者指南)），或使用你信任的构建产物。
2. 把 `.crx` 文件传到手机/电视的 `Download/` 目录。
3. 打开浏览器，访问 `chrome://extensions`，点「**加载 CRX/ZIP**」。
4. 选择文件管理器 → 进入 `Download/` → 选中 `.crx` → 安装。
5. **安装后不会自动启用**：找到「DeepSeek 默认搜索」，点右侧开关打开；若弹出「需要更多权限」，点「确定」。
6. 刷新或重新打开 `chat.deepseek.com` 页面，扩展即生效。

## 设置为默认搜索引擎

### Chrome / Edge 桌面

1. 地址栏输入设置页：
   - Chrome：`chrome://settings/searchEngines`
   - Edge：`edge://settings/searchEngines`
2. 找到「**网站搜索** / 「管理搜索引擎」区域，点「**添加**」。
3. 填写：
   - **名称**：`DeepSeek`
   - **快捷字词**：`ds`（可留空，但建议填，方便临时调用）
   - **网址**：`https://chat.deepseek.com/?q=%s`
4. 保存后，在列表中找到刚添加的 DeepSeek，点右侧「⋮」→「**设为默认**」。

完成后，在地址栏输入问题、回车，就会直接向 DeepSeek 提问。

### 不修改默认搜索的临时用法

不想改动默认搜索引擎时，可以在地址栏：

1. 输入 `ds`
2. 按 `Tab`（或空格）
3. 输入问题，回车

同样会触发 DeepSeek 提问。

## 使用与验证

**验证步骤**：

1. 在地址栏输入 `ds` + `Tab` + `你好，测试一下` + 回车。
2. 预期现象：
   - 打开 `chat.deepseek.com`，问题被填入输入框；
   - 约 1 秒内自动发送，出现用户消息和 AI 回复；
   - 地址栏变成 `https://chat.deepseek.com/a/chat/s/<一串 UUID>`。

**首次使用请先登录** `chat.deepseek.com`（免费账号即可）。如果没登录就搜索，扩展会把问题暂存 10 分钟，登录后自动补发。

## 常见问题（FAQ）

| 现象 | 原因与处理 |
|---|---|
| 问题被填入输入框，但没有自动发送 | 确认扩展已启用；如果 DeepSeek 页面改版导致按钮选择器失效，见「开发者指南」更新选择器 |
| 页面提示「请先登录 DeepSeek」 | 先在浏览器里登录 `chat.deepseek.com`，然后重新搜索；扩展会自动补发上一次的问题 |
| 地址栏没有变成会话链接 | 稍等 1~2 秒；若输入框仍有文字，手动按一次回车发送 |
| 提示「无法加载清单 / Manifest file is missing」 | 加载的目录层级不对，应选择**直接包含 `manifest.json`** 的文件夹 |
| 每次启动 Chrome 都提示停用开发者模式扩展 | 正常现象，点「保留」即可 |
| 搜索后打开了 DeepSeek 首页但没有发送 | 检查地址栏是否被其他扩展/脚本改写；或在 `chrome://extensions` 里点该扩展的「重新加载」 |
| 想用回车发送的其他 AI 网站 | 本扩展只针对 DeepSeek，其他站点需自行适配选择器 |
| 扩展会影响正常打开 DeepSeek 吗 | 不会。只有 URL 带 `?q=` 参数时才会触发自动发送 |

## 隐私说明

- 扩展**不收集、不传输**任何数据：没有埋点、没有远程请求、没有后台网络通信。
- 权限只有 `storage`（用于未登录时暂存问题）和 `https://chat.deepseek.com/*`（只在该域名注入脚本）。
- 所有逻辑都在本地页面内运行，问题内容只提交给你自己登录的 DeepSeek 网页端。
- 本仓库不包含任何签名私钥、API Key 或个人账号信息。

## 技术细节

- **Manifest V3**，content script 在 `document_idle` 注入。
- 输入框定位：优先 `textarea#chat-input`、`textarea[placeholder*="给 DeepSeek 发送消息"]`，兜底任意可见 `textarea` / `contenteditable`。
- 发送按钮定位：优先 `div.ds-button--circle`（DeepSeek 的发送按钮），按与输入框的几何距离排序取最近的可见且未禁用按钮。
- 原始问题读取：`location.search` 优先，回退 `performance.getEntriesByType('navigation')[0].name`（DeepSeek 会把地址栏参数清掉，但 Navigation Timing 记录不会变）。
- 填入方式：`HTMLTextAreaElement.prototype.value` 原生 setter + `input`/`change` 事件，兼容 React 受控组件。

## 开发者指南

### 项目结构

```
deepseek-search/
├── manifest.json     # 扩展清单（MV3）
├── content.js        # 核心逻辑：读 ?q=、填入、点击发送、未登录暂存
├── popup.html        # 点击扩展图标的说明页
├── icons/            # 16/32/48/128 图标
├── README.md
└── LICENSE
```

### 自行打包 CRX

```bash
# 首次打包会生成私钥 deepseek-search.pem（请妥善保管，勿提交到仓库）
google-chrome --pack-extension=deepseek-search --no-sandbox --headless=new --disable-gpu

# 之后用同一私钥重新打包（保持扩展 ID 不变）
google-chrome --pack-extension=deepseek-search --pack-extension-key=deepseek-search.pem \
  --no-sandbox --headless=new --disable-gpu
```

> ⚠️ `*.pem` 私钥决定扩展 ID，泄露后他人可签发同 ID 扩展。仓库已在 `.gitignore` 中排除。

### 如何更新选择器（DeepSeek 改版时）

编辑 `content.js`：

- `INPUT_SELECTORS`：输入框选择器列表
- `SEND_SELECTORS`：发送按钮选择器列表
- `findSendButton()`：按钮定位的几何判断（与输入框距离）

修改后到 `chrome://extensions` 点击扩展的「重新加载」，刷新 DeepSeek 页面即可。

## 更新日志

### v1.0.0（2026-12-08）

- 首个版本：地址栏 `?q=` 自动填入并点击发送、未登录暂存补发、popup 使用说明。
- 实测环境：小米电视盒子狐猴浏览器（Chromium 110）端到端通过（自动填入、点击发送、生成会话链接）。

## License

[MIT](LICENSE) © 2026 forcode2046

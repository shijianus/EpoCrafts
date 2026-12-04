# 深矿小队 · 绿宝石远征 — 本地部署版

对照线上站点 https://deep-delvers-2d-kit.lauraevuh.chatgpt.site/ 完整拉取并本地部署。

## 目录结构

```
deep-delvers-site/
├── mirror/                  # 线上站点完整镜像（322 个文件, 5.2MB）
│   ├── index.html           # 首页 (路由 /)
│   ├── play/index.html      # 游戏页 (路由 /play)
│   ├── guide/  rules/       # 图鉴 / 规则页
│   ├── _next/static/...     # 全部 JS/CSS chunks
│   ├── assets/minecraft/... # 全部游戏素材（201 png / 62 json / 24 ogg / tga 等）
│   └── downloads/           # 源码包 deep-delvers-source.zip + acceptance.json
├── source/                  # 官方源码包解压（501 文件，Next.js 16 应用 + 纯 JS 游戏引擎）
├── server.mjs               # 本地服务器：静态镜像 + 真实游戏 API（node:sqlite 模拟 D1）
├── crawl.mjs                # 镜像抓取脚本
├── validate-assets.mjs      # 素材校验脚本（全部 URL 必须 200）
├── gameplay-test.mjs        # 玩法端到端测试（16 项断言）
├── comparison-report.txt    # 与线上站点逐字节对比报告
└── delvers-local.db         # 本地游戏数据库（自动创建）
```

## 启动

```bash
cd deep-delvers-site
node server.mjs          # 默认 http://localhost:8080
# 自定义端口: PORT=3000 node server.mjs
```

- 首页: http://localhost:8080/
- **游戏入口: http://localhost:8080/play**
- API: http://localhost:8080/api/game?room=world（真实引擎，服务器裁权）

## 校验

```bash
node validate-assets.mjs   # 327 个 URL 全部 200
node gameplay-test.mjs     # 16/16 PASS（加入/挖矿/TNT/火把/合成/交易/幂等重试/跨域拦截）
```

## 说明

- 玩法为服务器裁权架构：前端只发动作到 `/api/game`，本地用官方 `source/game/http.mjs` + `engine.mjs`
  跑真实引擎，`node:sqlite` 提供 D1 兼容存储（表结构见 `source/drizzle/0000_melted_sentry.sql`）。
- 房间数据存在 `delvers-local.db`，重启不丢；删掉该文件即重置。
- 镜像与线上逐字节一致（见 comparison-report.txt；4 个 HTML 页唯一的差异是 Cloudflare
  每次响应注入的随机挑战 token）。

## 浏览器实测（headless Chrome + CDP）

```bash
# 另开一个终端跑 headless Chrome:
chrome.exe --headless=new --no-sandbox --remote-debugging-port=9222 --user-data-dir=tmp/chrome-profile about:blank
node cdp-play2.mjs      # 完整游玩: 加载/加入/点击挖矿/背包/练习, 截图到 shots/
node cdp-coldstart.mjs  # 冷启动: 全新房间 ?room=xxx, 清 storage, 走完整加入+挖矿流程
```

实测结论：0 控制台错误 / 0 异常 / 0 失败请求；134+ 张素材图片全部渲染；真实点击矿脉格子
挖矿、TNT 爆炸扣款、蜘蛛网禁锢、背包/合成/市场均正常（截图见 `shots/`）。

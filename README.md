# EpoCrafts · 深矿小队

![深矿小队主页与矿区预览](./public/assets/repository/deep-delvers-home.png)

> 一个可以在浏览器中游玩的 Minecraft 风格合作采矿远征。玩家从营地出发，逐格开采、管理装备、发现遗迹，最后把一座连续的矿区交给下一位探险者。

[![版本](https://img.shields.io/badge/version-2.7.1-6d8f52.svg)](game/release.mjs)
[![Node.js](https://img.shields.io/badge/node-%3E%3D22.13-417e38.svg)](https://nodejs.org/)
[![License](https://img.shields.io/badge/license-MIT-4c6b4f.svg)](LICENSE)
[![在线体验](https://img.shields.io/badge/play-online-9b7b4d.svg)](https://deep-delvers-minecraft-264.myteam-2246.chatgpt.site)

**EpoCrafts** 是仓库名，游戏在站内称为 **深矿小队（Deep Delvers）**。当前版本为 **v2.7.1「矿脉交响」**，包含完整的前端、Worker API、D1/Drizzle 数据层、游戏规则、测试、像素素材和声音资源。

## 关于项目

深矿小队把一次采矿远征拆成可读、可验证的步骤：选择矿区、观察风险、安排工具和火把、带回材料，再决定是否继续深入。地图由所有玩家共享，末影珍珠会把新的区域公开给整支队伍；失败、重试和刷新都由服务端状态保护，避免重复扣除或重复领奖。

项目的重点是三件事：让探索过程有节奏，让规则能被玩家理解，让每次发布都留有可复查的证据。完整的项目背景、设计原则、技术边界和素材说明见 [About 项目说明](docs/ABOUT.md)。

## 在线体验与版本状态

| 项目 | 当前值 |
| --- | --- |
| 在线体验 | [deep-delvers-minecraft-264.myteam-2246.chatgpt.site](https://deep-delvers-minecraft-264.myteam-2246.chatgpt.site) |
| 应用版本 | `2.7.1` · 矿脉交响 |
| 玩法版本 | `2.7.1` |
| 存档 schema | `10` |
| 公共矿局 | `v271-public` |
| 建议运行环境 | Node.js `22.13+`、npm、Python 3 |

在线体验使用独立的远端矿局数据库；本地运行会创建自己的数据库，不会读取线上玩家存档。版本细节和实际验收范围见 [tests/ACCEPTANCE.md](tests/ACCEPTANCE.md) 与 [版本记录页面](app/versions/page.tsx)。

## 游戏画面

| 连续矿区与铁路 | 背包、合成与快捷栏 | 末地远征 |
| --- | --- | --- |
| ![连续矿区与铁路](./public/assets/release-v264/mineshaft.jpg) | ![背包与工作台](./public/assets/release-v264/inventory.jpg) | ![末地远征](./public/assets/release-v264/end.jpg) |

主页截图来自当前 v2.7.1 在线体验。下方的游戏内截图取自仓库已有的 v2.6.4 场景记录，用于展示矿区、背包和末地的视觉方向；更多结构、晶洞、珍珠发现和移动端画面见 [public/assets/release-v264](public/assets/release-v264/)。运行当前版本后，也可以在 [素材图鉴](https://deep-delvers-minecraft-264.myteam-2246.chatgpt.site/atlas)、[声景剧场](https://deep-delvers-minecraft-264.myteam-2246.chatgpt.site/music) 和 [版本记录](https://deep-delvers-minecraft-264.myteam-2246.chatgpt.site/versions) 中查看完整体验。

## 主要内容

- **连续共享矿区**：主世界、下界与末地由共享状态连接；新的发现对房间内的玩家保持一致。
- **逐步学习**：配方、工具和维度能力随发现解锁，第一次远征可以从木镐和火把开始。
- **有来源的补给**：普通方块可回收为分层材料券，再兑换当前深度允许的工具；材料来源不会被运输或合成凭空升级。
- **风险可读**：火把、岩浆、TNT、怪物和首领都在界面中给出清楚反馈，实际扣除与结算由服务端规则执行。
- **完整声景**：20 类区域配合固定主题音乐，包含 51 首随包配乐、环境声与动作声；来源清单保存在 [public/assets/soundtrack](public/assets/soundtrack/)。
- **可访问的界面**：键盘焦点、跳过导航、响应式布局、减少动态效果偏好和移动端避让都属于正式界面的一部分。

## 从仓库根目录运行

```bash
npm ci
npm run setup:local
npm start -- --port 4173
```

然后打开 <http://127.0.0.1:4173/play>。`setup:local` 会构建应用、准备下载资料并初始化本地 D1 迁移。Windows PowerShell 如果无法直接执行 `npm`，可以把命令中的 `npm` 换成 `npm.cmd`。

开发模式可以使用：

```bash
npm run dev
```

完整源码下载页会随应用提供。部署到自己的站点时，需要为目标环境配置独立的 D1 绑定；仓库中的 `.openai/hosting.json` 只对应已有的 Sites 工程，不能作为新站点的绑定凭据。

## 常用命令

| 命令 | 用途 |
| --- | --- |
| `npm run dev` | 启动开发服务器 |
| `npm run build` | 生成生产构建 |
| `npm start` | 使用本地持久化状态启动生产构建 |
| `npm run lint` | 检查 TypeScript、React 与样式代码 |
| `npm test` | 运行 Node 原生回归测试 |
| `npm run test:report` | 运行测试并生成验收报告 |
| `npm run balance:report` | 生成 v2.7.1 经济验证报告 |
| `npm run package:source` | 在报告和输入快照一致时封装源码 ZIP |

修改玩法规则、经济模型、存档或发布资料后，请至少运行：

```bash
npm run lint
npm test
npm run test:report
npm run build
```

经济验证的口径见 [docs/balance-v271-protocol.md](docs/balance-v271-protocol.md)，当前结果见 [docs/balance-v271-results.md](docs/balance-v271-results.md)。完整的浏览器操作范围、证据边界与历史版本说明见 [tests/ACCEPTANCE.md](tests/ACCEPTANCE.md)。

## 仓库结构

```text
app/          Next/Vinext 页面、API 路由与全局样式
components/   游戏界面、音频播放器与站点组件
game/         规则引擎、经济、世界、存档与发布版本
worker/       Cloudflare Worker 入口
db/ drizzle/  数据表、迁移与 Drizzle 配置
public/       像素纹理、实体、声音、截图与公开下载资料
scripts/      本地环境、测试、经济模拟、封包与部署辅助
tests/        回归测试、浏览器记录、报告与验收说明
docs/         项目说明、经济验证协议与历史 README
archives/     可校验的历史发布封存
```

## 文档入口

- [About 项目说明](docs/ABOUT.md)：项目目标、设计原则、技术边界、素材与维护方式。
- [游戏契约](GAME_CONTRACT.md)：面向实现和验收的游戏状态、交互与服务端约束。
- [游戏规则](game/RULES.md)：探索、风险、工具、运输和结算规则。
- [经济验证协议](docs/balance-v271-protocol.md)：采样、指标、成本和报告解释。
- [验收说明](tests/ACCEPTANCE.md)：本版实际验证范围与证据边界。
- [历史发布 README](docs/README-HISTORY.md)：早期版本的完整发布记录和迁移说明。
- [音频来源](public/assets/soundtrack/CREDITS.md)：配乐、环境声和授权信息。
- [像素素材来源](public/assets/minecraft/SOURCES.md)：纹理、模型和上游许可信息。

## 参与开发

欢迎提交问题、修复和文档改进。开始前请阅读 [CONTRIBUTING.md](CONTRIBUTING.md)，并在改动后附上对应的验证命令和结果。涉及素材、音乐或模型的变更，请同时更新来源记录和许可证说明。

## 许可与署名

本项目的游戏代码和文档使用 [MIT License](LICENSE)。Minecraft 原始纹理、实体模型、动画与相关声音资源由 Mojang AB 提供，继续受上游许可证与 Minecraft EULA 约束，不因本仓库的 MIT 许可而改变。项目不是 Mojang 或 Microsoft 的官方产品，也未获得其认可或关联。

## 联系方式

请使用 [GitHub Issues](https://github.com/shijianus/EpoCrafts/issues) 报告可复现的问题，提交时附上版本、运行环境、复现步骤和相关日志。安全问题请不要公开发布完整利用细节，先通过仓库维护者可见的方式联系。

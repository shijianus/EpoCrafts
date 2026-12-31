# EpoCrafts · 深矿小队

**V3.0.1《从矿洞到文明》**：共同采矿，也能种田、伐木、建营地、钓鱼、加工、修工具、运物资，为队友准备下一次远征。

保留 10×10 共享地下矿区、点击节奏、铁路、交易、遗迹与三个维度，新增 8×6 共享地表营地。无需固定职业，所有人都能建设、生产和探索。

![共享营地实机画面](tests/camp-v301-desktop.png)

- 顶栏「地表营地 → 物资」领取有限起步材料，原木加工木板，建工作台与公共仓库。
- 水源和营灯影响农作成熟时间；橡树提供木材、树苗与钓鱼纤维。
- 熔炉消耗真实材料和燃料，漏斗连接邻近熔炉与仓库，成品自动入库。
- 铁砧修补原有镐子并保留附魔，面包和烤鱼提供有限次数远征减伤。
- **开采十格或十点有效贡献，满足任一条件即可取得新局结算资格。** 成熟收成、生产、公共设施使用、补给、货运、战斗和探索都能计入贡献。
- 玩家矿车接通现行自铺铁轨，下界耗尽后免费应急开路，不再因缺第三矿区卡住主线。
- 村民有限交换、公共委托、猪布林交易和烈焰粉，为资源与远征增加选择。

完整操作、规则与实际实现范围见 [V3.0.1 说明](docs/V3.0.1.md)。历史资料保存在 [V2.8.3 README](docs/README-v2.8.3.md) 与 [版本记录](game/release.mjs)。

## 运行

需要 Node.js 22.13+、npm、Python 3.11+。

```bash
npm ci
npm run setup:local
npm start -- --port 4173
```

打开 <http://127.0.0.1:4173/play?room=v301-public>。Windows PowerShell 可用 `npm.cmd`。开发模式运行 `npm run dev`。本地数据库与旧线上站点隔离；启动本地或创建 GitHub Release 不会自动部署旧线上地址。

新自定义房间也启用 V3.0.1 营地；历史房间、明确旧房间链接与已结算记录保留原约定。营地目前随本局结束归档，长期世界、完整红石与畜牧尚未实现。

## 验证与封包

```bash
npm test
npm run test:report
npm run build
npm run lint
```

实际结果和边界见 [验证报告](tests/validation-v301.json) 与 [浏览器记录](tests/browser-v301-report.json)。全仓静态检查有开发前已存在的 127 个错误，本版与原基线核对，不把失败结果标记为通过。历史经济大样本不能替代新增营地的收益分布验证。

`npm run package:source` 在测试快照、当前浏览器记录和验证指纹一致时生成可重建源码 ZIP。新包包含游戏原始码、素材、迁移、测试与历史证据；不包含本机凭证、玩家数据库、依赖和构建快取。

## 已先完成的备份

开发前现况 commit [`4839d8b`](https://github.com/shijianus/EpoCrafts/commit/4839d8b3376a7dc5c59573335e1313aa9d4eede2)，[完整备份 Release](https://github.com/shijianus/EpoCrafts/releases/tag/v2.8.3-backup-before-v3.0.1)。包含源码 ZIP、十一份原有历史 ZIP 的无损资料库、还原工具及逐文件 SHA-256，保存当时未提交的测试修正。先完成公开备份，再整合 V3.0.1 新分支。

## 项目资料

`app/` 页面、`components/` 介面、`game/` 规则、`worker/` 服务入口、`db/` 和 `drizzle/` 数据层、`tests/` 回归与证据、`docs/` 说明、`public/assets/` 素材。

- [项目说明](docs/ABOUT.md)、[游戏规则](game/RULES.md)、[贡献说明](CONTRIBUTING.md)
- [素材来源](public/assets/minecraft/SOURCES.md)、[音频来源](public/assets/soundtrack/CREDITS.md)

代码和文档沿用 [MIT License](LICENSE)。用户提供的既有音乐、Minecraft 素材与模型保留原始权利及署名。本项目非 Mojang 或 Microsoft 官方产品。新增营地符号使用平台字符显示，未冒充原版纹理，也未新增下载音乐。

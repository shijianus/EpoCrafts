# EpoCrafts

《深矿小队 · 矿脉交响》是一个多人网页挖矿游戏。当前维护版本是 **v2.7.1**，游戏规则由服务端执行，矿局数据保存在 D1。

| 路径 | 内容 |
| --- | --- |
| [deep-delvers-v2.7.1/source](deep-delvers-v2.7.1/source/) | 当前版前端、游戏服务、数据库迁移、素材和回归测试 |
| [deep-delvers-v2.7.1/original-release](deep-delvers-v2.7.1/original-release/) | 线上原始 v2.7.1 发布包的 Git LFS 分片与校验清单 |
| [deep-delvers-v2.7.1/local-verification.json](deep-delvers-v2.7.1/local-verification.json) | Windows 部署、素材校验、线上对照和浏览器玩法记录 |
| [deep-delvers-site](deep-delvers-site/) | v2.5.1 源码、旧站镜像及当时的测试记录 |
| [版本归档](archives/) | 完整标签链、各版记录、源码 ZIP 与 SHA‑256 清单 |

各版归档和附件由 [GitHub Releases](https://github.com/shijianus/EpoCrafts/releases) 提供。v2.6.3 的冻结发布归档随当前源码保存在 [public/release-archive/2.6.3](deep-delvers-v2.7.1/source/public/release-archive/2.6.3/)。

## 本地运行

安装 Node.js 22.13 或更新版本、npm、Python 3 和 Git LFS。以下命令适用于 Windows PowerShell。

```powershell
git clone https://github.com/shijianus/EpoCrafts.git
cd EpoCrafts
cd deep-delvers-v2.7.1/source
npm.cmd ci
npm.cmd run setup:local
npm.cmd start -- --port 4173
```

打开 [本地游戏](http://127.0.0.1:4173/play)。macOS 和 Linux 使用 `npm` 执行同样的命令。部署细节见 [当前版 README](deep-delvers-v2.7.1/source/README.md)。

## 还原线上原始 ZIP

在仓库根目录运行以下命令。还原脚本逐段校验长度和 SHA‑256，再核对拼接后的完整 ZIP。

```powershell
git lfs pull --include="deep-delvers-v2.7.1/original-release/*"
python deep-delvers-v2.7.1/tools/restore-original-release.py
```

## 分支与发布

- `main` 保存可构建的版本。日常改动在短期分支完成，合入前运行 `npm test`。
- 发布时运行 `npm run test:report` 与 `npm run setup:local`，并实际检查游戏入口。用版本标签标记完成验证的提交。
- 发布包、素材与历史归档带有字节校验记录。Git 保留这些文件的原始换行字节。依赖、构建产物、本机矿局存档和浏览器状态由本机生成。
- 代码和素材的许可分别见 [项目许可](deep-delvers-v2.7.1/source/LICENSE) 和 [素材署名](deep-delvers-v2.7.1/source/public/assets/licenses/ATTRIBUTION.md)。

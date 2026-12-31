import Link from 'next/link';
import type {Metadata} from 'next';
import {SiteHeader,SiteFooter} from '../../components/site/SiteShell';
import {MinecraftTexture} from '../../components/game/MinecraftVisuals';
import {APP_VERSION,RELEASE_NAME} from '../../lib/release';
import {SOUNDTRACK} from '../../lib/audio-catalogue';

export const metadata:Metadata={title:'完整源码与下载 · 深矿小队'};

export default function DownloadsPage(){return <div className="materials-home site-experience">
  <div className="home-grain" aria-hidden="true"/><SiteHeader/>
  <main className="site-route-main" id="main-content">
    <div className="site-page-intro">
      <p className="home-eyebrow">THE WHOLE EXPEDITION · v{APP_VERSION}</p>
      <h1>把矿区，<em>带回工作台。</em></h1>
      <p>同一套界面、规则、像素素材与完整声音。下载之后，继续创造你的远征。</p>
    </div>
    <section className="download-hero">
      <div className="download-visual" aria-hidden="true"><MinecraftTexture kind="enchant" size={128}/><span>DEEP<br/>DELVERS</span></div>
      <div>
        <span className="site-version-pill">v{APP_VERSION} · {RELEASE_NAME}</span><h2>完整工程源码</h2>
        <p>前端与服务器规则、数据库迁移、全部本地素材、{SOUNDTRACK.length} 首完整配乐、环境声、练习场景和运行文档，打包在同一个 ZIP 中。30 首用户提供的 C418《Volume Beta》原始 MP3 随包提供，完整的 v2.6.3 历史工程与记录也继续保留。</p>
        <a className="home-primary" href="/downloads/deep-delvers-source.zip" download>下载完整源码 ZIP</a>
        <p className="download-detail">适合本地运行、继续开发，或部署到你自己的环境。</p>
      </div>
    </section>
    <div className="download-resource-grid">
      <a href="/downloads/release.json" target="_blank" rel="noreferrer"><h3>文件与版本信息</h3><p>版本号、文件大小与源码包校验值。</p><span>查看发布清单</span></a>
      <a href="/downloads/acceptance.json" target="_blank" rel="noreferrer"><h3>自动化验证记录</h3><p>实际执行的检查及其结果；范围以报告说明为准。</p><span>查看验证报告</span></a>
      <a href="/downloads/balance.json" target="_blank" rel="noreferrer"><h3>经济验证范围</h3><p>原采矿政策保留历史样本。新版营地与分工另有回归验证，尚未重新标定完整收益分布。</p><span>查看验证边界</span></a>
      <a href="/downloads/shared-expedition-v271.json" target="_blank" rel="noreferrer"><h3>共享世界的完整账目</h3><p>建路者与后来者逐人记录真实成本和结算；这是顺序回放，不是并发压力测试。</p><span>查看团队回放</span></a>
      <a href="/assets/soundtrack/credits.json" target="_blank" rel="noreferrer"><h3>音乐与环境声来源</h3><p>51 首配乐的作者、时长和来源，包含本版嵌入的 30 首 C418 原曲。</p><span>查看音频清单</span></a>
      <a href="/assets/minecraft/SOURCES.md" target="_blank" rel="noreferrer"><h3>像素素材来源</h3><p>原有纹理、模型与逐文件来源说明。</p><span>查看素材记录</span></a>
    </div>
    <section className="site-info-panel" id="release-v263" aria-labelledby="release-v263-title">
      <p className="home-eyebrow">PRESERVED EXPEDITION · v2.6.3</p><h2 id="release-v263-title">v2.6.3，完整保留。</h2>
      <p>这次远征已有独立封存。后续界面继续更新，v2.6.3 的 579 个工程文件、随包配乐素材与当时的验证记录保持原样，可以随时下载、校验和本地运行。</p>
      <a className="home-primary" href="/downloads/v2.6.3/deep-delvers-source.zip" download>下载 v2.6.3 完整源码 ZIP</a>
      <p className="download-detail">55.17 MB · 与新站 v2.6.3 发布时的源码包逐字节一致</p>
      <div className="site-text-links">
        <a href="/release-archive/2.6.3/release.json" target="_blank" rel="noreferrer">历史发布清单</a>
        <a href="/release-archive/2.6.3/SHA256SUMS.txt" target="_blank" rel="noreferrer">SHA-256 校验值</a>
        <a href="/release-archive/2.6.3/acceptance.json" target="_blank" rel="noreferrer">原始自动化验证</a>
        <a href="/release-archive/2.6.3/browser-acceptance.json" target="_blank" rel="noreferrer">原始浏览器记录</a>
        <a href="/release-archive/2.6.3/publication.json" target="_blank" rel="noreferrer">新站发布与线上核验记录</a>
        <Link href="/versions#release-2-6-3">查看 v2.6.3 更新内容</Link>
      </div>
      <p className="site-context-note">历史源码可独立运行，不包含线上玩家存档。平台发布结果与浏览器核验结果分别记录，不把发布成功当作全部玩法已通过验证。</p>
    </section>
    <section className="site-info-panel">
      <h2>运行你的第一座矿区</h2><p>解压源码后，按 README 安装依赖并初始化本地世界：</p>
      <pre><code>npm ci{'\n'}npm run setup:local{'\n'}npm start</code></pre>
      <p>需要 Node.js 22.13 或更新版本，以及 Python 3。首次安装依赖需要联网；完整音乐和游戏素材已经随包提供。</p>
      <p className="site-context-note">源码包包含完整游戏与数据库迁移，本地运行使用独立数据库。更新现有站点沿用原绑定；部署到新站点则配置自己的站点与数据库。具体步骤及修改后验证流程见包内 README。</p>
    </section>
    <div className="site-text-links">
      <Link href="/versions">查看本次更新</Link>
      <a href="/downloads/browser-acceptance.json" target="_blank" rel="noreferrer">本版浏览器实测记录</a>
      <a href="/assets/soundtrack/c418-beta/manifest.json" target="_blank" rel="noreferrer">30 首原曲文件校验</a>
      <Link href="/music">试听完整配乐</Link><Link href="/guide">先试一场练习</Link>
    </div>
  </main><SiteFooter/>
</div>;}

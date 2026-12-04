import rules from '../../game/RULES.md?raw';
import { RULES_VERSION } from '../../game/config.mjs';
import {APP_VERSION,GAMEPLAY_VERSION} from '../../lib/release';
import {SiteHeader} from '../../components/site/SiteShell';
import './rules.css';

function inline(text:string) {
  return text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g).map((s,i) => s.startsWith('**') ? <strong key={i}>{s.slice(2,-2)}</strong> : s.startsWith('`') ? <code key={i}>{s.slice(1,-1)}</code> : s);
}

export default function RulesPage() {
  const lines = rules.split('\n'), blocks:React.ReactNode[] = [], toc:{id:string,title:string}[] = [];
  let i=0, section=0;
  while(i<lines.length) {
    const line=lines[i];
    if(!line.trim()){i++;continue;}
    const heading=line.match(/^(#{1,3})\s+(.+)$/);
    if(heading){
      const id=`rule-${++section}`, title=heading[2];
      if(heading[1].length<=2)toc.push({id,title});
      blocks.push(heading[1].length===1?<h1 key={i} id={id}>{title}</h1>:heading[1].length===2?<h2 key={i} id={id}>{title}</h2>:<h3 key={i} id={id}>{title}</h3>);i++;continue;
    }
    if(line.startsWith('|')&&/^\|[\s:|-]+\|$/.test(lines[i+1]||'')) {
      const cells=(value:string)=>value.trim().replace(/^\||\|$/g,'').split('|').map(v=>v.trim());
      const headers=cells(line), rows:string[][]=[];i+=2;
      while(i<lines.length&&lines[i].startsWith('|'))rows.push(cells(lines[i++]));
      blocks.push(<div className="rules-table" key={i}><table><thead><tr>{headers.map((x,j)=><th key={j}>{inline(x)}</th>)}</tr></thead><tbody>{rows.map((row,j)=><tr key={j}>{row.map((x,k)=><td key={k}>{inline(x)}</td>)}</tr>)}</tbody></table></div>);continue;
    }
    if(/^[-*]\s/.test(line)) {
      const entries:string[]=[];while(i<lines.length&&/^[-*]\s/.test(lines[i]))entries.push(lines[i++].slice(2));
      blocks.push(<ul key={i}>{entries.map((x,j)=><li key={j}>{inline(x)}</li>)}</ul>);continue;
    }
    if(/^\d+\.\s/.test(line)) {
      const entries:string[]=[];while(i<lines.length&&/^\d+\.\s/.test(lines[i]))entries.push(lines[i++].replace(/^\d+\.\s/,''));
      blocks.push(<ol key={i}>{entries.map((x,j)=><li key={j}>{inline(x)}</li>)}</ol>);continue;
    }
    if(line.startsWith('```')){const code:string[]=[];i++;while(i<lines.length&&!lines[i].startsWith('```'))code.push(lines[i++]);i++;blocks.push(<pre key={i}>{code.join('\n')}</pre>);continue;}
    if(line==='---'){blocks.push(<hr key={i++}/>);continue;}
    const text:string[]=[];
    while(i<lines.length&&lines[i].trim()&&!/^(#|\||[-*]\s|\d+\.\s|```|---)/.test(lines[i]))text.push(lines[i++]);
    if(!text.length)text.push(lines[i++]);
    blocks.push(<p key={i}>{inline(text.join(' '))}</p>);
  }
  return <div className="rules-page materials-home site-experience">
    <SiteHeader/>
    <main className="rules-layout"><aside><span className="rules-kicker">EXPEDITION FIELD GUIDE</span><h2>矿工手册</h2><p>应用 v{APP_VERSION}<br/>玩法规则 {GAMEPLAY_VERSION}<br/>规则修订 {RULES_VERSION}</p><nav aria-label="规则目录">{toc.map(t=><a href={`#${t.id}`} key={t.id}>{t.title}</a>)}</nav><a href="/downloads/acceptance.json">查看验证记录</a></aside><article><p className="rules-version-note">当前应用为 v{APP_VERSION}。V2.7.1 新矿局使用渐进配方、普通方块回收、分层地质与固定 1:1 钻石奖励规则。旧版本创建的矿局保留原有结算契约，历史档案会标记适用规则，不重算已经结算的记录。</p>{blocks}<footer><p>纹理与实体模型：Mojang 官方 Minecraft Bedrock Samples。原始资源 © Mojang AB；逐文件来源、原始许可及校验值随完整源码提供。</p><a href="/assets/minecraft/SOURCES.md">素材署名与许可</a><p>非 Mojang 或 Microsoft 官方产品。绿宝石为局内虚拟计分；钻石奖励为结算单位，实际兑换服务尚未接入。</p></footer></article></main>
  </div>;
}

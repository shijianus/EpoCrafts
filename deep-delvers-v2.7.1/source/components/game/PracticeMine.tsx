'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';
import Link from 'next/link';
import {useSearchParams} from 'next/navigation';
import {useAudio} from '../audio/SoundProvider';
import {setExpeditionScene} from '../../lib/audio-manager';
import {APP_VERSION,GAMEPLAY_VERSION} from '../../lib/release';
import {Modal} from './Overlays';
import {Sprite,label} from './Icons';
import {MinecraftEntity,MinecraftTexture} from './MinecraftVisuals';
import {MiningTileVisual,type MiningExplosion} from './MiningTileVisual';
import {CreeperFuse} from './CreeperFuse';
import {BatchCrafting} from './BatchCrafting';
import {WardenLock} from './WardenLock';
import {playMinecraftSound} from './MinecraftAudio';
import {RECIPES} from '../../game/config.mjs';
import {createWorld,join,act,view} from '../../game/engine.mjs';
import {StructureTour} from './StructureTour';
import {MechanicsPractice} from './MechanicsPractice';
import {miningCredit,explosionCharge} from '../../game/economy.mjs';
const PRACTICE_LAYER={dimension:'overworld',stratum:'shallow',generationVersion:7};

type Lesson='atlas'|'structures'|'inventory'|'portal'|'cargo'|'mine'|'torch'|'fluid'|'blast'|'regions'|'warden'|'craft';
type Stage='covered'|'cracking'|'ore'|'shattering'|'claimed';
const lessons:{id:Lesson,title:string}[]=[{id:'inventory',title:'背包与快捷栏'},{id:'portal',title:'搭门与点火'},{id:'cargo',title:'弯轨运输'},{id:'atlas',title:'原版素材'},{id:'structures',title:'特色结构'},{id:'mine',title:'开采与领取'},{id:'torch',title:'火把与 TNT'},{id:'fluid',title:'水与岩浆'},{id:'blast',title:'苦力怕引信'},{id:'regions',title:'珍珠与滚轮'},{id:'warden',title:'监守者封锁'},{id:'craft',title:'批量合成'}];
const cash=(v:number)=>(v/100).toFixed(2);
const blockKinds=['stone','dirt','sand','red_sand','terracotta','sandstone','deepslate','moss','dripstone','sculk','netherrack','endstone','tuff','copper_block','stone_bricks','calcite','smooth_basalt','amethyst_block','cobblestone','mossy_cobblestone'];
const itemKinds=['wood_pickaxe','stone_pickaxe','copper_pickaxe','iron_pickaxe','gold_pickaxe','diamond_pickaxe','netherite_pickaxe','quartz','nether_gold','ancient_debris','netherite_ingot','ender_eye','torch','bucket','flint','obsidian','rail','minecart','scope','shield','coal','iron','copper','gold','diamond','emerald','redstone','lapis','pearl'];
function soundIf(sound:boolean,kind:Parameters<typeof playMinecraftSound>[0]){if(sound)playMinecraftSound(kind);}

function TextureAtlas(){
 const [mob,setMob]=useState('creeper');
 return <div className="texture-atlas"><div className="atlas-intro"><div><h3>原版方块，成品道具，明确的已领取状态</h3><p>纹理、物品与实体来自 Mojang 官方 Minecraft Bedrock Samples，和正式矿局共用组件。原矿只在开采过程中短暂出现；最终留下原色的成品道具，悬停显示“已被拿走”。</p><a href="/assets/minecraft/SOURCES.md" target="_blank" rel="noreferrer">查看逐项来源与原始许可</a></div><div className="atlas-fluid-pair"><div><MinecraftTexture kind="water" size="100%" animated/><span>整格水流</span></div><div><MinecraftTexture kind="lava" size="100%" animated/><span>整格岩浆</span></div></div></div>
 <h4>普通方块：每个区域一种，新区完整填满</h4><div className="atlas-blocks">{blockKinds.map(kind=><div key={kind}><MinecraftTexture kind={kind} asBlock size={48}/><span>{label(kind)}</span></div>)}</div>
 <h4>开采过程中的矿石与最终产物</h4><div className="atlas-ore-transitions">{['iron','copper','gold','coal','redstone','lapis','diamond','emerald','amethyst','quartz','nether_gold','ancient_debris'].map(kind=><div key={kind}><MinecraftTexture kind={kind} asBlock size={38}/><span>碎裂后</span><MinecraftTexture kind={kind} size={32}/><b>{label(kind)}</b></div>)}</div>
 <h4>流体、部署物与特殊发现</h4><div className="atlas-blocks atlas-surfaces">{['water','lava','obsidian','web','tnt','portal','chest','bedrock'].map(kind=><div key={kind}><MinecraftTexture kind={kind} size={42} animated/><span>{kind==='chest'?'地图专属宝箱':kind==='bedrock'?'深层基岩':kind==='portal'?'传送门':label(kind)}</span></div>)}</div>
 <div className="atlas-bottom"><div><h4>工具和成品资源</h4><div className="atlas-items">{itemKinds.map(kind=><div key={kind}><Sprite item={kind} size={32}/><span>{label(kind)}</span></div>)}</div></div><div className="atlas-entity"><div className="atlas-entity-stage"><MinecraftEntity type={mob} width={200} height={200}/></div><label>实体模型<select value={mob} onChange={e=>setMob(e.target.value)}>{['creeper','zombie','skeleton','spider','enderman','warden','ghast','blaze','dragon','breeze','bogged'].map(kind=><option key={kind} value={kind}>{label(kind)}</option>)}</select></label><p>{mob==='creeper'?'挖掘可激活苦力怕引信：闪烁、膨胀后只爆炸一次，不占据矿格。':mob==='warden'?'幽匿噪声达到阈值后苏醒，整片矿区封锁；击杀后开放。':'常规怪物在个人首杀解锁等级后，按群系与结构出现。图鉴仅展示原版模型。'}</p></div></div></div>;
}

function LessonLayout({title,message,rule,children,actions,done,balance=3673}:{title:string,message:string,rule:string,children:ReactNode,actions?:ReactNode,done?:boolean,balance?:number}){
 return <div className="practice-layout"><div className="practice-scene"><div className="practice-scene-heading"><span>隔离操作练习 · 5×5</span><span><Sprite item="emerald" size={20}/><b>{cash(balance)}</b></span></div>{children}</div><aside className="practice-instructions"><span className="practice-label">动手试一次</span><h3>{title}</h3><p className="practice-live-message" role="status">{message}</p>{actions}<div className="practice-real-rule"><b>正式矿局的规则</b><p>{rule}</p></div>{done&&<p className="practice-complete">本项操作已完成。你可以重做，或切换上方其他练习。</p>}</aside></div>;
}
function Tile({i,material='stone',kind,dug=false,disabled=false,target=false,onClick,onStageChange,children,title,explosion,sound=false,obscured=false}:{i:number,material?:string,kind?:string,dug?:boolean,disabled?:boolean,target?:boolean,onClick?:()=>void,onStageChange?:(stage:Stage)=>void,children?:ReactNode,title?:string,explosion?:MiningExplosion,sound?:boolean,obscured?:boolean}){
 const text=title||(dug?(kind==='lava'?'岩浆':kind==='water'?'水':kind==='tnt'?'TNT 已触发 · 不可重复开采':kind==='web'?'蜘蛛网':!kind||kind==='empty'?'已挖空':label(kind)+' · 已被拿走'):'未挖'+label(material));
 return <button className={'practice-tile '+(dug?'open ':'')+(target?'target ':'')} aria-label={'练习格 '+(i%5+1)+','+(Math.floor(i/5)+1)+' · '+text} title={text} disabled={disabled} onClick={onClick}><MiningTileVisual material={material} dug={dug} resultKind={kind} onStageChange={onStageChange} explosion={explosion} sound={sound} obscured={obscured}/>{children}</button>;
}
function Grid({children}:{children:ReactNode}){return <div className="practice-grid" role="group" aria-label="完整填满的单一材质练习矿区">{children}</div>;}

function MineLesson({sound}:{sound:boolean}){
 const [kind,setKind]=useState('iron'),[dug,setDug]=useState(false),[done,setDone]=useState(false),[balance,setBalance]=useState(3673),[message,setMessage]=useState('选一种矿物，再点中央石头。观察裂缝、显矿、碎裂和最终成品。');
 const pending=useRef(false);const [revision,setRevision]=useState(0);
 function reset(next=kind){pending.current=false;setKind(next);setDug(false);setDone(false);setBalance(3673);setRevision(v=>v+1);setMessage('点击中央完整石头；开采后悬停在成品上，确认“已被拿走”。');}
 function dig(){if(dug)return;pending.current=true;setDug(true);soundIf(sound,'mine');}
 function stage(s:Stage){if(!pending.current)return;const messages:Record<Stage,string>={covered:'准备挥镐。',cracking:'第一步：普通石头出现原版裂缝。',ore:'第二步：隐藏的矿物从裂缝后显现。',shattering:'第三步：矿物碎裂，产物即将被领取。',claimed:'第四步：成品已被拿走，原色图标清晰保留。该格不能再次挖取；已挖空的空间仍能依法部署火把等工具。'};setMessage(messages[s]);if(s==='claimed'){pending.current=false;setDone(true);setBalance(3673+miningCredit(kind==='emerald'?4800:kind==='diamond'?1100:kind==='gold'?500:137,PRACTICE_LAYER));soundIf(sound,'success');}}
 return <LessonLayout title="开采完成后，一眼看清已领取" message={message} balance={balance} done={done} rule="铁、铜、金直接得到成品锭；煤炭、红石、青金石、钻石等留下相应成品图标。普通开奖池没有宝箱；藏宝图仅定位已发现特殊结构中的普通方块；有效持有人先挖目标时，才生成专属宝箱。" actions={<><label className="practice-control-label">练习矿物<select aria-label="练习矿物" value={kind} disabled={dug&&!done} onChange={e=>reset(e.target.value)}>{['iron','copper','gold','coal','redstone','lapis','diamond','emerald','amethyst','quartz','nether_gold','ancient_debris'].map(id=><option key={id} value={id}>{label(id)}</option>)}</select></label><button className="secondary full" onClick={()=>reset()}>重新演示开采</button></>}><Grid>{Array.from({length:25},(_,i)=><Tile key={revision+'-'+i} i={i} dug={i===12&&dug} kind={i===12?kind:undefined} target={i===12&&!dug} disabled={dug||i!==12} onClick={dig} onStageChange={i===12?stage:undefined}/>)}</Grid><div className="practice-tools"><span className="practice-resource"><Sprite item="wood_pickaxe" size={28}/>木镐 ×12 · 当前余 {dug?1:2} 次</span>{done&&<span className="practice-resource"><Sprite item={kind} size={28}/>{label(kind)}已入账</span>}</div></LessonLayout>;
}

type DemoFuse={id:string,startedAt:number,explodeAt:number,outcome:'fusing'|'exploded'|'defused',resolvedAt?:number,loss?:number};
function TorchLesson({sound}:{sound:boolean}){
 const [dug,setDug]=useState<number[]>([]),[tool,setTool]=useState('pick'),[placed,setPlaced]=useState(false),[answers,setAnswers]=useState(false),[busy,setBusy]=useState(false),[fuse,setFuse]=useState<DemoFuse|null>(null),[fuseTile,setFuseTile]=useState(-1),[balance,setBalance]=useState(3673),[done,setDone]=useState(false),[message,setMessage]=useState('先挖中央石头，再把火把插到空格里。颜色会告诉你放置那一刻的 TNT 风险。');
 const resolved=useRef(false);
 useEffect(()=>{if(!fuse||fuse.outcome!=='fusing')return;const timer=setTimeout(()=>{if(resolved.current)return;resolved.current=true;setBalance(v=>Math.max(0,v-(explosionCharge as (options:any)=>number)({baseBalance:v,percent:18,kind:'tnt',region:PRACTICE_LAYER})));setFuse(v=>v?{...v,outcome:'exploded',resolvedAt:Date.now()}:null);setDone(true);setMessage('爆炸结束，铁锭的原色领取记录仍在。火把继续保留当时的黄色快照。');},Math.max(0,fuse.explodeAt-Date.now()));return()=>clearTimeout(timer);},[fuse?.id]);
 function dig(i:number){if(busy||fuse?.outcome==='fusing')return;if(!dug.includes(12)){if(i!==12||tool!=='pick')return;setDug([12]);setBusy(true);soundIf(sound,'mine');return;}if(tool==='torch'&&i===12&&!placed){setPlaced(true);setMessage('黄色：这片范围有普通风险。火把不显示数量；也不能排除岩浆、蛛网与玩家陷阱。');soundIf(sound,'torch');return;}if(placed&&answers&&[6,8].includes(i)&&tool==='pick'&&!dug.includes(i)&&!done){const at=Date.now();setDug(v=>[...v,i]);setBusy(true);setBalance(v=>v+miningCredit(137,PRACTICE_LAYER));resolved.current=false;setFuseTile(i);setFuse({id:'practice-tnt-'+at,startedAt:at,explodeAt:at+3000,outcome:'fusing'});setMessage('铁矿碎裂后，藏在后面的 TNT 亮起。铁锭已领取；爆炸会在这个格子内闪白光后结算。');soundIf(sound,'mine');}}
 return <LessonLayout title="颜色判断，矿后藏雷" balance={balance} done={done} message={message} rule="火把记录放置瞬间 3×3 范围的 TNT 风险，只展示绿、黄、橙、红、黑五档颜色；不显示数字，之后也不会更新。矿物背后的隐藏 TNT 同样纳入判定。TNT 扣款取比例与分层底扣的较大值；浅层最低扣 6.00。" actions={placed?<button className="secondary full" onClick={()=>{setAnswers(true);setTool('pick');setMessage('练习目标已描边。选择其中一格，看矿物与隐藏 TNT 连续出现。');}}>标出练习目标</button>:undefined}><Grid>{Array.from({length:25},(_,i)=><Tile i={i} key={i} dug={dug.includes(i)} kind={i===12?'stone':'iron'} explosion={i===fuseTile&&fuse?fuse:undefined} sound={sound} obscured={i===12&&placed} target={!dug.includes(12)?i===12:answers&&!done&&[6,8].includes(i)&&!dug.includes(i)} disabled={busy||fuse?.outcome==='fusing'||(dug.includes(i)&&!(i===12&&tool==='torch'&&!placed))} onClick={()=>dig(i)} onStageChange={s=>{if(s==='claimed'){setBusy(false);if(i===12&&!placed)setMessage('中央已经挖空。选择下方火把，再点中央空格。');}}}>{placed&&[6,7,8,11,12,13,16,17,18].includes(i)&&<span className="practice-torch-light"/>}{i===12&&placed&&<Sprite item="torch" size={36}/>}</Tile>)}</Grid><div className="practice-tools"><button className={tool==='pick'?'selected':''} onClick={()=>setTool('pick')}><Sprite item="wood_pickaxe" size={28}/>木镐 ×{12-Math.floor(dug.length/2)} · 当前余 {2-dug.length%2} 次</button><button className={tool==='torch'?'selected':''} onClick={()=>setTool('torch')} title="在已挖空格放置；颜色保存当时 3×3 内的 TNT 风险。"><Sprite item="torch" size={28}/>火把 ×{placed?3:4}</button></div>{tool==='torch'&&<p className="practice-color-help"><i className="green"/><i className="yellow"/><i className="orange"/><i className="red"/><i className="black"/>颜色由浅入深，风险逐级升高。只检测 TNT。</p>}</LessonLayout>;
}

const FLUID_DEMO_TIME=1_800_000_000_000;
/** Known training deposits; every excavation and bucket action uses the live engine. */
function createFluidPracticeWorld(){
 const world:Record<string,any>=createWorld({id:'isolated-v25-fluid',seed:252511,now:FLUID_DEMO_TIME});
 const player=join(world,{id:'fluid-miner',name:'流体练习矿工'},FLUID_DEMO_TIME),region=world.regions[player.regionId];
 Object.assign(region,{depth:3,gy:3,stratum:'deep',name:'深层流体工地'});
 player.inventory={bucket:1};player.tools=[{id:'fluid-practice-pick',type:'diamond_pickaxe',durability:16,maxDurability:16,durabilityVersion:6,enchants:{}}];player.equippedToolId='fluid-practice-pick';player.portalUnlocked=true;region.pearlCount=5;region.monsters=[];region.nextSpawnAt=FLUID_DEMO_TIME+1e9;
 for(const tile of region.tiles){tile.dug=false;tile.bedrock=false;tile.material='stone';tile.outcome={kind:'empty',quantity:0,amount:0};tile.revealed=null;tile.secondaryTnt=null;tile.bonusItems=[];tile.lava=null;}
 const lava={kind:'lava',amount:943,burnDamage:127,burnSteps:3};
 region.tiles[12].outcome={...lava};region.tiles[21].outcome={kind:'water',amount:0};
 region.lavaFields=[{id:'practice-lava-field',x:2,y:1,cells:[12,2,11],revealed:false,base:{...lava}}];
 return {world,now:FLUID_DEMO_TIME};
}
function FluidLesson({sound}:{sound:boolean}){
 const live=useRef<ReturnType<typeof createFluidPracticeWorld>|null>(null);if(!live.current)live.current=createFluidPracticeWorld();
 const project=(world:Record<string,any>,now:number):Record<string,any>=>(view as any)(world,'fluid-miner',now);
 const [state,setState]=useState<Record<string,any>>(()=>project(live.current!.world,live.current!.now));
 const [tool,setTool]=useState('pick'),[message,setMessage]=useState('先挖描边的石头发现岩浆，再挖旁边的水解除灼烧。然后手持空铁桶：空桶接液体，装满后点击目标就会倾倒。');
 const self=state.self,region=state.region,content=self.bucketContent as 'water'|'lava'|null,quenched=(self.inventory.obsidian||0)>0;
 const lavaOpened=region.tiles[12].dug,waterOpened=region.tiles[21].dug,heldPick=self.tools.find((pick:Record<string,any>)=>pick.id===self.equippedToolId)||self.tools[0];
 function click(i:number){
  const x=i%5,y=Math.floor(i/5),previous=live.current!,world=structuredClone(previous.world),now=previous.now+400;
  const before=world.players['fluid-miner'],oldContent=before.bucketContent,oldObsidian=before.inventory.obsidian||0;
  try{
   act(world,'fluid-miner',{type:tool==='bucket'?'bucket':'mine',x,y,...(tool==='pick'?{confirm:true}:{})},now);
   const next=project(world,now);live.current={world,now};setState(next);
   if(tool==='pick'&&(next.self?.inventory.obsidian||0)>oldObsidian){
    setMessage('凝固的黑曜石已用练习钻石镐采下，黑曜石 ×1 已入背包。还可以继续用空桶处理剩余液体。');soundIf(sound,'mine');
   }else if(tool==='pick'){
    setMessage(i===7?'接触岩浆扣 9.43；接下来的开采可能继续灼烧。现在挖第 2 列第 3 行的水，水会立即终止灼烧。':'水已露出，灼烧停止。选择“空铁桶 · 接取”，点击水装入桶；也可以接取可见岩浆。');
    soundIf(sound,i===7?'lava':'water');
   }else if((next.self?.inventory.obsidian||0)>oldObsidian){
    setMessage('两种液体凝成黑曜石，黑曜石 ×1 已直接入背包。铁桶已变空；成品记录不能重复接取。剩余的岩浆溢出仍可用空桶处理。');soundIf(sound,'water');
   }else if(!oldContent){
    const fluid=next.self?.bucketContent;setMessage(`铁桶已装入${fluid==='lava'?'岩浆':'水'}，原格的液体已收走。现在是满桶：点击已挖空格倾倒，或者倒向另一种液体生成黑曜石。`);soundIf(sound,fluid==='lava'?'lava':'water');
   }else if(next.region.tiles[y*10+x].material==='obsidian'&&!next.region.tiles[y*10+x].dug){setMessage('水让未开采的岩浆覆盖格凝成了黑曜石。切换练习钻石镐，点击这块黑曜石把它采入背包。');soundIf(sound,'water');
   }else {setMessage(`已倾倒${oldContent==='lava'?'岩浆':'水'}，铁桶现在是空的；再次点击可见液体会接取，不需要切换操作模式。`);soundIf(sound,oldContent==='lava'?'lava':'water');}
  }catch(error){setMessage(error instanceof Error?error.message:'这次操作无法完成。');}
 }
 return <LessonLayout title="第 4 层 · 空桶接取，满桶倾倒" balance={self.balance} message={message} done={quenched} rule="本练习位于第 4 层，挖掘和铁桶操作直接使用正式游戏规则，并借用一把足够耐久的钻石镐处理凝固方块。空桶接取水或岩浆，并移除原格液体；满桶向已挖空地面或可见液体倾倒。水立即终止灼烧，水与岩浆相遇生成黑曜石。已挖格的黑曜石直接领取，不能重复取奖。"><Grid>{Array.from({length:25},(_,i)=>{
  const tile=region.tiles[Math.floor(i/5)*10+i%5],solidified=tile.material==='obsidian',kind=tile.dug&&solidified?'obsidian':tile.lava&&(tile.dug||!tile.lava.warning)?'lava':tile.revealed?.kind;
  const target=tool==='pick'?(!lavaOpened&&i===7||lavaOpened&&!waterOpened&&i===11||solidified&&!tile.dug):!content?tile.dug&&['water','lava'].includes(kind||'')||!!tile.lava:tile.dug&&(['water','lava'].includes(kind||'')||kind==='empty')||!!tile.lava;
  return <Tile key={i} i={i} material={tile.material} dug={tile.dug} kind={kind} target={target} disabled={tool==='pick'&&(tile.dug||![7,11].includes(i)&&!solidified)} onClick={()=>click(i)}>{tile.lava?.warning&&!tile.dug&&<span className="practice-lava-warning"><MinecraftTexture kind="lava" asBlock animated size="100%"/><span>溢出预警</span></span>}</Tile>;
 })}</Grid><div className="practice-tools"><button className={tool==='pick'?'selected':''} onClick={()=>setTool('pick')}><Sprite item={heldPick?.type||'diamond_pickaxe'} size={28}/>练习{label(heldPick?.type||'diamond_pickaxe')} · 当前余 {heldPick?.durability||0} 次</button><button className={tool==='bucket'?'selected':''} onClick={()=>{setTool('bucket');setMessage(content?`桶里装着${content==='lava'?'岩浆':'水'}：点击已挖空的目标格倾倒。`:'铁桶是空的：点击已经露出的水或岩浆接取。');}} title={content?'满桶：点击目标自动倾倒':'空桶：点击可见液体自动接取'}><Sprite item={content==='water'?'bucket_water':content==='lava'?'bucket_lava':'bucket'} size={32}/>{content==='water'?'装水铁桶 · 倾倒':content==='lava'?'岩浆桶 · 倾倒':'空铁桶 · 接取'}</button>{quenched&&<span className="practice-resource"><Sprite item="obsidian" size={28}/>黑曜石 ×{self.inventory.obsidian}</span>}</div></LessonLayout>;
}

function BlastLesson({sound}:{sound:boolean}){
 const [dug,setDug]=useState(false),[fuse,setFuse]=useState<DemoFuse|null>(null),[balance,setBalance]=useState(3673),[done,setDone]=useState(false),[message,setMessage]=useState('挖中央石头会激活屏幕边缘的苦力怕。它闪烁并膨胀 3 秒，只爆炸一次；矿格里不会出现苦力怕。');
 const resolved=useRef(false);
 useEffect(()=>{if(fuse&&fuse.outcome!=='fusing'){const id=setTimeout(()=>setFuse(null),1500);return()=>clearTimeout(id);}},[fuse?.outcome]);
 function start(){if(dug)return;const at=Date.now();setDug(true);setFuse({id:'practice-creeper-'+at,startedAt:at,explodeAt:at+3000,outcome:'fusing'});setMessage('苦力怕正在引爆。可等待查看一次爆炸，也可用练习借出的铁剑在引信结束前击杀。');soundIf(sound,'mine');}
 function finish(defused=false){if(resolved.current)return;resolved.current=true;const loss=defused?0:Math.min(balance,(explosionCharge as (options:any)=>number)({baseBalance:balance,percent:18,kind:'creeper',region:PRACTICE_LAYER}));setBalance(v=>v-loss);setFuse(v=>v?{...v,outcome:defused?'defused':'exploded',resolvedAt:Date.now(),loss}:null);setDone(true);setMessage(defused?'引信期间击杀成功，未发生爆炸。正式局首次主动击杀会解锁个人等级，之后才出现更多群系怪物。':'苦力怕已爆炸一次，扣除 '+cash(loss)+'。实体随烟雾消失，之后没有持续攻击。你可以留在这里观察余额保持不变。');}
 return <LessonLayout title="苦力怕是一次性爆炸事件" balance={balance} message={message} done={done} rule="挖掘可能激活 3 秒引信；苦力怕不属于矿格掉落物，也不会留下持续攻击怪物。爆炸只结算给触发者一次；扣款取百分比与最低 4.00 中较大值，下界再增加 50%。切换区域不取消已点燃的引信，结算会等这次风险处理完；有武器可以在爆炸前击杀。"><div className="practice-fuse-stage"><Grid>{Array.from({length:25},(_,i)=><Tile key={i} i={i} dug={i===12&&dug} kind="stone" target={i===12&&!dug} disabled={dug||i!==12} onClick={start}/>)}</Grid>{fuse&&<CreeperFuse key={fuse.id} {...fuse} armed lossSelf={fuse.loss} sound={sound} onAttack={()=>finish(true)} onFuseEnd={()=>finish(false)}/>}</div><div className="practice-tools"><span className="practice-resource"><Sprite item="wood_pickaxe" size={28}/>木镐 ×12 · 当前余 {dug?1:2} 次</span><button onClick={()=>finish(true)} disabled={!fuse||fuse.outcome!=='fusing'}><Sprite item="sword" size={28}/>练习铁剑 · 引信期攻击</button></div></LessonLayout>;
}

type DemoRegion={id:string,x:number,y:number,material:string};
const startingRegions:DemoRegion[]=[{id:'home',x:0,y:0,material:'stone'},{id:'left',x:-1,y:0,material:'dirt'},{id:'right',x:1,y:0,material:'sand'}];
function RegionLesson({sound}:{sound:boolean}){
 const [regions,setRegions]=useState<DemoRegion[]>(startingRegions),[current,setCurrent]=useState('home'),[pearl,setPearl]=useState(false),[visits,setVisits]=useState<string[]>(['home']),[message,setMessage]=useState('所有已发现区域都铺在同一张地图中。挖中央发光的石头，珍珠会立即开辟新区；你仍留在原处。'),[camera,setCamera]=useState({x:0,y:0});
 const viewport=useRef<HTMLDivElement>(null),cameraRef=useRef(camera),regionsRef=useRef(regions),timer=useRef<ReturnType<typeof setTimeout>|null>(null),drag=useRef<{x:number,y:number,originX:number,originY:number}|null>(null);regionsRef.current=regions;
 function activate(id:string){setCurrent(id);setVisits(v=>v.includes(id)?v:[...v,id]);const r=regionsRef.current.find(r=>r.id===id);if(r)setMessage('主区域：'+label(r.material)+'（'+r.x+','+r.y+'）。其余区域仍在周围，只有主区域可以开采。');}
 function pan(x:number,y:number){const next={x:Math.max(-440,Math.min(440,x)),y:Math.max(-220,Math.min(440,y))};cameraRef.current=next;setCamera(next);if(timer.current)clearTimeout(timer.current);timer.current=setTimeout(()=>{const closest=[...regionsRef.current].sort((a,b)=>Math.hypot(a.x*232-next.x,a.y*232-next.y)-Math.hypot(b.x*232-next.x,b.y*232-next.y))[0];if(closest)activate(closest.id);},180);}
 useEffect(()=>{const node=viewport.current;if(!node)return;function wheel(e:WheelEvent){if(e.ctrlKey||e.metaKey)return;e.preventDefault();pan(cameraRef.current.x+(e.shiftKey?e.deltaY:e.deltaX),cameraRef.current.y+(e.shiftKey?0:e.deltaY));}node.addEventListener('wheel',wheel,{passive:false});return()=>{node.removeEventListener('wheel',wheel);if(timer.current)clearTimeout(timer.current);};},[]);
 function discover(){if(current!=='home'||pearl)return;setPearl(true);setRegions(v=>[...v,{id:'down',x:0,y:1,material:'stone'}]);setMessage('铁锭已收下，额外珍珠立即开辟新区域。无需手动使用，主区域仍在原处。拖动或滚轮移动镜头去看看。');soundIf(sound,'mine');}
 function focus(r:DemoRegion){pan(r.x*232,r.y*232);activate(r.id);}
 return <LessonLayout title="让地图连续展开" message={message} done={pearl&&visits.includes('down')} rule="同一世界的所有已发现区域预加载在真实坐标上。拖动或滚轮平移镜头；当前主区域可以操作，周围副区域预览保持可见。珍珠只触发公开扩区，不占背包或矿格。" actions={<div className="practice-route-map" aria-label="练习区域小地图">{Array.from({length:9},(_,i)=>{const x=i%3-1,y=Math.floor(i/3),r=regions.find(a=>a.x===x&&a.y===y);return r?<button key={i} className={r.id===current?'current':''} onClick={()=>focus(r)} aria-label={'移动到'+label(r.material)+'区域 '+x+','+y}><MinecraftTexture kind={r.material} asBlock size={26}/><b>{x},{y}</b></button>:<span key={i}><small>未开辟</small></span>;})}</div>}><div ref={viewport} className="practice-continuous-world" aria-label="连续地图练习，可拖动或滚轮平移" tabIndex={0} onPointerDown={e=>{if((e.target as HTMLElement).closest('button:not(:disabled)'))return;drag.current={x:e.clientX,y:e.clientY,originX:cameraRef.current.x,originY:cameraRef.current.y};e.currentTarget.setPointerCapture(e.pointerId);}} onPointerMove={e=>{if(drag.current)pan(drag.current.originX+drag.current.x-e.clientX,drag.current.originY+drag.current.y-e.clientY);}} onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>{regions.map(r=><div key={r.id} className={'practice-world-region '+(current===r.id?'main':'secondary')} style={{left:`calc(50% + ${r.x*232-camera.x}px)`,top:`calc(50% + ${r.y*232-camera.y}px)`}}><span className="practice-world-name">{label(r.material)} · {r.x},{r.y}{current===r.id?' · 主区':''}</span><Grid>{Array.from({length:25},(_,i)=><Tile key={i} i={i} material={r.material} dug={r.id==='home'&&i===12&&pearl} kind="iron" target={r.id==='home'&&i===12&&!pearl} disabled={current!==r.id||r.id!=='home'||i!==12||pearl} onClick={discover} title={r.id==='home'&&i===12&&pearl?'铁锭 · 已被拿走 · 额外珍珠已自动扩区':undefined}/>)}</Grid></div>)}</div><p className="practice-wheel-hint">滚轮平移 · Shift＋滚轮横移 · 拖动空白移动镜头</p></LessonLayout>;
}

function WardenLesson({sound}:{sound:boolean}){
 const [dug,setDug]=useState<number[]>([0,1,2,3,4,5,6]),[locked,setLocked]=useState(false),[hp,setHp]=useState(280),[awakened,setAwakened]=useState(false),[message,setMessage]=useState('这是已解锁等级、已被开采 7 格的幽匿区示例。点中央第 8 格，观察整个矿区被监守者锁住；它不会作为普通角落怪物出现。');
 function dig(i:number){if(locked||dug.includes(i))return;if(!awakened&&i!==12)return;setDug(v=>[...v,i]);soundIf(sound,'sculk');if(!awakened){setAwakened(true);setLocked(true);setMessage('监守者苏醒，整区停止开采。普通格仍在，但不能继续挖。用练习铁剑点击监守者，击杀后再挖剩余石块。');}else setMessage('监守者已经被击杀，剩余幽匿格恢复开采。');}
 const health=useRef(280);
 function attack(){const next=Math.max(0,health.current-34);health.current=next;setHp(next);soundIf(sound,'attack');if(next===0){setLocked(false);setMessage('监守者已击杀，整片区域重新开放。正式局首次主动击杀也会解锁个人等级及群系怪物。');}}
 return <LessonLayout title="监守者封锁整片矿区" message={message} done={awakened&&hp===0} rule="幽匿噪声累积到阈值后，已解锁等级的矿工继续开采会唤醒监守者，整个区域无法再开采；未解锁等级者独自开采不会唤醒它。玩家仍可免费离开；有武器者击杀监守者后，剩余方块恢复可挖。这个封锁不会因刷新或离区自动消失。"><div className="practice-warden-board"><Grid>{Array.from({length:25},(_,i)=><Tile key={i} i={i} material="sculk" dug={dug.includes(i)} kind="lapis" target={!awakened&&i===12} disabled={locked||dug.includes(i)} onClick={()=>dig(i)}/>)}</Grid>{locked&&<WardenLock monster={{id:'practice-warden',hp,maxHp:280}} armed onAttack={attack} onRetreat={()=>setMessage('正式局可拖动连续地图撤离。练习继续保留封锁，点击监守者用铁剑反击，击杀后才开放。')}/>}</div><div className="practice-tools"><span className="practice-resource"><Sprite item="sculk" size={28}/>幽匿噪声 {Math.min(8,dug.length)} / 8</span><span className="practice-resource"><Sprite item="sword" size={28}/>练习铁剑 · 每次 34 伤害</span></div></LessonLayout>;
}

function CraftLesson({sound}:{sound:boolean}){
 const [inventory,setInventory]=useState<Record<string,number>>({stone:40,stick:16}),[made,setMade]=useState(0),[message,setMessage]=useState('本练习准备 40 石头和 16 木棍。选择 1、5、10 或“最大”，也可以输入次数；确认总材料后一次合成。');
 const recipe=RECIPES.find((r:any)=>r.id==='stone_pickaxe')!;
 function craft(item:string,quantity:number){if(item!==recipe.id||!Number.isSafeInteger(quantity)||quantity<1||quantity>99)return;const entries=Object.entries(recipe.costs) as [string,number][];if(entries.some(([id,n])=>(inventory[id]||0)<n*quantity)){setMessage('整批材料不足，未扣除任何材料，也未发放部分产物。');return;}setInventory(old=>Object.fromEntries(Object.entries(old).map(([id,n])=>[id,n-(recipe.costs[id]||0)*quantity])));setMade(n=>n+quantity);setMessage('已一次合成石镐 ×'+quantity+'，扣除石头 '+quantity*2+'、木棍 '+quantity+'。剩余材料可继续合成；没有任何额外点击或逐把等待。');soundIf(sound,'success');}
 return <LessonLayout title="一次确认，整批合成" message={message} done={made>0} rule="正式局每次可制作 1–99 次。服务器先检查所有材料，足量才整批扣除并发放；不足时不会部分扣料。多把镐子有独立耐久和身份，批量制作不会绕过配方或首人成就限制。"><div className="practice-crafting-panel"><div className="practice-stock"><span><Sprite item="stone" size={30}/>石头 <b>{inventory.stone}</b></span><span><Sprite item="stick" size={30}/>木棍 <b>{inventory.stick}</b></span><span><Sprite item="stone_pickaxe" size={30}/>已合成 <b>{made}</b></span></div><BatchCrafting recipes={[recipe]} inventory={inventory} balance={3673} onCraft={craft}/><p>试着输入超过可制作数量的次数：按钮将提示材料不足，背包数量保持不变。</p></div></LessonLayout>;
}

export function PracticeMine({onClose,standalone=false}:{onClose:()=>void,standalone?:boolean}){
 const audio=useAudio(),sound=audio.unlocked&&!audio.muted,searchParams=useSearchParams();
 const [lesson,setLesson]=useState<Lesson>('inventory'),[revision,setRevision]=useState(0);
 useEffect(()=>{if(lesson!=='structures')setExpeditionScene(['inventory','atlas','craft'].includes(lesson)?'archive':'explore');},[lesson]);
 const requested=searchParams.get('lesson');
 useEffect(()=>{const wanted=requested==='cart'?'cargo':requested;if(wanted&&lessons.some(l=>l.id===wanted))setLesson(wanted as Lesson);},[requested]);
 const content=<><header className="practice-header"><div><span className="practice-kicker">v{APP_VERSION} · 规则 {GAMEPLAY_VERSION} · 独立练习</span><h2>自由整理，亲手搭建，把矿洞玩起来</h2><p>背包、搭门、弯轨运输可直接动手练习；搭建和矿车使用与正式矿局相同的规则。所有练习独立运行，不消耗正式物资。</p></div><div className="practice-header-actions"><button className="secondary" onClick={()=>{if(!sound){audio.setMuted(false);audio.play();}else audio.toggleMute();}}>{sound?'静音':'开启沉浸声音'}</button>{standalone&&<Link className="secondary" href="/play">进入正式矿局</Link>}</div></header><nav className="practice-tabs" aria-label="素材与操作练习">{lessons.map(l=><button key={l.id} aria-pressed={l.id===lesson} className={l.id===lesson?'selected':''} onClick={()=>{setLesson(l.id);setRevision(v=>v+1);}}>{l.title}</button>)}</nav><div key={lesson+'-'+revision}>{lesson==='atlas'?<TextureAtlas/>:lesson==='structures'?<StructureTour sound={sound}/>:['inventory','portal','cargo'].includes(lesson)?<MechanicsPractice kind={lesson as 'inventory'|'portal'|'cargo'} sound={sound}/>:lesson==='mine'?<MineLesson sound={sound}/>:lesson==='torch'?<TorchLesson sound={sound}/>:lesson==='fluid'?<FluidLesson sound={sound}/>:lesson==='blast'?<BlastLesson sound={sound}/>:lesson==='regions'?<RegionLesson sound={sound}/>:lesson==='warden'?<WardenLesson sound={sound}/>:<CraftLesson sound={sound}/>}</div>{lesson!=='atlas'&&<div className="practice-bottom-actions"><button className="secondary" onClick={()=>setRevision(v=>v+1)}>重做此练习</button><button className="primary" onClick={()=>{const index=lessons.findIndex(l=>l.id===lesson);if(index<lessons.length-1){setLesson(lessons[index+1].id);setRevision(v=>v+1);}else onClose();}}>{lesson==='craft'?'进入正式矿局':'下一项练习'}</button></div>}<footer className="practice-footer"><Link href="/">远征首页</Link><Link href="/rules" target="_blank" rel="noreferrer">完整配方与规则</Link><span>Minecraft 美术资源 © Mojang AB · 非官方作品</span><a href="/downloads/deep-delvers-source.zip" download>下载完整源码</a></footer></>;
 return standalone?<main id="main-content" className="practice-page">{content}</main>:<Modal title="原版素材与操作练习" onClose={onClose} className="practice-modal">{content}</Modal>;
}
export default PracticeMine;

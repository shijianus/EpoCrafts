'use client';
import {useState} from 'react';
import {MinecraftEntity,MinecraftTexture} from './MinecraftVisuals';
import {Sprite,label} from './Icons';
import {ARMOR} from '../../game/armor.mjs';
const blockKinds=['stone','dirt','sand','red_sand','terracotta','sandstone','deepslate','moss','dripstone','sculk','netherrack','endstone','tuff','copper_block','stone_bricks','calcite','smooth_basalt','amethyst_block','cobblestone','mossy_cobblestone'];
const itemKinds=['wood_pickaxe','stone_pickaxe','copper_pickaxe','iron_pickaxe','gold_pickaxe','diamond_pickaxe','netherite_pickaxe','quartz','nether_gold','ancient_debris','netherite_ingot','ender_eye','torch','bucket','flint','obsidian','rail','powered_rail','detector','scope','shield','coal','iron','copper','gold','diamond','emerald','redstone','lapis','pearl',...Object.keys(ARMOR)];
export function TextureAtlas(){
 const [mob,setMob]=useState('creeper');
 return <div className="texture-atlas"><div className="atlas-intro"><div><h3>原版方块，成品道具，明确的已领取状态</h3><p>纹理、物品与实体来自 Mojang 官方 Minecraft Bedrock Samples，和正式矿局共用组件。原矿只在开采过程中短暂出现；最终留下原色的成品道具，悬停显示“已被拿走”。</p><a href="/assets/minecraft/SOURCES.md" target="_blank" rel="noreferrer">查看逐项来源与原始许可</a></div><div className="atlas-fluid-pair"><div><MinecraftTexture kind="water" size="100%" animated/><span>整格水流</span></div><div><MinecraftTexture kind="lava" size="100%" animated/><span>整格岩浆</span></div></div></div>
 <h4>普通方块：每个区域一种，新区完整填满</h4><div className="atlas-blocks">{blockKinds.map(kind=><div key={kind}><MinecraftTexture kind={kind} asBlock size={48}/><span>{label(kind)}</span></div>)}</div>
 <h4>开采过程中的矿石与最终产物</h4><div className="atlas-ore-transitions">{['iron','copper','gold','coal','redstone','lapis','diamond','emerald','amethyst','quartz','nether_gold','ancient_debris'].map(kind=><div key={kind}><MinecraftTexture kind={kind} asBlock size={38}/><span>碎裂后</span><MinecraftTexture kind={kind} size={32}/><b>{label(kind)}</b></div>)}</div>
 <h4>流体、部署物与特殊发现</h4><div className="atlas-blocks atlas-surfaces">{['water','lava','obsidian','web','tnt','portal','chest','bedrock'].map(kind=><div key={kind}><MinecraftTexture kind={kind} size={42} animated/><span>{kind==='chest'?'地图专属宝箱':kind==='bedrock'?'深层基岩':kind==='portal'?'传送门':label(kind)}</span></div>)}</div>
 <div className="atlas-bottom"><div><h4>工具和成品资源</h4><div className="atlas-items">{itemKinds.map(kind=><div key={kind}><Sprite item={kind} size={32}/><span>{label(kind)}</span></div>)}</div></div><div className="atlas-entity"><div className="atlas-entity-stage"><MinecraftEntity type={mob} width={200} height={200}/></div><label>实体模型<select value={mob} onChange={e=>setMob(e.target.value)}>{['creeper','zombie','skeleton','spider','enderman','warden','ghast','blaze','dragon','breeze','bogged'].map(kind=><option key={kind} value={kind}>{label(kind)}</option>)}</select></label><p>{mob==='creeper'?'挖掘可激活苦力怕引信：闪烁、膨胀后只爆炸一次，同一格不会同时触发 TNT 或玩家陷阱。':mob==='warden'?'幽匿噪声达到阈值后苏醒，整片矿区封锁；击杀后开放。':'常规怪物在个人首杀解锁等级后，按群系与结构出现。图鉴仅展示原版模型。'}</p></div></div></div>;
}


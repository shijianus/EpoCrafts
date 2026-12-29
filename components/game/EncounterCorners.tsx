'use client';
import {useEffect,useRef,useState} from 'react';
import {gameDurationMs} from '../../game/time.mjs';
import {MinecraftEntity} from './MinecraftVisuals';
import {Icon} from './Icons';
import {playMinecraftSound} from './MinecraftAudio';

type Monster={id:string,type:string,name:string,hp:number,maxHp:number,nextAttackAt?:number};
const ATTACK_STYLE:Record<string,{name:string,seconds?:number,effect:string}>={
 zombie:{name:'近身挥击',seconds:8,effect:'melee'},skeleton:{name:'弓箭射击',seconds:9,effect:'arrow'},
 spider:{name:'跃起扑击',seconds:7,effect:'pounce'},enderman:{name:'瞬移突袭',seconds:7,effect:'blink'},
 ghast:{name:'火球来袭',seconds:9,effect:'fireball'},blaze:{name:'烈焰齐射',seconds:8,effect:'embers'},
 breeze:{name:'风弹来袭',seconds:6,effect:'wind'},bogged:{name:'毒箭破空',seconds:8,effect:'poison'},
 dragon:{name:'成长中的首领',effect:'dragon'}
};
function Encounter({monster,onAttack,onRetreat,armed,pending,sound=false}:{monster:Monster,onAttack:(monster:Monster)=>void,onRetreat:()=>void,armed:boolean,pending?:string|null,sound?:boolean}){
 const style=ATTACK_STYLE[monster.type]||{name:'持续攻击',effect:'melee'};
 const prev=useRef({hp:monster.hp,at:monster.nextAttackAt}),[hit,setHit]=useState(0),[attacking,setAttacking]=useState(false);
 useEffect(()=>{if(sound&&['breeze','bogged'].includes(monster.type))playMinecraftSound(monster.type as 'breeze'|'bogged',{volume:.3});},[monster.id]);
 useEffect(()=>{if(monster.hp<prev.current.hp)setHit(x=>x+1);prev.current.hp=monster.hp;},[monster.hp]);
 useEffect(()=>{const previous=prev.current.at;prev.current.at=monster.nextAttackAt;if(previous&&monster.nextAttackAt&&monster.nextAttackAt>previous){setAttacking(true);if(sound)playMinecraftSound(monster.type==='breeze'?'breeze':monster.type==='bogged'?'bogged':'attack',{volume:.35,pitch:monster.type==='ghast'?.7:1});const id=setTimeout(()=>setAttacking(false),gameDurationMs(650));return()=>clearTimeout(id);}},[monster.nextAttackAt]);
 return <section className={`mc-encounter enemy-${monster.type} attack-${style.effect} ${attacking?'lunging':''} ${pending===monster.id?'being-attacked':''}`} aria-label={`${monster.name}遭遇`}>
  <div className="encounter-name"><span>{monster.name}</span></div>
  <div className="encounter-health"><i style={{width:`${Math.max(0,monster.hp/monster.maxHp*100)}%`}}/></div>
  <button className="encounter-body" onClick={()=>onAttack(monster)} disabled={!!pending} aria-label={`攻击${monster.name}`} title={armed?`攻击${monster.name}`:monster.name}><MinecraftEntity type={monster.type} width={164} height={174} hitKey={hit} attacking={attacking}/>{attacking&&<span className="monster-attack-effect" aria-hidden="true"><i/><i/><i/></span>}</button>
  
  <div className="encounter-instructions"><button onClick={onRetreat} title="离开矿区"><Icon name="exit" size={13}/>撤离</button></div>
 </section>;
}
export default function EncounterCorners({monsters,armed,pending,onAttack,onRetreat,sound=false}:{monsters:Monster[],armed:boolean,pending?:string|null,onAttack:(monster:Monster)=>void,onRetreat:()=>void,sound?:boolean}){
 const persistent=monsters.filter(m=>!['creeper','warden'].includes(m.type));
 if(!persistent.length)return null;
 return <div className="mc-encounter-corners"><div className="mc-encounters-left">{persistent.filter((_,i)=>i%2===0).slice(0,2).map(m=><Encounter sound={sound} key={m.id} monster={m} armed={armed} pending={pending} onAttack={onAttack} onRetreat={onRetreat}/>)}</div><div className="mc-encounters-right">{persistent.filter((_,i)=>i%2===1).slice(0,2).map(m=><Encounter sound={sound} key={m.id} monster={m} armed={armed} pending={pending} onAttack={onAttack} onRetreat={onRetreat}/>)}</div></div>;
}

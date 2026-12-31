'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import {Icon} from './Icons';
import {settlementMode,settlementRewardText,settlementPolicyLabel} from './settlement-display.mjs';

export function Modal({children,onClose,title,className=''}:{children:ReactNode,onClose:()=>void,title:string,className?:string}){
 const ref=useRef<HTMLDivElement|null>(null),closeRef=useRef(onClose);closeRef.current=onClose;
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;const old=document.body.style.overflow;document.body.style.overflow='hidden';const el=ref.current;const first=el?.querySelector<HTMLElement>('[data-modal-initial-focus]')||el?.querySelector<HTMLElement>('input,button,a[href],select,textarea,[tabindex="0"]');first?.focus();const handler=(e:KeyboardEvent)=>{if(e.key==='Escape'){e.stopPropagation();closeRef.current();}if(e.key==='Tab'&&el){const focusable=Array.from(el.querySelectorAll<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea,a[href],[tabindex="0"]')).filter(n=>n.offsetParent!==null);if(!focusable.length){e.preventDefault();return;}const first=focusable[0],last=focusable[focusable.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}}};document.addEventListener('keydown',handler,true);return()=>{document.body.style.overflow=old;document.removeEventListener('keydown',handler,true);previous?.focus();};},[]);
 return <div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)onClose();}}><div ref={ref} role="dialog" aria-modal="true" aria-label={title} className={`modal ${className}`}><button className="modal-close" onClick={onClose} aria-label="关闭窗口"><Icon name="close" size={20}/></button>{children}</div></div>;
}
export {Rulebook} from './Rulebook';
const money=(v:number)=>(Number(v||0)/100).toFixed(2);

export function HistoryModal({rounds,world,self,room,loading,onRetry,onClose}:{rounds:any[],world:any,self:any,room:string,loading:boolean,onRetry:()=>void,onClose:()=>void}){
 const current=world.settlements?.length?{id:world.id,startedAt:world.startedAt,endedAt:world.endedAt,reason:world.status==='ended'?world.endReason:'本局仍在进行 · 以下矿工已结算',settlements:world.settlements,rewardSettlement:world.rewardSettlement,payoutMode:world.payoutMode,economyVersion:world.economyVersion,current:true}:null;
 const byId=new Map();for(const r of [current,world.previousRound,...rounds].filter(Boolean))if(!byId.has(r.id))byId.set(r.id,r);
 const records=Array.from(byId.values()).sort((a:any,b:any)=>b.startedAt-a.startedAt);
 const date=(ts:number)=>ts?new Date(ts).toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false}):'进行中';
 return <Modal title="结算档案" onClose={onClose} className="history-modal">
  <span className="eyebrow">THE EXPEDITION ARCHIVE</span><h2>离开矿洞，收获留下。</h2><p>矿局 {room} · 最近 20 局归档和本局已结算记录。角色清零后，收益记录仍然保留。</p>
  <div className="history-toolbar"><span>{loading?'正在读取档案…':`${records.length} 局记录`}</span><button className="secondary" onClick={onRetry} disabled={loading}><Icon name="refresh" size={14}/>刷新</button></div>
  {records.length?<div className="history-rounds">{records.map((round:any,index:number)=>{
   const fixed=settlementMode({},round)==='fixed_1_to_1';
   return <details className="history-round" key={round.id} open={index===0}>
    <summary><span className="history-round-icon"><Icon name="flag" size={20}/></span><span><b>{round.current?'当前矿局':`矿局 ${String(round.id).slice(0,8)}`}</b><small>{date(round.startedAt)} — {date(round.endedAt)}</small></span><strong>{round.settlements?.length||0} 人结算</strong><Icon name="down" size={16}/></summary>
    <div className="history-round-body"><p>{round.reason||'本局已结算'}</p><span className={`history-policy ${fixed?'':'legacy'}`}>{settlementPolicyLabel({},round)}</span>
     {round.rewardSettlement&&<p className="history-reward-summary">有效参与 {round.rewardSettlement.qualifyingParticipants||0} 人 · {fixed?'钻石奖励':'历史奖励值'}中位数 {round.rewardSettlement.actualMedian==null?'—':money(round.rewardSettlement.actualMedian)}{round.rewardSettlement.status==='zero_median'?' · 原始中位数为零，按历史固定参考结算':round.rewardSettlement.status==='no_qualifying_mines'?' · 无满足开采条件的记录':''}</p>}
     <div className="history-ledger-head"><span>矿工 / 结算时间</span><span>原因</span><span>绿宝石 / {fixed?'钻石奖励':'历史奖励值'}</span></div>
     {[...(round.settlements||[])].sort((a,b)=>b.amount-a.amount).map((record:any)=><div className={`history-ledger-row ${record.playerId===self?.id?'is-you':''}`} key={record.id||record.playerId}><span><b>{record.name}{record.playerId===self?.id&&<i>你</i>}</b><small>{date(record.at)}</small></span><span>{record.reason}</span><strong>{money(record.amount)}<small className="history-points">{settlementRewardText(record,round)}{record.monthlyPassEligible?' · 达到兑换门槛':''}</small></strong></div>)}
    </div>
   </details>;
  })}</div>:<div className="empty-state"><Icon name="book" size={35}/><strong>{loading?'矿洞档案正在送来':'这一座矿洞的故事，刚刚开始。'}</strong><p>还没有已结算记录。主动离场或矿局结束后，收益会保存在这里。</p></div>}
  <div className="history-note"><Icon name="info" size={16}/><p>V3.0.1 新矿局：有效开采至少 10 格或累计 10 点有效贡献，结算绿宝石与钻石奖励固定 1:1，达到 200 钻石可获得兑换资格。旧矿局保留创建时的奖励规则与原始记录。实际兑换服务尚未接入；两项记录均不会带入下一局。</p></div>
 </Modal>;
}

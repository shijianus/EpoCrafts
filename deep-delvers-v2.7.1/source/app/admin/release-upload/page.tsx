'use client';

import {useEffect,useRef,useState,type CSSProperties,type FormEvent} from 'react';

type SourcePart={file:string;bytes:number;sha256:string};
type SourceManifest={version:string;file:string;bytes:number;sha256:string;parts:SourcePart[]};
type PartStatus='pending'|'checking'|'uploading'|'done'|'error';
const MAX_PART_BYTES=24*1024*1024;
const SOURCE_PATH='/downloads/deep-delvers-source.zip';
const shaPattern=/^[a-f0-9]{64}$/;
const sizes=(bytes:number)=>`${(bytes/1024/1024).toFixed(2)} MiB`;
const inputStyle:CSSProperties={display:'block',width:'100%',marginTop:8,padding:'11px 12px',border:'1px solid #777',borderRadius:0,background:'#222722',color:'#f4f4ed',boxSizing:'border-box'};
const buttonStyle:CSSProperties={padding:'10px 15px',minHeight:42,border:'2px solid',borderColor:'#b8b8a4 #44483d #44483d #b8b8a4',borderRadius:0,background:'#626c51',color:'#fff',cursor:'pointer',fontSize:14};
const panelStyle:CSSProperties={padding:20,border:'1px solid #5d6655',background:'#262d25',marginTop:18};

function validateManifest(value:unknown):SourceManifest{
 const manifest=value as SourceManifest;
 if(!manifest||manifest.file!=='deep-delvers-source.zip'||typeof manifest.version!=='string'||!/^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(manifest.version)||!Number.isSafeInteger(manifest.bytes)||manifest.bytes<1||!shaPattern.test(manifest.sha256||'')||!Array.isArray(manifest.parts)||manifest.parts.length<1||manifest.parts.length>16)throw new Error('发布清单格式不正确，尚未上传任何文件。');
 let total=0;
 manifest.parts.forEach((part,index)=>{
  if(!part||part.file!==`deep-delvers-source.part-${String(index+1).padStart(2,'0')}`||!Number.isSafeInteger(part.bytes)||part.bytes<1||part.bytes>MAX_PART_BYTES||!shaPattern.test(part.sha256||''))throw new Error(`发布清单的第 ${index+1} 片无效；单片必须不超过 24 MiB。`);
  total+=part.bytes;
 });
 if(total!==manifest.bytes)throw new Error('发布清单的分片总大小不一致。');
 return manifest;
}

async function readManifest(signal?:AbortSignal){
 const response=await fetch('/downloads/source-parts.json',{cache:'no-store',credentials:'same-origin',redirect:'error',signal});
 if(!response.ok)throw new Error(`读取发布清单失败（HTTP ${response.status}）。`);
 const text=await response.text();
 if(text.length>16*1024)throw new Error('发布清单超过允许大小。');
 return validateManifest(JSON.parse(text));
}

function safeMessage(value:unknown,secret:string){
 const message=value instanceof Error?value.message:typeof value==='string'?value:'上传未完成，请检查连接后重试。';
 return (secret?message.split(secret).join('[凭据已隐藏]'):message).slice(0,500);
}

export default function ReleaseUploadPage(){
 const [manifest,setManifest]=useState<SourceManifest|null>(null),[manifestError,setManifestError]=useState('');
 const [archive,setArchive]=useState<File|null>(null),[token,setToken]=useState('');
 const [busy,setBusy]=useState(false),[phase,setPhase]=useState('读取本版发布清单…'),[error,setError]=useState(''),[complete,setComplete]=useState(false);
 const [partStates,setPartStates]=useState<PartStatus[]>([]),[uploadedBytes,setUploadedBytes]=useState(0),[currentPart,setCurrentPart]=useState(0);
 const active=useRef<AbortController|null>(null),mounted=useRef(false),running=useRef(false);

 useEffect(()=>{
  mounted.current=true;const controller=new AbortController();
  void readManifest(controller.signal).then(value=>{if(mounted.current){setManifest(value);setPartStates(value.parts.map(()=>'pending'));setPhase('选择与本版清单一致的完整 ZIP。');}}).catch(reason=>{if(mounted.current&&!controller.signal.aborted){setManifestError(safeMessage(reason,''));setPhase('发布清单暂时不可读取。');}});
  return()=>{mounted.current=false;controller.abort();active.current?.abort();};
 },[]);

 const mark=(index:number,status:PartStatus)=>{if(mounted.current)setPartStates(previous=>previous.map((entry,i)=>i===index?status:entry));};
 async function startUpload(event:FormEvent){
  event.preventDefault();
  if(running.current||!archive||!token.trim())return;
  const secret=token.trim(),file=archive,controller=new AbortController();
  running.current=true;active.current=controller;setBusy(true);setComplete(false);setError('');setManifestError('');setUploadedBytes(0);setCurrentPart(0);
  let partIndex=-1;
  try{
   setPhase('重新读取当前发布清单…');
   const expected=await readManifest(controller.signal);
   if(!mounted.current)return;
   setManifest(expected);setPartStates(expected.parts.map(()=>'pending'));
   if(file.size!==expected.bytes)throw new Error(`所选 ZIP 为 ${file.size.toLocaleString()} 字节，本版要求 ${expected.bytes.toLocaleString()} 字节。请选择当前完整源码包。`);
   if(!globalThis.crypto?.subtle)throw new Error('文件校验需要 HTTPS 或 localhost 浏览器环境。');
   let offset=0;
   for(let index=0;index<expected.parts.length;index++){
    if(controller.signal.aborted)throw new DOMException('上传已停止。','AbortError');
    partIndex=index;const part=expected.parts[index],partNumber=String(index+1).padStart(2,'0');
    setCurrentPart(index+1);setPhase(`核验第 ${index+1} / ${expected.parts.length} 片的 SHA-256…`);mark(index,'checking');
    const chunk=file.slice(offset,offset+part.bytes);
    const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await chunk.arrayBuffer()))).map(byte=>byte.toString(16).padStart(2,'0')).join('');
    if(digest!==part.sha256)throw new Error(`第 ${index+1} 片校验不匹配，已停止。该文件不是当前清单对应的完整 ZIP。`);
    if(controller.signal.aborted)throw new DOMException('上传已停止。','AbortError');
    setPhase(`上传第 ${index+1} / ${expected.parts.length} 片…`);mark(index,'uploading');
    const response=await fetch(`/api/release-upload?part=${partNumber}`,{method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/octet-stream'},body:chunk,credentials:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal});
    if(!response.ok){
     let detail='';
     try{const data:unknown=await response.json();if(data&&typeof data==='object'){const payload=data as Record<string,unknown>;detail=typeof payload.error==='string'?payload.error:typeof payload.message==='string'?payload.message:'';}}catch{}
     throw new Error(`第 ${index+1} 片上传失败（HTTP ${response.status}）。${safeMessage(detail,secret)}`);
    }
    await response.body?.cancel().catch(()=>{});
    offset+=part.bytes;mark(index,'done');setUploadedBytes(offset);
   }
   partIndex=-1;setPhase('全部分片已上传，正在实际检查完整 ZIP 下载入口…');
   const verification=await fetch(SOURCE_PATH,{method:'HEAD',cache:'no-store',credentials:'same-origin',redirect:'error',signal:controller.signal});
   if(!verification.ok)throw new Error(`下载入口尚未就绪（HTTP ${verification.status}）。可重新核验并重试，已存在的同版本分片会安全复用。`);
   const version=verification.headers.get('X-Source-Version'),length=verification.headers.get('Content-Length');
   if(version!==expected.version||length!==String(expected.bytes))throw new Error(`下载入口校验未通过：版本 ${version||'未返回'}，大小 ${length||'未返回'}；应为 v${expected.version}、${expected.bytes} 字节。`);
   if(mounted.current){setComplete(true);setToken('');setPhase(`已完成：实际 HEAD 返回 v${version}，Content-Length 为 ${Number(length).toLocaleString()} 字节。维护令牌已清除。`);}
  }catch(reason){
   if(mounted.current){
    if(partIndex>=0)mark(partIndex,'error');
    const cancelled=controller.signal.aborted;
    setError(cancelled?'已停止上传。可重新核验并重试；同哈希分片不会重复创建。':safeMessage(reason,secret));
    setPhase(cancelled?'上传已停止。':'上传未完成，公开下载尚未确认就绪。');
   }
  }finally{
   running.current=false;if(active.current===controller)active.current=null;
   if(mounted.current)setBusy(false);
  }
 }

 const percentage=manifest?Math.floor(uploadedBytes/manifest.bytes*100):0;
 const statusNames:Record<PartStatus,string>={pending:'等待',checking:'核验中',uploading:'上传中',done:'已完成',error:'未完成'};
 return <main style={{height:'100dvh',overflowY:'auto',boxSizing:'border-box',background:'#151b16',color:'#ecefe5',fontFamily:'system-ui,sans-serif',padding:'clamp(18px,4vw,42px)'}}>
  <div style={{maxWidth:800,margin:'0 auto',paddingBottom:30}}>
   <p style={{fontSize:12,letterSpacing:2,color:'#bcc69d'}}>RELEASE MAINTENANCE</p>
   <h1 style={{fontSize:'clamp(23px,4vw,32px)',lineHeight:1.3,margin:'10px 0'}}>完整源码发布维护</h1>
   <p style={{fontSize:14,lineHeight:1.8,color:'#bec8b9'}}>将当前完整 ZIP 按已发布清单逐片核验并上传。此页不修改游戏、音乐或历史版本；维护令牌仅保存在当前页面内存中。</p>
   <section style={panelStyle} aria-label="当前发布清单">
    <h2 style={{fontSize:18,margin:'0 0 12px'}}>当前站点清单</h2>
    {manifest?<><p style={{margin:'0 0 7px'}}>v{manifest.version} · {sizes(manifest.bytes)} · {manifest.parts.length} 片，每片不超过 24 MiB</p><p style={{fontSize:12,color:'#bec8b9',lineHeight:1.7,overflowWrap:'anywhere',margin:0}}>完整 ZIP SHA-256：{manifest.sha256}</p></>:<p>{manifestError||'正在读取…'}</p>}
    {manifestError&&manifest&&<p role="alert" style={{color:'#ffbd9e'}}>{manifestError}</p>}
   </section>
   <form onSubmit={startUpload} autoComplete="off" style={panelStyle}>
    <label style={{display:'block',fontWeight:600,fontSize:14}}>维护令牌<input aria-label="维护令牌" type="password" name="release-maintenance-token" autoComplete="off" spellCheck={false} value={token} onChange={event=>setToken(event.target.value)} disabled={busy} style={inputStyle}/></label>
    <label style={{display:'block',fontWeight:600,fontSize:14,marginTop:18}}>完整源码 ZIP<input aria-label="选择完整源码 ZIP" type="file" accept=".zip,application/zip,application/x-zip-compressed" disabled={busy} onChange={event=>{setArchive(event.target.files?.[0]||null);setComplete(false);setError('');setUploadedBytes(0);}} style={inputStyle}/></label>
    {archive&&<p style={{fontSize:12,lineHeight:1.7,color:'#bec8b9',overflowWrap:'anywhere'}}>{archive.name} · {sizes(archive.size)}</p>}
    <p style={{fontSize:12,lineHeight:1.8,color:'#bec8b9'}}>按顺序处理分片，每片先校验再上传。中断后可以重试，服务器会复用已存在且哈希一致的分片。完成后须通过真实下载入口的 HEAD 检查。</p>
    <div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
     <button type="submit" disabled={busy||!archive||!token.trim()} style={{...buttonStyle,opacity:(busy||!archive||!token.trim()) ? .5 : 1}}>{busy?'正在处理…':error?'重新核验并重试':'核验并上传'}</button>
     {busy?<button type="button" onClick={()=>active.current?.abort()} style={{...buttonStyle,background:'#4b4e46'}}>停止上传</button>:<button type="button" onClick={()=>setToken('')} disabled={!token} style={{...buttonStyle,background:'#4b4e46',opacity:token?1:.5}}>清除令牌</button>}
    </div>
   </form>
   <section style={panelStyle} aria-label="上传进度" aria-busy={busy}>
    <h2 style={{fontSize:18,margin:'0 0 12px'}}>上传进度 · {percentage}%</h2>
    <progress aria-label="源码分片上传进度" value={uploadedBytes} max={manifest?.bytes||1} style={{width:'100%',height:12,accentColor:'#b7ce7a'}}/>
    <p role="status" aria-live="polite" style={{fontSize:13,lineHeight:1.8,overflowWrap:'anywhere'}}>{phase}</p>
    {manifest&&<p style={{fontSize:12,color:'#bec8b9'}}>已确认 {sizes(uploadedBytes)} / {sizes(manifest.bytes)}{currentPart?` · 当前第 ${currentPart} 片`:''}</p>}
    {error&&<p role="alert" style={{padding:12,border:'1px solid #a36e55',background:'#442d24',color:'#ffd1b4',fontSize:13,lineHeight:1.8,overflowWrap:'anywhere'}}>{error}</p>}
    {manifest&&<ol style={{paddingLeft:24,fontSize:12,lineHeight:1.9}}>{manifest.parts.map((part,index)=><li key={part.file} style={{overflowWrap:'anywhere',color:partStates[index]==='done'?'#d3e9a1':'#c2c9bc'}}>{part.file} · {sizes(part.bytes)} · {statusNames[partStates[index]||'pending']}</li>)}</ol>}
    {complete&&<a href={SOURCE_PATH} download style={{display:'inline-block',...buttonStyle,textDecoration:'none'}}>下载已核验的完整 ZIP</a>}
   </section>
   <p style={{fontSize:12,color:'#a5b09f',lineHeight:1.8}}>此维护入口不加入主导航。关闭页面会丢弃令牌；请勿把令牌写入网址或发送给其他人。</p>
  </div>
 </main>;
}

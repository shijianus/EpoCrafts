'use client';
import {memo,useEffect,useRef,useState,type CSSProperties} from 'react';
import {assembleSecondaryPose} from './SecondaryEntityPoses';
import {ARMOR, ARMOR_SLOTS} from '../../game/armor.mjs';
import {GAME_SPEED,gameDurationMs} from '../../game/time.mjs';

type TextureEntry={url:string,itemUrl?:string,blockUrl?:string,width?:number,height?:number,frameWidth?:number,frameHeight?:number,frames?:number,animated?:boolean,tint?:string,fps?:number,ticksPerFrame?:number};
type EntityLayer={texture:string,model:string,geometry?:string,textureWidth?:number,textureHeight?:number,opacity?:number};
type EntityEntry=EntityLayer&{layers?:EntityLayer[]};
type Manifest={gameTextures?:Record<string,TextureEntry>,entities?:Record<string,EntityEntry>};
let manifestPromise:Promise<Manifest>|null=null;
let loadedTextures:Manifest['gameTextures'];
const imageCache=new Map<string,Promise<HTMLImageElement>>(),modelCache=new Map<string,Promise<any>>();
function manifest(){if(!manifestPromise)manifestPromise=fetch('/assets/minecraft/manifest.json').then(r=>{if(!r.ok)throw new Error('原版材质清单尚未就绪');return r.json() as Promise<Manifest>;}).catch(e=>{manifestPromise=null;throw e;});return manifestPromise;}
function image(url:string){let p=imageCache.get(url);if(!p){p=new Promise<HTMLImageElement>((resolve,reject)=>{const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(new Error('材质加载失败'));im.src=url;});imageCache.set(url,p);}return p;}
// Keep the small mining sprites in memory. Reusing an HTTP URL in a new img
// can otherwise revalidate the texture in the middle of a crack frame.
const miningSprites=new Map<string,string>();
export async function preloadBlockTextures(kinds:readonly string[]){
 const {gameTextures}=await manifest();
 loadedTextures=gameTextures;
 await Promise.allSettled(kinds.map(async kind=>{
  const entry=gameTextures?.[kind];
  if(!entry)return;
  const url=entry.blockUrl||entry.url;
  if(miningSprites.has(url))return;
  const sprite=await image(url);
  if(miningSprites.has(url))return;
  const canvas=document.createElement('canvas');
  canvas.width=sprite.naturalWidth;canvas.height=sprite.naturalHeight;
  const ctx=canvas.getContext('2d');
  if(!ctx)return;
  ctx.drawImage(sprite,0,0);
  miningSprites.set(url,canvas.toDataURL());
 }));
}
function model(url:string){let p=modelCache.get(url);if(!p){p=fetch(url).then(r=>{if(!r.ok)throw new Error('模型加载失败');return r.json();});modelCache.set(url,p);}return p;}
import {findTexture} from '../../game/finds.mjs';
const alias:Record<string,string>={end_stone:'endstone',redstone_ore:'redstone',lapis_ore:'lapis',copper_ore:'copper',iron_ore:'iron',gold_ore:'gold',diamond_ore:'diamond',emerald_ore:'emerald',coal_ore:'coal',mineral:'stone',empty:'stone',mining:'crack_4',miner:'steve',small_shield:'shield',water_bucket:'bucket_water',lava_bucket:'bucket_lava'};
const basic:Record<string,string>={stone:'stone',dirt:'dirt',sand:'sand',red_sand:'red_sand',bedrock:'bedrock',deepslate:'deepslate/deepslate',netherrack:'netherrack',endstone:'end_stone',moss:'moss_block',dripstone:'dripstone_block',sculk:'sculk',terracotta:'hardened_clay',sandstone:'sandstone_normal',obsidian:'obsidian',basalt:'basalt_side',soul_sand:'soul_sand',crimson:'crimson_nylium_top',warped:'warped_nylium_top',web:'web',tnt:'tnt_side',water:'water_still_grey',lava:'lava_still',portal:'portal'};
export const MinecraftTexture=memo(function MinecraftTexture({kind,asBlock=false,size=32,animated=true,className='',style,title,mining=false}:{kind:string,asBlock?:boolean,size?:number|string,animated?:boolean,className?:string,style?:CSSProperties,title?:string,mining?:boolean}){
 const key=alias[kind]||kind;
 const [textures,setTextures]=useState(()=>loadedTextures);
 const [failed,setFailed]=useState(false);
 useEffect(()=>{
  if(textures)return;
  let live=true;
  void manifest().then(m=>{loadedTextures=m.gameTextures;if(live)setTextures(loadedTextures);}).catch(()=>{if(live)setFailed(true);});
  return()=>{live=false;};
 },[textures]);
 const entry=textures?.[key];
 const isFluid=['water','lava','portal'].includes(key);
 const url=findTexture(key)||(entry?((asBlock||isFluid)?(entry.blockUrl||entry.url):(entry.itemUrl||entry.url)):basic[key]?`/assets/minecraft/blocks/${basic[key]}.png`:null);
 const frames=entry?.animated||isFluid?Math.max(1,entry?.frames||(isFluid?32:(entry?.height||16)/(entry?.frameHeight||entry?.width||16))):1;
 const fps=entry?.fps||(entry?.ticksPerFrame?20/entry.ticksPerFrame:10);
 const tint=entry?.tint||(key==='water'&&url?.includes('water_still_grey')?'#427bd6':undefined);
 const dimensions:CSSProperties={width:size,height:size,...style};
 if(!url)return <span className={`mc-texture mc-texture-loading ${className}`} style={dimensions} role="img" aria-label={title||key} title={title}/>;
 // The source torch occupies only two of sixteen horizontal pixels. Crop its
 // transparent padding in presentation so a placed torch reads at board scale.
 if(key==='torch')return <span className={`mc-texture mc-torch-sprite ${className}`} style={dimensions} role="img" aria-label={title||'火把'} title={title}><span className="mc-torch-core" style={{backgroundImage:`url('${url}')`}}/><i className="mc-torch-flame"/><i className="mc-torch-ember"/></span>;
 if(frames>1||isFluid)return <span className={`mc-texture mc-block-texture mc-${key} ${animated&&frames>1?'mc-animated-texture':''} ${className}`} style={{...dimensions,backgroundImage:`url('${url}')`,backgroundSize:`100% ${frames*100}%`,backgroundColor:tint,backgroundBlendMode:tint?'multiply':undefined,'--texture-frames':frames,'--texture-duration':`${frames/fps}s`,'--texture-end':`${frames>1?100*frames/(frames-1):100}%`} as CSSProperties} role="img" aria-label={title||key} title={title}/>;
 const sprite=mining?miningSprites.get(url):undefined;
 return <img src={sprite||url} decoding={mining?'sync':undefined} data-texture-source={sprite?url:undefined} alt={title||''} title={title} draggable={false} className={`mc-texture ${asBlock?'mc-block-texture':''} mc-${key} ${className}`} style={dimensions} onError={()=>setFailed(true)} data-texture-unavailable={failed||undefined}/>;
});

type V=[number,number,number];type P={x:number,y:number,z:number};type Face={points:V[],uv:number[],light:number,depth?:number,screen?:P[]};
function rotate(p:V,pivot:V,angles:V):V{let [x,y,z]=p.map((v,i)=>v-pivot[i]) as V;let r=(angles[0]||0)*Math.PI/180,c=Math.cos(r),s=Math.sin(r);[y,z]=[y*c-z*s,y*s+z*c];r=(angles[1]||0)*Math.PI/180;c=Math.cos(r);s=Math.sin(r);[x,z]=[x*c+z*s,-x*s+z*c];r=(angles[2]||0)*Math.PI/180;c=Math.cos(r);s=Math.sin(r);[x,y]=[x*c-y*s,x*s+y*c];return [x+pivot[0],y+pivot[1],z+pivot[2]];}
function normalizeGeometry(raw:any,id?:string){if(raw['minecraft:geometry'])return raw['minecraft:geometry'].find((g:any)=>g.description?.identifier===id)||raw['minecraft:geometry'][0];if(raw.bones)return raw;return raw[id||'']||Object.entries(raw).find(([k,v])=>k.startsWith('geometry.')&&(v as any).bones)?.[1];}
/**
 * The original Bedrock dragon file is a parts kit: its game renderer creates the
 * repeated neck/tail and attaches independent wing/leg parts at runtime. This is
 * a neutral WEB DISPLAY POSE, not an implementation of Minecraft's flight AI or
 * original animation. Only copied part positions, hierarchy and pose change;
 * every source cube size and UV rectangle, and the source asset, stay intact.
 */
function assembleDragonDisplayPose(geometry:any){
 const originals=new Map<string,any>((geometry.bones||[]).map((b:any)=>[b.name,b]));
 if(!originals.has('wing')||!originals.has('neck'))return geometry;
 const bones:any[]=[];
 function part(sourceName:string,name:string,pivot:V,rotation:V=[0,0,0],parent?:string,reflect=false){
  const source=originals.get(sourceName);if(!source)return;
  const b=structuredClone(source),old:V=b.pivot||[0,24,0],offset=pivot.map((n,i)=>n-old[i]) as V;
  b.name=name;b.pivot=[...pivot];b.rotation=rotation;delete b.bind_pose_rotation;
  if(parent)b.parent=parent;else delete b.parent;
  b.cubes=(b.cubes||[]).map((cube:any)=>{
   const c={...cube,origin:cube.origin.map((n:number,i:number)=>n+offset[i])};
   if(cube.pivot)c.pivot=cube.pivot.map((n:number,i:number)=>n+offset[i]);
   // Reflection is a display transform of the original part, including its box UV.
   if(reflect){c.origin[0]=2*pivot[0]-c.origin[0]-c.size[0];c.mirror=!(c.mirror??b.mirror??false);if(c.pivot)c.pivot[0]=2*pivot[0]-c.pivot[0];}
   return c;
  });
  bones.push(b);return b;
 }
 part('body','body',[0,20,8]);
 // Wings extend in both directions. The independent tips use the [0,24,0]
 // reference origin and attach at the outer endpoints of the upper wing rods.
 part('wing','wing',[-12,19,2],[-4.3,0,-8],'body');
 part('wing1','wing1',[12,19,2],[-4.3,0,8],'body',true);
 part('wingtip','wingtip',[-68,19,2],[0,0,-5],'wing');
 part('wingtip1','wingtip1',[68,19,2],[0,0,5],'wing1',true);
 // Five original neck pieces meet along a gently raised ten-unit chain.
 const angle=12*Math.PI/180,step:V=[0,Math.sin(angle)*10,-Math.cos(angle)*10];
 for(let i=0;i<5;i++)part('neck',`neck${i+1}`,[0,13+step[1]*i,-13+step[2]*i],[12,0,0],'body');
 const end:V=[0,13+step[1]*4.5,-13+step[2]*4.5];
 const head:V=[0,end[1],end[2]-6];
 part('head','head',head,[0,0,0],'body');
 part('jaw','jaw',[0,head[1]-4,head[2]-8],[6,0,0],'head');
 // The original entity definition also generates twelve tail pieces from neck.
 let tail:V=[0,10,61];
 for(let i=0;i<12;i++){
  const yaw=180-i*2.6;part('neck',`tail${i+1}`,tail,[0,yaw,0],'body');
  const a=yaw*Math.PI/180;tail=[tail[0]-Math.sin(a)*10,tail[1],tail[2]-Math.cos(a)*10];
 }
 // Attach knees and ankles in model space, then let the bone hierarchy carry
 // them with their upper limbs. These static rotations form a relaxed hover.
 for(const right of [false,true]){
  const suffix=right?'1':'',sx=right?1:-1;
  part(`rearleg${suffix}`,`rearleg${suffix}`,[sx*16,8,42],[-57.3,0,0],'body');
  part(`rearlegtip${suffix}`,`rearlegtip${suffix}`,[sx*16,-20,42],[-28.65,0,0],`rearleg${suffix}`);
  part(`rearfoot${suffix}`,`rearfoot${suffix}`,[sx*16,-50,48],[43,0,0],`rearlegtip${suffix}`);
  part(`frontleg${suffix}`,`frontleg${suffix}`,[sx*12,4,2],[-74.5,0,0],'body');
  part(`frontlegtip${suffix}`,`frontlegtip${suffix}`,[sx*12,-16,2],[28.65,0,0],`frontleg${suffix}`);
  part(`frontfoot${suffix}`,`frontfoot${suffix}`,[sx*12,-39,2],[43,0,0],`frontlegtip${suffix}`);
 }
 return {...geometry,bones};
}
function cubeFaces(geometry:any,time:number,type:string):Face[]{
 const bones=geometry?.bones||[];const byName=new Map<string,any>(bones.map((b:any)=>[b.name,b]));const faces:Face[]=[];
 const tr=(point:V,bone:any,cube:any)=>{let p=point;if(cube.rotation)p=rotate(p,cube.pivot||bone.pivot||[0,0,0],cube.rotation);let b=bone;let guard=0;while(b&&guard++<40){const angles=[...(b.rotation||b.bind_pose_rotation||[0,0,0])] as V;
   if(/head/i.test(b.name)&&!['dragon','shield'].includes(type)){angles[1]+=Math.sin(time*.0008)*5;angles[0]+=Math.sin(time*.0012)*2;}
   if(/tentacle/i.test(b.name))angles[0]+=Math.sin(time*.0014+b.name.length)*7;
   if(type==='breeze'&&/^tornado_(bottom|mid|top)$/.test(b.name))angles[1]+=time*.045*(b.name==='tornado_mid'?-1.35:1);
   if(b.rotation||b.bind_pose_rotation||angles.some(Boolean))p=rotate(p,b.pivot||[0,0,0],angles);
   b=b.parent?byName.get(b.parent):null;}return p;};
 for(const bone of bones){for(const cube of bone.cubes||[]){if(cube.visibility===false||cube.size?.some((x:number)=>!Number.isFinite(x)))continue;const [sx,sy,sz]=cube.size||[0,0,0];if([sx,sy,sz].filter(n=>n>0).length<2)continue;const inf=cube.inflate||0;const [ox,oy,oz]=cube.origin||[0,0,0];const x=ox-inf,y=oy-inf,z=oz-inf,X=ox+sx+inf,Y=oy+sy+inf,Z=oz+sz+inf;
   const uv=cube.uv||[0,0];const [u,v]=Array.isArray(uv)?uv:[0,0];
   const definitions:Array<[string,V[],number[],number]>=[
    ['north',[[x,Y,z],[X,Y,z],[X,y,z],[x,y,z]],[u+sz,v+sz,sx,sy],.98],
    ['south',[[X,Y,Z],[x,Y,Z],[x,y,Z],[X,y,Z]],[u+2*sz+sx,v+sz,sx,sy],.76],
    ['east',[[X,Y,z],[X,Y,Z],[X,y,Z],[X,y,z]],[u+sz+sx,v+sz,sz,sy],.82],
    ['west',[[x,Y,Z],[x,Y,z],[x,y,z],[x,y,Z]],[u,v+sz,sz,sy],.69],
    ['up',[[x,Y,Z],[X,Y,Z],[X,Y,z],[x,Y,z]],[u+sz,v,sx,sz],1],
    ['down',[[x,y,z],[X,y,z],[X,y,Z],[x,y,Z]],[u+sz+sx,v,sx,sz],.62]
   ];
   for(const [name,points,defaultUV,light]of definitions){let rect=defaultUV;if(!Array.isArray(uv)){const f=uv[name];if(!f)continue;rect=[...(f.uv||[0,0]),...(f.uv_size||defaultUV.slice(2))];}if(cube.mirror??bone.mirror){rect=[rect[0]+rect[2],rect[1],-rect[2],rect[3]];}faces.push({points:points.map(p=>tr(p,bone,cube)),uv:rect,light});}
 }}return faces;
}
function project(p:V,yaw:number,pitch:number):P{const xx=p[0]*Math.cos(yaw)+p[2]*Math.sin(yaw),zz=-p[0]*Math.sin(yaw)+p[2]*Math.cos(yaw);return{x:xx,y:-p[1]*Math.cos(pitch)-zz*Math.sin(pitch),z:zz*Math.cos(pitch)-p[1]*Math.sin(pitch)};}
// Shade the atlas itself so transparent skin layers and wing membranes stay transparent.
const tintedAtlasCache=new WeakMap<HTMLImageElement,Map<string,HTMLCanvasElement>>();
function tintedAtlas(texture:HTMLImageElement,light:number,hit:number):CanvasImageSource{
 const flash=Math.round(Math.max(0,hit)*5)/5;
 if(light===1&&!flash)return texture;
 let variants=tintedAtlasCache.get(texture);if(!variants){variants=new Map();tintedAtlasCache.set(texture,variants);}
 const key=`${light}:${flash}`;const cached=variants.get(key);if(cached)return cached;
 const atlas=document.createElement('canvas');atlas.width=texture.width;atlas.height=texture.height;const ctx=atlas.getContext('2d');if(!ctx)return texture;
 ctx.imageSmoothingEnabled=false;ctx.drawImage(texture,0,0);ctx.globalCompositeOperation='source-atop';
 if(light<1){ctx.fillStyle=`rgba(0,0,0,${1-light})`;ctx.fillRect(0,0,atlas.width,atlas.height);}
 if(flash){ctx.fillStyle=`rgba(255,62,40,${flash*.5})`;ctx.fillRect(0,0,atlas.width,atlas.height);}
 variants.set(key,atlas);return atlas;
}
function paintFace(ctx:CanvasRenderingContext2D,texture:HTMLImageElement,face:Face,scaleUVX:number,scaleUVY:number,hit:number){
 let pts=face.screen!;let [u,v,uw,vh]=face.uv;u*=scaleUVX;uw*=scaleUVX;v*=scaleUVY;vh*=scaleUVY;if(!uw||!vh)return;
 if(uw<0){u+=uw;uw=-uw;pts=[pts[1],pts[0],pts[3],pts[2]];}if(vh<0){v+=vh;vh=-vh;pts=[pts[3],pts[2],pts[1],pts[0]];}
 const [a,b,,d]=pts;ctx.save();ctx.beginPath();ctx.moveTo(pts[0].x,pts[0].y);for(const p of pts.slice(1))ctx.lineTo(p.x,p.y);ctx.closePath();ctx.clip();ctx.transform((b.x-a.x)/uw,(b.y-a.y)/uw,(d.x-a.x)/vh,(d.y-a.y)/vh,a.x,a.y);ctx.drawImage(tintedAtlas(texture,face.light,hit),u,v,uw,vh,0,0,uw,vh);ctx.restore();
}
type ArmorBone={name:string;parent?:string;inflate?:number;reset?:boolean;cubes?:Array<{inflate?:number}>};
type ArmorGeometry={bones:ArmorBone[];texturewidth:number;textureheight:number};
function equippedGeometry(source:Record<string,ArmorGeometry>,slot:string){
 const base='geometry.player.armor.base';
 const layer=`geometry.player.armor${slot==='leggings'?2:1}`;
 const geometry=source[base];
 const shell=new Map(source[`${layer}:${base}`].bones.map(bone=>[bone.name,bone]));
 const hidden=new Set(source[`geometry.player.armor.${slot}:${layer}`].bones.filter(bone=>bone.reset).map(bone=>bone.name));
 return {...geometry,bones:geometry.bones.map(bone=>({...bone,cubes:hidden.has(bone.name)?[]:bone.cubes?.map(cube=>({...cube,inflate:shell.get(bone.name)?.inflate??cube.inflate}))}))};
}

export function MinecraftEntity({type,width=160,height=180,hitKey,attacking=false,interactive=false,onClick,className='',label,armor}:{type:string,width?:number,height?:number,hitKey?:number|string,attacking?:boolean,interactive?:boolean,onClick?:()=>void,className?:string,label?:string,armor?:Readonly<Record<string,string>>}){
 const key=alias[type]||type;const canvas=useRef<HTMLCanvasElement|null>(null),hitAt=useRef(0),lastHit=useRef(hitKey),attackRef=useRef(attacking);attackRef.current=attacking;
 const armorKey=key==='steve'?ARMOR_SLOTS.map(slot=>armor?.[slot.id]||'').join('|'):'';
 const wornLayers=useRef<Array<{geo:ArmorGeometry;skin:HTMLImageElement;tw:number;th:number;opacity:number}>>([]);
 const redrawPreview=useRef<(() => void)|null>(null);
 const [loaded,setLoaded]=useState(false),[failed,setFailed]=useState(false);
 useEffect(()=>{
  let live=true;
  const pieces=armorKey.split('|').filter(Boolean).map(id=>ARMOR[id]).filter(Boolean);
  if(!pieces.length){wornLayers.current=[];redrawPreview.current?.();return;}
  void model('/assets/minecraft/models/entity/player_armor.json').then(source=>Promise.all(pieces.map(async piece=>{
   const skin=await image(`/assets/minecraft/entity/armor/${piece.material}_${piece.slot==='leggings'?2:1}.png`);
   const geo=equippedGeometry(source,piece.slot);
   return {geo,skin,tw:skin.width,th:skin.height,opacity:1};
  }))).then(layers=>{if(live){wornLayers.current=layers;redrawPreview.current?.();}}).catch(()=>{if(live){wornLayers.current=[];redrawPreview.current?.();}});
  return()=>{live=false;};
 },[armorKey]);
 useEffect(()=>{if(lastHit.current!==hitKey){lastHit.current=hitKey;hitAt.current=performance.now();}},[hitKey]);
 useEffect(()=>{let cancelled=false,raf=0;setLoaded(false);setFailed(false);
  void manifest().then(async m=>{const entry=m.entities?.[key];if(!entry)throw new Error('缺少原版实体');const [raw,skin]=await Promise.all([model(entry.model),image(entry.texture)]);if(cancelled)return;const original=normalizeGeometry(raw,entry.geometry);if(!original?.bones)throw new Error('实体模型格式无效');const geo=key==='dragon'?assembleDragonDisplayPose(original):['spider','blaze'].includes(key)?{...original,bones:assembleSecondaryPose(key,original.bones)}:original;const node=canvas.current,ctx=node?.getContext('2d');if(!node||!ctx)return;const dpr=Math.min(2,window.devicePixelRatio||1);node.width=Math.round(width*dpr);node.height=Math.round(height*dpr);ctx.imageSmoothingEnabled=false;
   const tw=entry.textureWidth||geo.description?.texture_width||geo.texturewidth||skin.width,th=entry.textureHeight||geo.description?.texture_height||geo.textureheight||skin.height;
   const extraLayers=await Promise.all((entry.layers||[]).map(async layer=>{const [rawLayer,layerSkin]=await Promise.all([model(layer.model),image(layer.texture)]);const layerGeo=normalizeGeometry(rawLayer,layer.geometry);if(!layerGeo?.bones)throw new Error('实体分层模型格式无效');return {geo:layerGeo,skin:layerSkin,tw:layer.textureWidth||layerSkin.width,th:layer.textureHeight||layerSkin.height,opacity:layer.opacity??1};}));
   if(cancelled)return;
   const renderLayers=[{geo,skin,tw,th,opacity:1},...extraLayers];setLoaded(true);
   const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;let last=0;
   const render=(time:number)=>{if(cancelled)return;if(time-last<45&&!reduced){raf=requestAnimationFrame(render);return;}last=time;const phase=time*GAME_SPEED;const hit=Math.max(0,1-(time-hitAt.current)/gameDurationMs(430));const swing=attackRef.current?Math.sin(phase*.018)*.15:0;const yaw=key==='shield'?.35:(key==='dragon'?-.55:-.35)+Math.sin(phase*.00065)*.04+swing,pitch=key==='dragon'?.7:.12;
    const projected=[...renderLayers,...wornLayers.current].flatMap(layer=>cubeFaces(layer.geo,reduced?0:phase,key).map(f=>({...f,skin:layer.skin,tw:layer.tw,th:layer.th,opacity:layer.opacity,screen:f.points.map(p=>project(p,yaw,pitch))})));const all=projected.flatMap(f=>f.screen);if(!all.length)return;const xs=all.map(p=>p.x),ys=all.map(p=>p.y),minx=Math.min(...xs),maxx=Math.max(...xs),miny=Math.min(...ys),maxy=Math.max(...ys);const fit=Math.min((width-12)/(maxx-minx||1),(height-14)/(maxy-miny||1));const bob=reduced?0:Math.sin(phase*.0018)*(key==='ghast'?3:1.2);const recoil=hit>0?Math.sin(hit*18)*hit*3:0;const top=['dragon','spider'].includes(key)?(height-(maxy-miny)*fit)/2:6;
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);ctx.imageSmoothingEnabled=false;ctx.save();ctx.fillStyle='rgba(0,0,0,.27)';ctx.beginPath();ctx.ellipse(width/2,height-7,width*.27,Math.max(2,height*.023),0,0,Math.PI*2);ctx.fill();ctx.restore();
    const draw=projected.filter(f=>{const [a,b,c]=f.screen;return (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)>0;});draw.sort((a,b)=>b.screen.reduce((n,p)=>n+p.z,0)-a.screen.reduce((n,p)=>n+p.z,0));for(const f of draw){f.screen=f.screen.map(p=>({x:(p.x-(minx+maxx)/2)*fit+width/2+recoil,y:(p.y-miny)*fit+top+bob,z:p.z}));ctx.globalAlpha=f.opacity;paintFace(ctx,f.skin,f,f.skin.width/f.tw,f.skin.height/f.th,hit);ctx.globalAlpha=1;}if(!reduced)raf=requestAnimationFrame(render);
   };if(reduced)redrawPreview.current=()=>{cancelAnimationFrame(raf);raf=requestAnimationFrame(render);};raf=requestAnimationFrame(render);
  }).catch(()=>{if(!cancelled)setFailed(true);});return()=>{cancelled=true;redrawPreview.current=null;cancelAnimationFrame(raf);};
 },[key,width,height]);
 const content=<><canvas ref={canvas} width={width} height={height} style={{width,height}} className="mc-entity-canvas" aria-label={label||key} role="img"/>{!loaded&&<span className="mc-entity-loading">{failed?'模型未就绪':'加载实体…'}</span>}</>;
 return interactive?<button type="button" className={`mc-entity ${className}`} onClick={onClick} aria-label={label||`与${key}交互`} style={{width,height}}>{content}</button>:<span className={`mc-entity ${className}`} style={{width,height}} onClick={onClick}>{content}</span>;
}

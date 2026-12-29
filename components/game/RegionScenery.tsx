'use client';
import {memo,useId} from 'react';
import {regionScenery,scenerySeed} from '../../game/region-scenery.mjs';
import '../../app/region-scenery.css';

type Region=Record<string,any>;
type PieceProps={x:number,y:number,w?:number,h?:number,fill?:string,top?:string,side?:string,depth?:number};
/** The three faces share edges exactly; height includes the visible top face. */
function Rock({x,y,w=46,h=46,fill='#56645b',top=fill,side=fill,depth=10}:PieceProps){
 const d=Math.min(depth,h*.42),upper=`M${x} ${y+d}l${d} -${d}h${w}l-${d} ${d}z`,edge=`M${x+w} ${y+d}l${d} -${d}v${h-d}l-${d} ${d}z`;
 return <g className="scenery-block">
  <path d={`M${x+4} ${y+h}h${w+d}l-4 6H${x}z`} fill="#080b0a" opacity=".45"/>
  <path d={edge} fill={side}/><path d={edge} fill="#030909" opacity=".39"/>
  <path d={upper} fill={top}/><path d={upper} fill="#f1ead1" opacity=".15"/>
  <path d={`M${x} ${y+d}h${w}v${h-d}H${x}z`} fill={fill}/>
  <path d={`M${x+1} ${y+d+1}h${w-2}M${x+1} ${y+d+1}v${h-d-2}`} fill="none" stroke="#edf1d7" strokeOpacity=".17" strokeWidth="1.5"/>
  <path d={`M${x} ${y+h-2}h${w}M${x+w-1} ${y+d}v${h-d}`} stroke="#080e0c" strokeOpacity=".32" strokeWidth="2"/>
 </g>;
}
function Crystal({x,y,scale=1,flip=false}:{x:number,y:number,scale?:number,flip?:boolean}){return <g transform={`translate(${x} ${y}) scale(${scale} ${flip?-scale:scale})`}><path d="M-22 20l-9 -42 10 -15 14 16 7 33 5 -65 13 -17 14 18 -5 65 16 -39 11 3 7 13 -23 46z" fill="#9d78c9" stroke="#d4b9f1" strokeWidth="2"/><path d="M18 -70l14 18-5 65-10 11zM-21 -37l14 16 7 33-12 10zM51 -27l7 13-23 46-8-10z" fill="#4d396e" opacity=".65"/><path d="M5 12l13 -82 3 87M-20 -33l13 53M51 -27l-24 49" stroke="#eee5ff" strokeWidth="3" opacity=".7"/></g>}
function Vine({x,y,length=120,side=1,berries=false}:{x:number,y:number,length?:number,side?:number,berries?:boolean}){return <g transform={`translate(${x} ${y}) scale(${side} 1)`}><path d={`M0 0v28h9v25h-5v${length-53}`} fill="none" stroke="#506e39" strokeWidth="5"/>{Array.from({length:Math.floor(length/24)},(_,i)=><g key={i} transform={`translate(${i%2?4:0} ${i*24+20})`}><path d={i%2?'M0 0h18v8H9v6H0z':'M0 0h-18v8h9v6h9z'} fill={i%2?'#6b9d4d':'#84ac5f'}/>{berries&&i%2===0&&<><rect x="-16" y="13" width="7" height="9" fill="#eebd58"/><rect x="-14" y="14" width="3" height="3" fill="#fff1a0"/></>}</g>)}</g>}
function Flame({x,y,soul=false}:{x:number,y:number,soul?:boolean}){return <g transform={`translate(${x} ${y})`}><path d="M-28 -10h14v-18h29v15h16v40H18v18h-35V30h-17z" fill={soul?'#6be4e2':'#ffc26e'} opacity=".12"/><path d="M-9 19v-12h5v-13h5v-9h5v12h6v20h-4v10z" fill={soul?'#4ab4cb':'#d68237'}/><path d="M-3 18V6h5v-8h4v20z" fill={soul?'#bcffff':'#ffe7a0'}/><path d="M-5 21h10v23H-5z" fill="#69503b"/><path d="M-4 24h3v16h-3z" fill="#ae9060"/></g>}
function Pool({x,y,w=90,h=30}:{x:number,y:number,w?:number,h?:number}){return <g><path d={`M${x-5} ${y}h${w+10}v${h-6}l-14 12h-${w-18}l-14-12z`} fill="#233e3f"/><path d={`M${x} ${y+3}h${w}v${h-12}h-13v9h-${w-26}v-9H${x}z`} fill="#487e87"/><path d={`M${x+10} ${y+9}h${w-24}m-${w-39} 9h${w-48}`} stroke="#a1c4bc" strokeWidth="3" opacity=".6"/><path d={`M${x+13} ${y+h}h${w-26}v6h-${w-26}z`} fill="#152b32"/></g>}
function Fungi({x,y,mirror=false,warped=false,cap,stem,scale=1}:{x:number,y:number,mirror?:boolean,warped?:boolean,cap:string,stem:string,scale?:number}){return <g transform={`translate(${x} ${y}) scale(${mirror?-scale:scale} ${scale})`}>
 <Rock x={-12} y={-116} w={18} h={116} depth={7} fill={stem}/><path d="M-12 -108h18V0h-18z" fill={warped?'#4b7881':'#965c70'} opacity=".6"/><path d="M-9 -5v-90h4v90" fill={warped?'#64a4aa':'#b87b83'} opacity=".6"/>
 <Rock x={-53} y={-126} w={91} h={32} depth={9} fill={cap}/><Rock x={-31} y={-142} w={48} h={22} depth={9} fill={cap}/>
 <path d="M-39 -94h18v9H9v-9h22" fill="none" stroke="#17242a" strokeWidth="6"/><rect x="-24" y="-110" width="8" height="8" fill="#ecd99e"/><rect x="10" y="-105" width="6" height="7" fill="#d7b479"/><Vine x={-35} y={-91} length={68} side={-1}/>
 </g>;}

const TOP_TEXTURE:Record<string,string>={surface:'grass_top.png',sand:'sandstone_top.png',deep:'deepslate/deepslate_top.png',ancient_city:'deepslate/deepslate_top.png',basalt:'basalt_top.png'};
const SIDE_TEXTURE:Record<string,string>={lush:'stone.png',warped:'warped_nylium_side.png',crimson:'crimson_nylium_side.png'};
const EXTRA_TEXTURES:Record<string,string[]>={surface:['log_oak.png','log_oak_top.png'],mesa:['hardened_clay_stained_orange.png'],lush:['log_oak.png'],mineshaft:['planks_oak.png','log_oak.png','log_oak_top.png'],trail_ruins:['decorated_pot_side.png','stonebrick_mossy.png'],trial_chamber:['copper_block.png','copper_grate.png','copper_bulb_lit.png','chiseled_tuff.png'],stronghold:['stonebrick_cracked.png'],amethyst_geode:['amethyst_block.png','smooth_basalt.png'],dungeon:['stonebrick_mossy.png'],ancient_city:['sculk.png'],soul:['calcite.png'],end:['obsidian.png']};

/** Static, seeded geology around the interactive 10×10 area.
 * The exterior clip keeps every face and shadow outside the playable board. */
export const RegionScenery=memo(function RegionScenery({region}:{region:Region}){
 const scene=regionScenery(region),uid=useId().replace(/:/g,''),k=scene.key;
 const mirrored=k!=='mineshaft'&&scenerySeed(region)%2===0;
 const materialId=(file:string)=>`scenery-${uid}-${file.replace(/[^a-z0-9]/gi,'-')}`,paint=(file:string)=>`url(#${materialId(file)})`;
 const topTexture=TOP_TEXTURE[k]||scene.texture,sideTexture=SIDE_TEXTURE[k]||scene.texture;
 const textures=[...new Set([scene.texture,topTexture,sideTexture,...(EXTRA_TEXTURES[k]||[]),...(k==='surface'?['stone.png','coal_ore.png','iron_ore.png','planks_oak.png']:[]),...(region.bedrockFloor?['bedrock.png']:[])])];
 const fill=paint(scene.texture),top=paint(topTexture),side=paint(sideTexture),timber=paint('planks_oak.png'),masonry=paint('stonebrick.png');
 const rock=(x:number,y:number,w=46,h=46)=><Rock key={`${x}-${y}`} x={x} y={y} w={w} h={h} fill={side} top={top} side={side}/>;
 const stoneCaves=['cave','deep','surface','sand','mesa','lush','dripstone'].includes(k);
 return <div className={`region-scenery scenery-${k}`} data-scenery={k} data-scenery-feature={scene.feature} data-scenery-label={scene.label} data-bedrock-floor={!!region.bedrockFloor} aria-hidden="true">
  <svg viewBox="0 0 800 800" preserveAspectRatio="none" focusable="false" shapeRendering="crispEdges">
   <defs>
    {textures.map(file=><pattern key={file} id={materialId(file)} width="48" height="48" patternUnits="userSpaceOnUse"><rect width="48" height="48" fill={scene.stone}/><image href={`/assets/minecraft/blocks/${file}`} width="48" height="48"/>{file==='grass_top.png'&&<rect width="48" height="48" fill="#75a645" opacity=".55"/>}</pattern>)}
    <clipPath id={`scenery-exterior-${uid}`}><path d="M-24-24H824V824H-24zM100 100V700H700V100z" clipRule="evenodd" fillRule="evenodd"/></clipPath>
   </defs>
   <g clipPath={`url(#scenery-exterior-${uid})`} transform={mirrored?'translate(800 0) scale(-1 1)':undefined}>
   {k!=='end'&&<g className="scenery-ledge">
    <path d="M72 92h44V72h164V60h240v12h164v20h44v144h12v328h-12v144h-44v20H116v-20H72V564H60V236h12z" fill={scene.dark}/>
    <path d="M78 96h42V78h560v18h42v140h12v328h-12v140h-42v18H120v-18H78V564H66V236h12z" fill={side} opacity=".78"/>
    <path d="M120 78h560v18H120zM78 96h42v9H78zm602 0h42v9h-42z" fill={top} opacity=".86"/>
    <path d="M120 707h560v15H120zm-42-15h42v12H78zm602 0h42v12h-42z" fill="#0a1013" opacity=".42"/>
   </g>}
   {stoneCaves&&k!=='surface'&&<>
    {rock(25,248,47,k==='deep'?198:121)}{rock(724,393,47,k==='deep'?184:122)}
    <path d="M22 251h52v11H34v101H22zM727 397h43v14h-30v92h-13z" fill={scene.light} opacity=".47"/>
    <path d="M155 53h36v18h-8v26h-9v31h-10V96h-9zM545 51h28v34h-9v35h-7V94h-12z" fill={fill}/>
    <path d="M27 620h51v12H45v19H22zM733 190h33v39h-12v-23h-21z" fill={scene.glow} opacity=".25"/>
   </>}
   {k==='surface'&&<>
    <path d="M120 78h560v7H120zm-42 18h42v7H78zm602 0h42v7h-42z" fill="#83a652" opacity=".52"/>
    <path d="M66 317h34v225H66zm634-60h34v225h-34z" fill={paint('stone.png')}/>
    <path d="M66 542h34v65H78v-43H66zm634-60h34v82h-12v-19h-22z" fill={paint('coal_ore.png')}/>
    <path d="M700 545h22v65h-22z" fill={paint('iron_ore.png')}/>
    <Rock x={70} y={385} w={17} h={153} depth={7} fill={timber}/>
    <Rock x={64} y={373} w={29} h={24} depth={7} fill={timber} top={paint('log_oak_top.png')}/>
    <Flame x={76} y={420}/><Vine x={715} y={102} length={134} side={-1}/>
    <path d="M90 124v42h-7v36h7v37h-7v35m17-58h-10v24" stroke="#785a3c" strokeWidth="4" opacity=".65" fill="none"/>
   </>}
   {k==='cave'&&<>
    <path d="M40 375h13v209h17v41H43v-15H31v-32h9z" fill="#4e8c99" opacity=".85"/><path d="M45 386v172m-6 26v20m19-19v26" stroke="#92bec2" strokeWidth="3"/>
    <Pool x={19} y={634} w={88} h={29}/>
    <Flame x={750} y={290}/><path d="M744 318v28h9v-28z" fill="#7b5b38"/>
    {rock(256,723,74,23)}{rock(503,54,71,29)}
   </>}
   {(k==='sand'||k==='mesa')&&<>
    {rock(31,173,43,83)}{rock(710,272,53,97)}{rock(80,707,180,43)}
    <path d="M31 218h43M714 305h49M90 727h149M718 338h43" stroke={k==='mesa'?'#dda875':'#cbb889'} strokeOpacity=".6" strokeWidth="7"/>
    {k==='mesa'&&<><Rock x={23} y={232} w={48} h={24} fill={paint('hardened_clay_stained_orange.png')}/><Rock x={723} y={349} w={45} h={23} fill={paint('hardened_clay_stained_orange.png')}/></>}
    <path d="M36 409h43v15H26v44h54v12H19v-58zM719 539h52v13h-35v70h40v13h-56z" fill={scene.light} opacity=".4"/>{rock(27,392,33,25)}{rock(740,515,34,31)}
   </>}
   {k==='deep'&&<>
    <path d="M27 215h29v-42h22v17H65v37H49v47H27zM736 428h20v38h-10v25h-18" fill="none" stroke="#a0aab2" strokeOpacity=".38" strokeWidth="4"/>
    {rock(117,718,106,30)}{rock(570,48,90,36)}
    <path d="M35 584v101h11v-83h14v-46" fill="none" stroke="#91a7b0" strokeOpacity=".5" strokeWidth="3"/>
   </>}
   {k==='lush'&&<>
    {rock(24,100,47,79)}{rock(682,49,58,62)}{rock(707,615,53,66)}
    <Vine x={60} y={115} length={221} berries/><Vine x={727} y={86} length={213} side={-1} berries/><Vine x={181} y={51} length={70} berries/>
    <path d="M34 425h21v164H40v36h-17v-48h11z" fill="#4b8d8e"/><path d="M42 439v128" stroke="#a0d4c5" strokeWidth="4" opacity=".8"/><Pool x={27} y={699} w={152} h={32}/>
    <Rock x={738} y={449} w={18} h={64} depth={6} fill={paint('log_oak.png')}/><path d="M720 456h34v41h21v71h-15v-54h-18v-47h-22" fill="none" stroke="#8d784c" strokeWidth="8"/><path d="M707 711h31v17h-31zM748 688h22v13h-22z" fill="#d8be9b"/><path d="M697 702h52v13h-52zM741 678h35v14h-35z" fill="#b77664"/>
   </>}
   {k==='dripstone'&&<>
    {[146,236,559,651].map((x,i)=><g key={x}><Rock x={x-21} y={45} w={39} h={24} fill={fill}/><path d={`M${x-18} 59h38v14h-8v${20+i%2*22}h-8v28h-7v-30h-8V73h-7z`} fill={fill}/><path d={`M${x+12} 68v${25+i%2*22}h-8v28h-4V68z`} fill="#302921" opacity=".4"/><path d={`M${x-9} 69v${26+i%2*22}`} stroke="#cec0a3" strokeOpacity=".5" strokeWidth="3"/></g>)}
    <path d="M22 689h25v-44h9v-46h9v-37h7v48h10v48h12v43H22zM709 725h14v-47h11v-57h9v-27h8v51h12v48h14v32z" fill={fill}/>
    <path d="M68 606h7v53h12v31H74v-26H68zM744 628h7v57h14v30h-13v-24h-8z" fill="#322b25" opacity=".45"/>
    <Pool x={203} y={718} w={179} h={30}/><path d="M38 333h19v189H38z" fill="#477e8f"/><path d="M48 354v143" stroke="#8ebdcc" strokeWidth="3"/>
   </>}
   {k==='mineshaft'&&<>
    <Rock x={48} y={75} w={33} h={650} fill={paint('log_oak.png')} top={paint('log_oak_top.png')} depth={8}/><Rock x={712} y={75} w={33} h={650} fill={paint('log_oak.png')} top={paint('log_oak_top.png')} depth={8}/><Rock x={47} y={48} w={706} h={42} fill={timber} depth={9}/>
    <path d="M81 121l58 -42h-24l-34 22zM717 121l-58 -42h24l34 22z" fill={timber} stroke="#30251a" strokeWidth="3"/><path d="M49 375h32v15H49zM716 375h29v15h-29zM49 146h32v12H49zM716 146h29v12h-29z" fill="#4d5149"/><path d="M55 379h4v4h-4zM72 379h4v4h-4zM722 379h4v4h-4zM738 379h4v4h-4z" fill="#c3c3b1"/>
    {!region.railNetwork&&<g className="scenery-legacy-transport">
     <path d="M101 726h599" stroke="#6f583a" strokeWidth="42"/>{Array.from({length:12},(_,i)=><path key={i} d={`M${119+i*49} 704v45`} stroke="#997b4d" strokeWidth="9"/>)}<path d="M101 714h599M101 739h599" stroke="#a7abad" strokeWidth="5"/>
     <Rock x={21} y={496} w={49} h={47} depth={9} fill="#656b69" top="#2b3330" side="#656b69"/><path d="M30 508h31v4H30zM28 526h35" stroke="#a2aaa0" strokeWidth="3"/><circle cx="35" cy="549" r="6" fill="#20272a"/><circle cx="66" cy="549" r="6" fill="#20272a"/>
    </g>}
    <path d="M72 111l-24 49m24-49-44 21m44-21-20 71m20-71v80M38 141l31 15m-24 1 26 17" stroke="#c3c3ac" strokeWidth="2" opacity=".8"/>
    <Flame x={71} y={286}/><Flame x={730} y={577}/>
   </>}
   {k==='trail_ruins'&&<>
    <Rock x={23} y={142} w={28} h={109} fill={fill}/><Rock x={23} y={133} w={62} h={31} fill={fill}/><Rock x={749} y={204} w={28} h={136} fill={fill}/><Rock x={716} y={174} w={56} h={42} fill={fill}/>
    <path d="M29 197h22m17-42h23m631 44h33m-6 84h26M122 732h180m229 0h142" stroke="#748b80" strokeWidth="12"/>
    <Rock x={27} y={588} w={45} h={49} depth={7} fill={paint('decorated_pot_side.png')} top="#46352a"/><Rock x={711} y={674} w={44} h={45} depth={7} fill={paint('decorated_pot_side.png')} top="#46352a"/><path d="M35 585h29v5H35zM719 671h27v5h-27z" fill="#c08b61"/>
    <Rock x={113} y={724} w={93} h={25} fill={paint('stonebrick_mossy.png')}/><Rock x={603} y={723} w={65} h={26} fill={paint('stonebrick_mossy.png')}/>
    <Vine x={56} y={147} length={92}/><Vine x={757} y={257} length={110}/>{rock(397,49,47,33)}
   </>}
   {k==='trial_chamber'&&<>
    <Rock x={29} y={121} w={48} h={563} fill={fill}/><Rock x={714} y={121} w={48} h={563} fill={fill}/><Rock x={69} y={48} w={662} h={35} fill={fill}/>
    {[42,729].map(x=><g key={x}><Rock x={x} y={142} w={27} h={521} depth={7} fill={paint('copper_block.png')}/>{[181,357,573].map(y=><g key={y}><Rock x={x-7} y={y} w={43} h={25} depth={6} fill="#60978a"/><rect x={x+2} y={y+9} width="25" height="12" fill="#b5c995" opacity=".7"/></g>)}</g>)}
    <path d="M88 78h155v-24h311v24h157M107 725h593" fill="none" stroke="#9a6b46" strokeWidth="16"/><path d="M263 56h272" stroke="#8cbca1" strokeWidth="10"/>
    <path d="M24 431h62v62H24z" fill="#f3c67a" opacity=".12"/><Rock x={35} y={436} w={39} h={48} depth={7} fill={paint('copper_bulb_lit.png')} side={paint('copper_block.png')}/><Rock x={718} y={267} w={42} h={60} depth={7} fill={paint('copper_grate.png')} side={paint('copper_block.png')}/><Rock x={318} y={50} w={145} h={32} depth={6} fill={paint('chiseled_tuff.png')}/>
   </>}
   {k==='stronghold'&&<>
    {[27,719].map(x=><g key={x}><Rock x={x} y={175} w={50} h={464} fill={masonry}/><Rock x={x-6} y={152} w={64} h={27} depth={7} fill={paint('stonebrick_cracked.png')}/>{[0,25,50].map(dx=><Rock key={dx} x={x-6+dx} y={129} w={14} h={26} depth={6} fill={masonry}/>)}<path d={`M${x+12} 248v-28h26v28zM${x+12} 422v-28h26v28z`} fill="#101b1d"/><path d={`M${x+12} 248h26v-28M${x+12} 422h26v-28`} fill="none" stroke="#b1b7a0" strokeOpacity=".4" strokeWidth="3"/></g>)}
    <Rock x={101} y={735} w={599} h={15} depth={5} fill={masonry}/><Rock x={129} y={720} w={542} h={15} depth={5} fill={masonry}/><Rock x={163} y={705} w={474} h={15} depth={5} fill={masonry}/>
    <Rock x={32} y={491} w={45} h={91} depth={6} fill="#14201d"/><Rock x={724} y={499} w={45} h={91} depth={6} fill="#14201d"/><image href="/assets/minecraft/blocks/bookshelf.png" x="36" y="501" width="36" height="72"/><image href="/assets/minecraft/blocks/bookshelf.png" x="728" y="509" width="36" height="72"/>
    <Rock x={180} y={53} w={439} h={28} depth={7} fill={masonry}/><Flame x={56} y={334}/><Flame x={748} y={334}/>
   </>}
   {k==='amethyst_geode'&&<>
    <path d="M126 57h548l66 69v548l-66 66H126l-69-66V126z" fill="none" stroke={paint('smooth_basalt.png')} strokeWidth="25"/>
    <path d="M132 79h533l52 53v533l-52 52H132l-53-52V132z" fill="none" stroke={fill} strokeWidth="17"/>
    <path d="M148 92h503l43 55v505l-43 42H147l-55-43V148z" fill="none" stroke={paint('amethyst_block.png')} strokeWidth="19"/>
    {[{x:41,y:233,w:38,h:64},{x:712,y:541,w:38,h:60},{x:170,y:47,w:82,h:34},{x:503,y:714,w:80,h:33},{x:44,y:624,w:39,h:40},{x:710,y:145,w:40,h:41}].map(p=><Rock key={`${p.x}-${p.y}`} {...p} fill={paint('amethyst_block.png')} top={fill} side={fill}/>)}
    <Crystal x={58} y={288}/><Crystal x={748} y={592} scale={.9}/><Crystal x={214} y={58} scale={.75} flip/><Crystal x={542} y={731} scale={.8}/><Crystal x={73} y={666} scale={.64}/><Crystal x={735} y={183} scale={.65}/>
   </>}
   {k==='dungeon'&&<>
    {[28,718].map(x=><g key={x}><Rock x={x} y={226} w={50} h={187} depth={7} fill={fill}/><rect x={x+7} y={242} width="36" height="159" fill="#10201b"/><path d={`M${x+8} 399h34V243`} fill="none" stroke="#a2ab8d" strokeOpacity=".35" strokeWidth="4"/><path d={`M${x+14} 243v155m12-155v155m12-155v155m-30-108h36m-36 61h36`} stroke="#6e7b75" strokeWidth="4"/><Rock x={x-3} y={215} w={55} h={21} depth={6} fill={paint('stonebrick_mossy.png')}/></g>)}
    <path d="M53 450v117m697-117v117" stroke="#8c9b88" strokeWidth="6" strokeDasharray="8 5"/><Flame x={57} y={583}/><Flame x={749} y={583}/><Vine x={84} y={67} length={145}/><Vine x={724} y={631} length={90}/>
    <Rock x={117} y={717} w={577} h={25} depth={7} fill={paint('stonebrick_mossy.png')}/>
   </>}
   {k==='ancient_city'&&<>
    <Rock x={40} y={181} w={33} h={482} fill={fill} top={top}/><Rock x={721} y={181} w={33} h={482} fill={fill} top={top}/><Rock x={37} y={151} w={44} h={34} fill={fill} top={top}/><Rock x={717} y={151} w={44} h={34} fill={fill} top={top}/><Rock x={181} y={43} w={438} h={41} fill={fill} top={top}/>
    <path d="M183 59h438M57 202v432m682-432v432" stroke="#68c6c6" strokeOpacity=".85" strokeWidth="5" strokeDasharray="18 13"/>
    <Rock x={25} y={684} w={52} h={42} fill={paint('sculk.png')}/><Rock x={31} y={631} w={27} h={65} fill={paint('sculk.png')}/><Rock x={722} y={712} w={47} h={36} fill={paint('sculk.png')}/><Rock x={729} y={670} w={23} h={53} fill={paint('sculk.png')}/>
    <Rock x={137} y={714} w={521} h={33} fill={paint('sculk.png')}/><path d="M165 730h93m44 0h82m68 0h163" stroke="#4a919b" strokeWidth="3" opacity=".7"/>
    <Flame x={58} y={322} soul/><Flame x={742} y={492} soul/>
   </>}
   {['nether','basalt','crimson'].includes(k)&&<>
    <path d="M15 113h46v201H43v120h20v155H17zM728 319h48v211h-14v139h-38zM129 714h551v48H129z" fill="#ef862c" opacity=".14"/>
    <path d="M24 119h24v184H32v139h18v144H29v-28H17V422h14V287H24zM739 326h26v196h-14v141h-19v-98h10V438h-3zM133 722h99v12h340v-11h100v25H501v9H225v-10h-92z" fill="#c75c29" stroke="#3a2021" strokeWidth="5"/>
    <path d="M36 131v143m-8 160v108m723-203v170m-2 61v61M250 741h300" stroke="#ffbe5a" strokeWidth="5" opacity=".85"/>
   </>}
   {(k==='crimson'||k==='warped')&&<>
    <Fungi x={48} y={342} warped={k==='warped'} cap={fill} stem={side}/><Fungi x={753} y={524} warped={k==='warped'} cap={fill} stem={side} mirror/><Fungi x={184} y={777} warped={k==='warped'} cap={fill} stem={side} scale={.45}/>
    <path d="M708 696h27v-25h24v55h-13v32h-19v-31h-19z" fill={k==='warped'?'#55968c':'#ad6971'}/><Vine x={692} y={52} length={80} berries/>
   </>}
   {k==='soul'&&<>
    <Rock x={33} y={423} w={14} h={199} depth={6} fill={paint('calcite.png')}/><Rock x={45} y={397} w={14} h={37} depth={6} fill={paint('calcite.png')}/><Rock x={52} y={380} w={24} h={24} depth={6} fill={paint('calcite.png')}/>
    <Rock x={736} y={177} w={14} h={142} depth={6} fill={paint('calcite.png')}/><Rock x={724} y={157} w={14} h={27} depth={6} fill={paint('calcite.png')}/><Rock x={711} y={142} w={24} h={22} depth={6} fill={paint('calcite.png')}/>
    {[450,493,536].map((y,i)=><Rock key={y} x={39} y={y} w={42-i*4} h={14} depth={5} fill={paint('calcite.png')}/>)}{[204,242,280].map((y,i)=><Rock key={y} x={707+i*3} y={y} w={30-i*3} h={14} depth={5} fill={paint('calcite.png')}/>)}
    <path d="M186 727h421" stroke="#4b4646" strokeWidth="26"/><Flame x={66} y={236} soul/><Flame x={748} y={565} soul/><Flame x={570} y={736} soul/>
   </>}
   {k==='basalt'&&<>
    {[{x:20,y:201,w:22,h:153},{x:44,y:143,w:31,h:210},{x:713,y:565,w:30,h:169},{x:748,y:528,w:30,h:197},{x:553,y:46,w:31,h:50}].map(p=><g key={p.x}>{rock(p.x,p.y,p.w,p.h)}<path d={`M${p.x+8} ${p.y+17}v${p.h-23}`} stroke="#a9a2a2" strokeOpacity=".6" strokeWidth="3"/></g>)}
   </>}
   {k==='end'&&<>
    <path d="M78 671l50 46h543l42-53v46l-70 52-77-15-68 29-144-27-118 16-69-23-56 8-33-28z" fill={fill}/><path d="M78 671l50 46h543l42-53v46l-70 52-77-15-68 29-144-27-118 16-69-23-56 8-33-28z" fill="#32263f" opacity=".67"/>
    <path d="M119 78h542l52 44v542l-42 55H128l-50-52V131z" fill={fill}/><path d="M125 718h546v15H151v12H125zM713 147v517l-14 20V136z" fill="#242031" opacity=".4"/>
    {[{x:113,y:65,w:103,h:27},{x:549,y:65,w:104,h:27},{x:74,y:173,w:25,h:69},{x:702,y:366,w:29,h:79},{x:136,y:705,w:101,h:29},{x:496,y:707,w:129,h:28}].map(p=><Rock key={p.x} {...p} fill={fill}/>)}
    <path d="M31 316h52v15H72v17H63v14H48v-15H35zM721 181h57v17h-9v18h-16v11h-17v-21h-15zM723 585h53v18h-11v19h-14v12h-14v-26h-14z" fill={fill}/><path d="M31 316h52v15H72v17H63v14H48v-15H35zM721 181h57v17h-9v18h-16v11h-17v-21h-15zM723 585h53v18h-11v19h-14v12h-14v-26h-14z" fill="#352442" opacity=".6"/>
    <Rock x={24} y={292} w={52} h={28} fill={fill}/><Rock x={717} y={153} w={54} h={32} fill={fill}/><Rock x={721} y={562} w={49} h={28} fill={fill}/>
    <Rock x={39} y={240} w={22} h={70} depth={7} fill={paint('obsidian.png')}/><Rock x={741} y={459} w={25} h={111} depth={8} fill={paint('obsidian.png')}/>
    <path d="M64 422h21v-31h11v-42H86v20H74v35H64zM698 694h22v-48h14v-36h-12v18h-12v35h-12z" fill="#7c637e"/>
    {[{x:31,y:123},{x:758,y:355},{x:149,y:754},{x:583,y:48}].map(p=><path key={p.x} d={`M${p.x} ${p.y}h8v8h-8zM${p.x+12} ${p.y+13}h4v4h-4z`} fill="#cdb1ee"/>)}
   </>}
   {region.bedrockFloor&&<g className="scenery-floor">
    <path d="M84 708h36v-8h560v8h36v27h-36v8H120v-8H84z" fill={paint('bedrock.png')}/>
    <path d="M120 733h560v10H120z" fill="#080a0d" opacity=".58"/>
   </g>}
   </g>
  </svg>
 </div>;
},(previous,next)=>scenerySeed(previous.region)===scenerySeed(next.region)&&previous.region.bedrockFloor===next.region.bedrockFloor&&!!previous.region.railNetwork===!!next.region.railNetwork&&regionScenery(previous.region).key===regionScenery(next.region).key);

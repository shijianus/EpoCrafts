import type {CSSProperties} from 'react';
import {MinecraftTexture,MinecraftEntity} from './MinecraftVisuals';
import {ITEM_NAMES} from '../../game/config.mjs';
import {CAMP_SYMBOLS} from '../../game/civilization-data.mjs';
import {ARMOR} from '../../game/armor.mjs';
export function Icon({name,size=20,...props}:{name:string,size?:number,className?:string,style?:CSSProperties}) {
 const paths:Record<string,any>={
 pick:<><path d="m5 20 9-10M4 6c5-5 12-3 16 3l-3 3c-3-5-7-7-13-6Z"/><path d="m13 10 3 3"/></>,
 flame:<path d="M13 2c2 5-2 6 1 9 1-1 2-2 2-4 4 4 5 10 1 13-3 3-9 2-11-2-3-6 2-9 7-16Z"/>,
 arrow:<path d="m8 5 7 7-7 7"/>,
 down:<path d="m6 9 6 6 6-6"/>,
 up:<path d="m6 15 6-6 6 6"/>,
 close:<><path d="m6 6 12 12M6 18 18 6"/></>,
 gem:<><path d="m7 3 10 0 5 7-10 12L2 10 5-7Z"/><path d="M2 10h20M7 3l-1 7 6 12 6-12-1-7"/></>,
 bag:<><path d="M7 7V5a5 5 0 0 1 10 0v2M5 7h14l2 14H3L5 7Z"/><path d="M9 11v2m6-2v2"/></>,
 craft:<><path d="m3 21 9-9M15 3l-4 4 6 6 4-4-6-6ZM3 4l5 5m-4 9 2 2"/></>,
 trade:<><path d="M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4"/></>,
 book:<><path d="M3 4c4-1 7 0 9 2 2-2 5-3 9-2v16c-4-1-7 0-9 2-2-2-5-3-9-2V4ZM12 6v16"/></>,
 trophy:<><path d="M7 3h10v7a5 5 0 0 1-10 0V3ZM12 15v6M8 21h8M7 5H3v3a4 4 0 0 0 4 4m10-7h4v3a4 4 0 0 1-4 4"/></>,
 people:<><path d="M16 21v-2a5 5 0 0 0-10 0v2M18 14a4 4 0 0 1 4 4v3"/><circle cx="11" cy="7" r="4"/><path d="M18 3a4 4 0 0 1 0 8"/></>,
 clock:<><circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/></>,
 download:<><path d="M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5"/></>,
 volume:<><path d="m3 9 4 0 5-5v16l-5-5H3V9Zm13-2a7 7 0 0 1 0 10m3-13a11 11 0 0 1 0 16"/></>,
 mute:<><path d="m3 9 4 0 5-5v16l-5-5H3V9Zm13 0 6 6m-6 0 6-6"/></>,
 shield:<path d="m12 2 9 4v7c0 4-5 7-9 9-4-2-9-5-9-9V6l9-4Z"/>,
 eye:<><path d="M2 12c6-10 14-10 20 0-6 10-14 10-20 0Z"/><circle cx="12" cy="12" r="3"/></>,
 map:<><path d="m3 5 6-3 6 3 6-3v17l-6 3-6-3-6 3V5ZM9 2v17M15 5v17"/></>,
 lock:<><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V6a4 4 0 0 1 8 0v4m-4 5v2"/></>,
 check:<path d="m4 12 5 5L20 6"/>,
 info:<><circle cx="12" cy="12" r="9"/><path d="M12 11v6m0-10v1"/></>,
 exit:<><path d="M10 4H3v16h7m-3-8h14m-4-4 4 4-4 4"/></>,
 spark:<><path d="m12 2 2 7 7 3-7 2-2 8-2-8-8-2 8-3 2-7ZM19 2v4m-2-2h4"/></>,
 refresh:<><path d="M20 8A8 8 0 0 0 6 5L3 8m0-5v5h5M4 16a8 8 0 0 0 14 3l3-3m0 5v-5h-5"/></>,
 target:<><circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 1v4m0 14v4M1 12h4m14 0h4"/></>,
 portal:<><path d="M5 22V3h14v19M9 22V7h6v15"/><path d="m10 12 2-3 2 3-2 4-2-4Z"/></>,
 bolt:<path d="m13 2-9 12h7l-1 8 10-13h-7l0-7Z"/>,
 flag:<><path d="M5 22V3m0 1c5-4 9 4 15 0v10c-6 4-10-4-15 0"/></>,
 sword:<><path d="m15 3 6 0v6L9 21l-6-6L15 3ZM5 13l6 6M3 21l4-4"/></>,
 grid:<><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></>,
 settings:<><path d="M4 7h16M4 17h16"/><circle cx="9" cy="7" r="3"/><circle cx="16" cy="17" r="3"/></>,
 warning:<><path d="m12 2 10 19H2L12 2Z"/><path d="M12 9v5m0 3v1"/></>,
 wifi:<><path d="M2 8a15 15 0 0 1 20 0M5 12a10 10 0 0 1 14 0m-11 4a5 5 0 0 1 8 0"/><circle cx="12" cy="20" r="1"/></>,
 compass:<><circle cx="12" cy="12" r="9"/><path d="m16 8-3 5-5 3 3-5 5-3Z"/></>,
 bucket:<><path d="M4 9h16l-3 13H7L4 9ZM7 9V6a5 5 0 0 1 10 0v3"/></>,
 trap:<><path d="m3 21 6-6m6-6 6-6M4 4l16 16M3 10l7-7m4 18 7-7"/></>,
 };
 return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{paths[name]||paths.info}</svg>;
}
export const NAMES:Record<string,string>={stick:'木棍',coal:'煤炭',stone:'石头',copper:'铜锭',iron:'铁锭',redstone:'红石粉',lapis:'青金石',gold:'金锭',diamond:'钻石',emerald:'绿宝石',pearl:'末影珍珠',map:'藏宝图',scope:'望远镜',shield:'盾牌',torch:'火把',bucket:'铁桶',flint:'打火石',obsidian:'黑曜石',trap1:'小额陷阱',trap2:'比例陷阱',trap3:'禁锢陷阱',wood_pickaxe:'木镐',stone_pickaxe:'石镐',copper_pickaxe:'铜镐',iron_pickaxe:'铁镐',gold_pickaxe:'金镐',diamond_pickaxe:'钻石镐',dirt:'泥土',sand:'沙子',red_sand:'红沙',terracotta:'陶瓦',sandstone:'砂岩',deepslate:'深板岩',bedrock:'基岩',netherrack:'下界岩',end_stone:'末地石',endstone:'末地石',dripstone:'滴水石',water:'水',lava:'岩浆',web:'蜘蛛网',tnt:'TNT',creeper:'苦力怕',chest:'宝箱',moss:'苔藓',sculk:'幽匿块',soul_sand:'灵魂沙',basalt:'玄武岩',amethyst:'紫水晶',crimson:'绯红菌岩',warped:'诡异菌岩',sword:'剑',bow:'弓',warden:'监守者',enderman:'末影人',zombie:'僵尸',ghast:'恶魂',wood:'木头',trial:'试炼',sticks:'木棍',skeleton:'骷髅',spider:'蜘蛛',blaze:'烈焰人',dragon:'末影龙',water_bucket:'装水铁桶',lava_bucket:'装岩浆铁桶',bucket_water:'装水铁桶',bucket_lava:'装岩浆铁桶',portal:'传送门'};
Object.assign(NAMES,ITEM_NAMES,{copper_block:'铜块',tuff:'凝灰岩',tuff_bricks:'凝灰岩砖',stone_bricks:'石砖',mossy_stone_bricks:'苔石砖',cracked_stone_bricks:'裂纹石砖',bookshelf:'书架',cobblestone:'圆石',mossy_cobblestone:'苔石',oak_planks:'橡木木板',oak_log:'橡木原木',oak_log_top:'橡木端面',rail:'铁轨',rail_corner:'弯曲铁轨',powered_rail:'动力铁轨',minecart:'运输矿车',calcite:'方解石',smooth_basalt:'平滑玄武岩',amethyst_block:'紫水晶块',budding_amethyst:'紫水晶母岩',amethyst_cluster:'紫水晶簇',amethyst_bud:'晶芽',quartz:'下界石英',nether_gold:'下界金粒',gold_nugget:'金粒',ancient_debris:'远古残骸',netherite_scrap:'下界合金碎片',netherite_ingot:'下界合金锭',netherite_pickaxe:'下界合金镐',ender_eye:'末影之眼',end_portal_frame:'末地传送门框',enchanting_table:'附魔台',trial_spawner:'试炼刷怪笼',vault:'宝库',gravel:'砂砾',suspicious_gravel:'可疑砂砾',decorated_pot:'饰纹陶罐',terracotta_orange:'橙色陶瓦',breeze:'旋风人',bogged:'沼骸'});
const ENTITY_ITEMS=new Set(['creeper','warden','enderman','zombie','skeleton','spider','ghast','blaze','dragon','breeze','bogged','miner','steve','shield']);
export function Sprite({item,size=24,className='',alt=''}:{item:string,size?:number,className?:string,alt?:string}){
 if(Object.hasOwn(CAMP_SYMBOLS,item))return <span role="img" aria-label={alt||label(item)} className={`sprite camp-symbol ${className}`} style={{width:size,height:size,fontSize:size*.8}}>{CAMP_SYMBOLS[item as keyof typeof CAMP_SYMBOLS]}</span>;
 if(Object.hasOwn(ARMOR,item))return <img src={`/assets/minecraft/items/${item}.png`} alt={alt||label(item)} draggable={false} className={`sprite mc-texture armor-source-image ${className}`} style={{width:size,height:size,imageRendering:'pixelated'}}/>;
 return ENTITY_ITEMS.has(item)?<MinecraftEntity type={item==='miner'?'steve':item} width={size} height={size} className={`sprite ${className}`} label={alt||label(item)}/>:<MinecraftTexture kind={item} size={size} className={`sprite ${className}`} title={alt}/>;
}
export function label(item:string){return NAMES[item]||item?.replaceAll('_',' ')||'物品';}

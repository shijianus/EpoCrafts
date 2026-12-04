import type {CSSProperties} from 'react';
type Name='play'|'pause'|'volume'|'mute'|'mix'|'headphones'|'next'|'previous'|'repeat'|'close'|'retry'|'auto'|'disc'|'link';
export function AudioIcon({name,size=20,style}:{name:Name;size?:number;style?:CSSProperties}){
  const content={
    play:<path d="m8 5 11 7-11 7Z"/>,pause:<><path d="M8 5v14M16 5v14" strokeWidth="3"/></>,
    volume:<><path d="M11 4 5 9H2v6h3l6 5ZM15 8a6 6 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/></>,
    mute:<><path d="M11 4 5 9H2v6h3l6 5ZM17 9l5 6m0-6-5 6"/></>,
    mix:<><path d="M5 3v9m0 4v5M12 3v3m0 4v11M19 3v11m0 4v3M2 14h6M9 8h6M16 16h6"/></>,
    headphones:<><path d="M3 15v-3a9 9 0 0 1 18 0v3M3 13h4v8H3ZM17 13h4v8h-4Z"/></>,
    next:<><path d="m5 5 10 7-10 7ZM19 5v14"/></>,previous:<><path d="m19 5-10 7 10 7ZM5 5v14"/></>,
    repeat:<><path d="M18 4h-9a5 5 0 0 0-5 5M6 20h9a5 5 0 0 0 5-5M15 1l3 3-3 3M9 17l-3 3 3 3"/></>,
    close:<path d="m6 6 12 12M18 6 6 18"/>,retry:<><path d="M20 8a8 8 0 1 0 0 8M20 3v5h-5"/></>,
    auto:<><path d="m13 2-9 12h7l-1 8 10-13h-8Z"/></>,
    disc:<><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2"/><path d="M5 10a7 7 0 0 1 5-5M14 19a7 7 0 0 0 5-5"/></>,
    link:<><path d="M10 7H5v12h12v-5M14 3h7v7M11 13 21 3"/></>,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill={name==='play'?'currentColor':'none'} stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}>{content[name]}</svg>;
}

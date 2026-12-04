'use client';

import Link from 'next/link';
import {usePathname} from 'next/navigation';
import {useEffect,useState} from 'react';
import {MinecraftTexture} from '../game/MinecraftVisuals';
import {APP_VERSION} from '../../lib/release';
import '../../app/home.css';
import '../../app/site-pages.css';

const LINKS=[{href:'/',label:'营地'},{href:'/structures',label:'地下遗迹'},{href:'/atlas',label:'素材图鉴'},{href:'/music',label:'声景剧场'},{href:'/guide',label:'操作练习'},{href:'/rules',label:'探险手册'},{href:'/versions',label:'版本记录'},{href:'/downloads',label:'下载'}];

export function SiteHeader(){
 const pathname=usePathname(),[open,setOpen]=useState(false);
 useEffect(()=>setOpen(false),[pathname]);
 return <><a className="site-skip-link" href="#main-content">跳到主要内容</a><header className={'site-header '+(open?'nav-open':'')}>
  <Link className="home-brand site-brand" href="/" aria-label="深矿小队主页"><MinecraftTexture kind="diamond_pickaxe" size={34}/><span>深矿小队<small>DEEP DELVERS</small></span></Link>
  <button className="site-menu-toggle" type="button" aria-expanded={open} aria-controls="site-main-nav" onClick={()=>setOpen(v=>!v)}><span aria-hidden="true">{open?'×':'☰'}</span>{open?'收起导航':'导航'}</button>
  <nav className="site-nav" id="site-main-nav" aria-label="网站导航">{LINKS.map(link=><Link key={link.href} href={link.href} aria-current={pathname===link.href?'page':undefined}>{link.label}</Link>)}</nav>
  <div className="site-header-actions"><Link className="site-version-pill" href="/versions">v{APP_VERSION}</Link><Link className="home-nav-play" href="/play">进入矿区</Link></div>
 </header></>;
}

export function SiteFooter(){return <footer className="site-footer"><div className="site-footer-main"><Link className="home-brand" href="/"><MinecraftTexture kind="diamond_pickaxe" size={27}/><span>深矿小队<small>听见深处，继续远征。</small></span></Link><nav aria-label="页脚导航"><Link href="/music">声景与署名</Link><Link href="/versions">版本记录</Link><Link href="/downloads">完整源码</Link><Link href="/play">进入矿区</Link></nav></div><div className="site-footer-fine"><p>Minecraft 美术与原有声音资源 © Mojang AB · 非 Mojang 或 Microsoft 官方作品</p><Link href="/versions">绿宝石远征 · v{APP_VERSION}</Link></div></footer>;}

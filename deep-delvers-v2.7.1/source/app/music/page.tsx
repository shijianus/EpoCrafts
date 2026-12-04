import type {Metadata} from 'next';
import {SiteHeader,SiteFooter} from '../../components/site/SiteShell';
import SoundStudio from '../../components/audio/SoundStudio';
import {SoundEffectsSection} from '../../components/game/MaterialsHome';
export const metadata:Metadata={title:'声景剧场 · 深矿小队',description:'C418 的 Volume Beta 30 首原版录音，20 种区域固定原声与 21 首原有配乐。完整播放、平滑转场与独立混音。'};
export default function MusicPage(){return <div className="materials-home site-experience site-music-route"><div className="home-grain" aria-hidden="true"/><SiteHeader/><main id="main-content" className="site-route-main"><SoundStudio/><SoundEffectsSection/></main><SiteFooter/></div>;}

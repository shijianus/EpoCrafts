'use client';
import { PracticeMine } from '../../components/game/PracticeMine';
import {SiteHeader,SiteFooter} from '../../components/site/SiteShell';
import {useRouter} from 'next/navigation';
export default function GuidePage(){const router=useRouter();return <div className="materials-home site-experience guide-shell"><SiteHeader/><PracticeMine standalone onClose={()=>router.push('/play')}/><SiteFooter/></div>;}

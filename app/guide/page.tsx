'use client';
import { PracticeMine } from '../../components/game/PracticeMine';
import {useRouter} from 'next/navigation';
export default function GuidePage(){const router=useRouter();return <div className="materials-home site-experience guide-shell"><PracticeMine standalone onClose={()=>router.push('/play')}/></div>;}

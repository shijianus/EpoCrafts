'use client';
import { PracticeMine } from '../../components/game/PracticeMine';
export default function GuidePage(){return <PracticeMine standalone onClose={()=>{window.location.href='/play';}}/>;}

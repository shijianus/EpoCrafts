import type {Metadata} from 'next';
import MaterialsHome from '../../components/game/MaterialsHome';
export const metadata:Metadata={title:'素材图鉴 · 深矿小队'};
export default function AtlasPage(){return <MaterialsHome mode="atlas"/>;}

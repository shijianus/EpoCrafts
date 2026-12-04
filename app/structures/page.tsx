import type {Metadata} from 'next';
import MaterialsHome from '../../components/game/MaterialsHome';
export const metadata:Metadata={title:'地下遗迹 · 深矿小队'};
export default function StructuresPage(){return <MaterialsHome mode="structures"/>;}

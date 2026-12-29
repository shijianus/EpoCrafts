export const ARMOR_SLOTS=[
 {id:'helmet',name:'头盔',cost:5,description:'减轻玩家陷阱的伤害或束缚时间'},
 {id:'chestplate',name:'胸甲',cost:8,description:'减轻 TNT、苦力怕爆炸和天然蛛网'},
 {id:'leggings',name:'护腿',cost:7,description:'减轻普通怪物攻击'},
 {id:'boots',name:'靴子',cost:4,description:'减轻火焰与岩浆伤害'},
];
const materials=[
 {id:'iron',name:'铁',charges:8,protection:.35},
 {id:'gold',name:'金',charges:5,protection:.55},
 {id:'diamond',name:'钻石',charges:14,protection:.75},
];
export const ARMOR=Object.fromEntries(materials.flatMap(material=>ARMOR_SLOTS.map(slot=>{
 const id=`${material.id}_${slot.id}`;
 return [id,{id,name:material.name+slot.name,slot:slot.id,material:material.id,cost:slot.cost,
  durability:material.charges,protection:material.protection,description:slot.description}];
})));

export function useArmor(player,slot,amount,{immunity=false}={}){
 const piece=player.armor?.find(piece=>piece.equipped&&piece.durability>0&&ARMOR[piece.type]?.slot===slot);
 if(!piece||amount<=0)return amount;
 const definition=ARMOR[piece.type];
 piece.durability--;
 if(immunity&&definition.material==='diamond')return 0;
 return Math.round(amount*(1-definition.protection));
}

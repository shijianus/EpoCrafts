import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';

// Exercise the real component's callbacks and state transitions without a DOM.
// The browser acceptance run separately covers the rendered chest geometry.
const source=readFileSync(new URL('../components/game/RecyclingSupply.tsx',import.meta.url),'utf8');
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
function mount(props){
 const state=[];let cursor=0;
 const jsx=(type,props,key)=>({type,props:props||{},key});
 const dependencies={
  react:{useState(initial){const index=cursor++;if(!(index in state))state[index]=initial;return [state[index],next=>{state[index]=typeof next==='function'?next(state[index]):next;}];}},
  'react/jsx-runtime':{jsx,jsxs:jsx},
  './Icons':{Icon:()=>null,Sprite:()=>null,label:item=>item},
 };
 const exports={};new Function('require','exports',compiled)(name=>{assert.ok(name in dependencies,`unexpected component dependency ${name}`);return dependencies[name];},exports);
 return ()=>{cursor=0;return exports.RecyclingSupply(props);};
}
function nodes(node,predicate){
 if(Array.isArray(node))return node.flatMap(child=>nodes(child,predicate));
 if(!node||typeof node!=='object')return [];
 return [...(predicate(node)?[node]:[]),...nodes(node.props?.children,predicate)];
}
function text(node){
 if(Array.isArray(node))return node.map(text).join('');
 if(node==null||typeof node==='boolean')return '';
 return typeof node==='object'?text(node.props?.children):String(node);
}
const balances=[{tier:'shallow',label:'浅层补给券',credits:300},{tier:'middle',label:'中层补给券',credits:300}];
const materials=[{id:'stone:shallow',item:'stone',tier:'shallow',available:12,creditPerUnit:1},{id:'stone:middle',item:'stone',tier:'middle',available:12,creditPerUnit:1}];
const materialInput=tree=>nodes(tree,node=>node.type==='input'&&node.props['aria-label']?.endsWith('回收数量'))[0];
const tierButton=(tree,tier)=>nodes(tree,node=>node.type==='button'&&node.key===tier)[0];

test('same item from two layers keeps separate quantities and sends the selected provenance',()=>{
 const actions=[],render=mount({preferredTier:'middle',recycling:{unlocked:true,balances,materials,offers:[]},onAction:action=>actions.push(action)});
 materialInput(render()).props.onChange({target:{value:'9'}});
 tierButton(render(),'shallow').props.onClick();
 assert.equal(materialInput(render()).props.value,1);
 materialInput(render()).props.onChange({target:{value:'2'}});
 tierButton(render(),'middle').props.onClick();
 const tree=render();assert.equal(materialInput(tree).props.value,9);
 nodes(tree,node=>node.type==='button'&&text(node)==='卖出 ×9')[0].props.onClick();
 assert.deepEqual(actions,[{type:'recycle',item:'stone',tier:'middle',quantity:9}]);
});

test('coupon labels contain one unit and an empty source does not call coupons blocks',()=>{
 const render=mount({preferredTier:'middle',recycling:{unlocked:true,balances,materials:[],offers:[{id:'middle_iron',item:'iron_pickaxe',tier:'middle',cost:3,available:100}]},onAction:()=>{}});
 const copy=text(render());
 assert.match(copy,/每把 3 中层补给券/);
 assert.match(copy,/暂时没有可兑换此类补给券的方块/);
 assert.doesNotMatch(copy,/补给券\s*券|补给券方块/);
});

test('manual supply quantities and Maximum cannot exceed the server batch limit of 50',()=>{
 const actions=[],render=mount({preferredTier:'middle',recycling:{unlocked:true,balances,materials:[],offers:[{id:'middle_iron',item:'iron_pickaxe',tier:'middle',cost:3,available:100}]},onAction:action=>actions.push(action)});
 const input=()=>nodes(render(),node=>node.type==='input'&&node.props['aria-label']?.endsWith('补给购买数量'))[0];
 assert.equal(input().props.max,50);
 input().props.onChange({target:{value:'99'}});
 assert.equal(input().props.value,50);
 input().props.onChange({target:{value:'1'}});
 nodes(render(),node=>node.type==='button'&&text(node)==='最大')[0].props.onClick();
 assert.equal(input().props.value,50);
 nodes(render(),node=>node.type==='button'&&text(node)==='购买 ×50')[0].props.onClick();
 assert.deepEqual(actions,[{type:'supply',offerId:'middle_iron',quantity:50}]);
});

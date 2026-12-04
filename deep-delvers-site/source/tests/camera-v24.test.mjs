import test from 'node:test';
import assert from 'node:assert/strict';
import {snapRegion,miningNeighbour} from '../components/game/world-camera.mjs';

const origin={id:'origin',dimension:'overworld',gx:0,gy:0,size:10};
const left={id:'left',dimension:'overworld',gx:-1,gy:0,size:10};
const right={id:'right',dimension:'overworld',gx:1,gy:0,size:10};
const down={id:'down',dimension:'overworld',gx:0,gy:1,size:10};
const diagonal={id:'diagonal',dimension:'overworld',gx:1,gy:1,size:10};
const regions=[origin,left,right,down,diagonal];

test('click drift and a slow short drag preserve the current region',()=>{
 assert.equal(snapRegion(regions,{x:.03,y:.01},{x:0,y:0},{x:3,y:0}).id,'origin');
 assert.equal(snapRegion(regions,{x:.16,y:0},{x:0,y:0},{x:0,y:0}).id,'origin');
});
test('a deliberate short flick advances in the gesture direction',()=>{
 assert.equal(snapRegion(regions,{x:.16,y:0},{x:0,y:0},{x:1.2,y:0}).id,'right');
 assert.equal(snapRegion(regions,{x:-.16,y:0},{x:0,y:0},{x:-1.2,y:0}).id,'left');
 assert.equal(snapRegion(regions,{x:0,y:.16},{x:0,y:0},{x:0,y:1.2}).id,'down');
});
test('a long drag settles on the nearest discovered region',()=>{
 const farther={id:'farther',dimension:'overworld',gx:3,gy:2};
 assert.equal(snapRegion([...regions,farther],{x:2.9,y:1.9},{x:0,y:0}).id,'farther');
 assert.equal(snapRegion(regions,{x:.8,y:.83},{x:0,y:0}).id,'diagonal');
});
test('a flick never invents an undiscovered destination',()=>{
 assert.equal(snapRegion([origin],{x:.35,y:.1},{x:0,y:0},{x:4,y:0}).id,'origin');
 assert.equal(snapRegion([],{x:0,y:0}),null);
});
test('mining suggestions only respond to a real edge in the active region',()=>{
 assert.equal(miningNeighbour(regions,origin,{regionId:'origin',x:5,y:4}),null);
 assert.equal(miningNeighbour(regions,origin,{regionId:'other',x:9,y:4}),null);
 assert.equal(miningNeighbour(regions,origin,{regionId:'origin',x:9,y:4}).id,'right');
 assert.equal(miningNeighbour(regions,origin,{regionId:'origin',x:5,y:9}).id,'down');
});
test('corner mining uses previous mining direction and excludes other dimensions',()=>{
 assert.equal(miningNeighbour(regions,origin,{regionId:'origin',x:9,y:9},{regionId:'origin',x:5,y:9}).id,'right');
 assert.equal(miningNeighbour(regions,origin,{regionId:'origin',x:9,y:9},{regionId:'origin',x:9,y:5}).id,'down');
 const netherRight={...right,id:'nether-right',dimension:'nether'};
 assert.equal(miningNeighbour([origin,netherRight],origin,{regionId:'origin',x:9,y:4}),null);
});

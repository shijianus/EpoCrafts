import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cameraTransition,cameraFrame,cameraDestination,cameraClickBlocked,regionPoint} from '../components/game/world-camera.mjs';

test('nearby travel pans while distant regions and dimension changes use a bounded fade',()=>{
 const from={x:0,y:0};
 assert.equal(cameraTransition(from,{x:1,y:0}).kind,'pan');
 assert.equal(cameraTransition(from,{x:1,y:1}).kind,'pan');
 const far=cameraTransition(from,{x:100,y:200});
 assert.equal(far.kind,'fade');assert.ok(far.duration<=500);assert.ok(far.coverDuration<far.duration);
 assert.equal(cameraTransition(from,from,{dimensionChanged:true}).kind,'fade');
});
test('reduced motion removes both camera flight and dimension fade',()=>{
 for(const dimensionChanged of [false,true])assert.deepEqual(cameraTransition({x:0,y:0},{x:100,y:-100},{reducedMotion:true,dimensionChanged}),{kind:'instant',duration:0});
 assert.equal(cameraTransition({x:4,y:2},{x:4,y:2}).kind,'instant');
});
test('camera frames are monotonic, bounded and exact at the endpoints',()=>{
 const from={x:-3,y:9},to={x:1,y:2};let previous=from;
 for(let now=0;now<=700;now+=7){
  const next=cameraFrame(from,to,50,500,now);
  assert.ok(next.x>=previous.x&&next.x<=to.x);assert.ok(next.y<=previous.y&&next.y>=to.y);previous=next;
 }
 assert.deepEqual(cameraFrame(from,to,50,500,0),{...from,done:false});
 assert.deepEqual(cameraFrame(from,to,50,500,550),{...to,done:true});
 assert.deepEqual(cameraFrame(from,to,50,0,50),{...to,done:true});
});
test('interrupting a journey starts the next motion at the currently visible position',()=>{
 const halfway=cameraFrame({x:0,y:0},{x:1,y:0},100,500,350);
 assert.equal(halfway.x,.5);
 const next=cameraFrame(halfway,{x:-1,y:1},350,500,350);
 assert.deepEqual(next,{x:.5,y:0,done:false});
 assert.deepEqual(cameraFrame(halfway,{x:-1,y:1},350,500,850),{x:-1,y:1,done:true});
});
test('queued destinations must still exist in the current dimension',()=>{
 const regions=[{id:'overworld',dimension:'overworld',gx:1,gy:0},{id:'nether',dimension:'nether',gx:1,gy:0}];
 assert.equal(cameraDestination(regions,'overworld','overworld'),regions[0]);
 assert.equal(cameraDestination(regions,'nether','overworld'),null);
 assert.equal(cameraDestination(regions,'removed','overworld'),null);
 assert.equal(cameraDestination([], 'overworld'),null);
});
test('explicit minimap and recenter clicks survive the post-drag suppression window',()=>{
 const suppression={now:100,suppressUntil:500};
 assert.equal(cameraClickBlocked(suppression),true);
 assert.equal(cameraClickBlocked({...suppression,control:true}),false);
 assert.equal(cameraClickBlocked({...suppression,moving:true,control:true}),false);
 assert.equal(cameraClickBlocked({now:700,suppressUntil:500}),false);
 assert.equal(cameraClickBlocked({now:700,suppressUntil:500,moving:true}),true);
});
test('malformed saved region coordinates never poison the camera with NaN or Infinity',()=>{
 assert.deepEqual(regionPoint({gx:Infinity,gy:'not-a-number'}),{x:0,y:0});
 assert.deepEqual(regionPoint({gx:'-2',gy:'3'}),{x:-2,y:3});
 assert.deepEqual(regionPoint({x:2,depth:4}),{x:2,y:4});
});
test('the camera viewport cannot become a hidden native scroll container on portal focus',()=>{
 // A browser-observed regression left scrollTop=139 after focusing an End gate:
 // the transform was correct but native hidden-overflow scrolling clipped it.
 // Guard every explicit viewport overflow declaration in the gameplay sheets;
 // actual focus/portal geometry remains covered by the browser acceptance run.
 const files=['expedition.css','inventory-v25.css','world-transitions.css'];let clipped=0;
 for(const file of files){
  const css=readFileSync(new URL(`../app/${file}`,import.meta.url),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
  for(const rule of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)){
   const targetsViewport=rule[1].split(',').some(selector=>/\.world-viewport(?:\.[\w-]+)*\s*$/.test(selector.trim()));
   if(!targetsViewport)continue;
   for(const declaration of rule[2].split(';')){
    const [property,...parts]=declaration.split(':');
    if(!/^overflow(?:-[xy])?$/.test(property.trim()))continue;
    const value=parts.join(':').replace(/!important/g,'').trim();
    assert.equal(value,'clip',`${file}: ${rule[1].trim()} must not be a focus-scroll container`);clipped++;
   }
  }
 }
 assert.ok(clipped>=2,'both base styling and the higher-specificity transition rule prevent native scrolling');
});

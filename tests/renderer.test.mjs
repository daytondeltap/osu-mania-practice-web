import test from "node:test";
import assert from "node:assert/strict";
import {StageRenderer} from "../stage-renderer.js";
import {PracticePlayer,createScrollMap,PlaybackClock} from "../player-core.js";
import {layoutStage} from "../playfield-layout.js";
import {defaults} from "../upstream.js";
let generated=0;
function context(draws=[]){
 return new Proxy({}, {get(t,p){if(p in t)return t[p];if(p==="createLinearGradient")return ()=>({addColorStop(){}});if(p==="drawImage")return (...args)=>draws.push(args);return ()=>{}},set(t,p,v){t[p]=v;return true}});
}
globalThis.OffscreenCanvas=class {constructor(w,h){this.width=w;this.height=h;generated++}getContext(){return context()}};
for(const style of ["bars","circles","arrows","diamonds"])for(const upscroll of [false,true])test("cached sprite aligns to target "+style+" "+(upscroll?"up":"down"),()=>{
 const settings={...defaults,style,upscroll,showErrorBar:false},width=320,height=700,g=layoutStage(width,height,4,settings);
 const game={player:new PracticePlayer([{lane:0,t:1000,end:1000}],4),scroll:createScrollMap({duration:1200,timing:[{t:0,beatLength:500,uninherited:true}]}),range:[0,1200],rate:1,fps:60};
 const r=new StageRenderer(4),draws=[],ctx=context(draws);
 r.draw(ctx,width,height,game,settings,1000,1000,i=>String(i));
 assert.equal(draws.length,1);
 const [,x,y,w,h]=draws[0];
 assert.ok(Math.abs(x+w/2-g.laneWidth/2)<.001);
 assert.ok(Math.abs(y+h/2-g.noteCenter(g.hit))<.001);
 const before=generated;
 r.draw(ctx,width,height,game,settings,1001,1016,i=>String(i));assert.equal(generated,before,"atlas reused");
});

// Compare real canvas sprite positions at equal chart times and equal
// wall-clock intervals; exercise both scroll directions and SV maps.
for(const upscroll of [false,true])for(const constant of [true,false])test("practice rate scales note motion, not spacing: "+(upscroll?"up":"down")+" / "+(constant?"constant":"SV"),()=>{
 const settings={...defaults,upscroll,showErrorBar:false,scrollSpeed:10};
 const chart={duration:2000,timing:[{t:0,beatLength:500,uninherited:true},{t:500,beatLength:-75,uninherited:false,sv:1.333333}]};
 const notes=[{lane:0,t:1100,end:1100},{lane:0,t:1300,end:1300}];
 function render(rate,wall){
  const player=new PracticePlayer(notes,4,{rate}),clock=new PlaybackClock(600,rate,0),scroll=createScrollMap(chart,constant);
  const game={player,scroll,range:[0,2000],rate,fps:60},r=new StageRenderer(4),draws=[];
  r.draw(context(draws),320,700,game,settings,clock.time(wall),wall,i=>String(i));
  assert.equal(draws.length,2);
  return draws.map(([,x,y,w,h])=>y+h/2);
 }
 const base=render(1,0);
 for(const rate of [.25,.5,.75,1.5,2]){
  const initial=render(rate,0),next=render(rate,100),normal=render(1,100);
  for(let i=0;i<2;i++){
   assert.ok(Math.abs(initial[i]-base[i])<1e-8,"starting position unchanged");
   assert.ok(Math.abs((next[i]-initial[i])-(normal[i]-base[i])*rate)<1e-8,"movement follows practice speed");
  }
  assert.ok(Math.abs((next[1]-next[0])-(base[1]-base[0]))<1e-8,"spacing unchanged");
 }
});

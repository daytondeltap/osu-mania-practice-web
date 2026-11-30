import test from "node:test";
import assert from "node:assert/strict";
import {StageRenderer} from "../stage-renderer.js";
import {PracticePlayer,createScrollMap} from "../player-core.js";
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

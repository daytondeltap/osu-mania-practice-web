import test from "node:test";
import assert from "node:assert/strict";
import {layoutStage,desiredStageWidth,arrowAngle,LANE_WIDTHS} from "../playfield-layout.js";
import {defaults} from "../upstream.js";
import {PracticePlayer,PlaybackClock} from "../player-core.js";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,a+" != "+b);
test("reference-derived lane width profile and scale",()=>{
 close(desiredStageWidth(4,1920,defaults),56*4*1920/854);
 close(desiredStageWidth(7,1280,defaults),42*7*1528/854);
 assert.equal(LANE_WIDTHS.length,18);
 close(desiredStageWidth(4,1920,{autoLaneWidth:false,laneWidth:76,laneSpacing:2}),310);
});
for(const style of ["bars","circles","arrows","diamonds"])for(const upscroll of [false,true])test("geometry "+style+" "+(upscroll?"up":"down"),()=>{
 const g=layoutStage(400,720,4,{...defaults,style,upscroll});
 close(g.laneWidth,100);close(g.hit,upscroll?130:590);
 if(style==="bars"){
  close(g.noteHeight,40);close(g.noteWidth,100);
  close(g.noteCenter(g.hit),g.hit+(upscroll?20:-20));
  close(g.holdWidth,100);
  assert.notEqual(g.goalY,g.hit);
 }else{
  close(g.noteWidth,90);close(g.noteHeight,90);close(g.goalY,g.hit);close(g.noteCenter(g.hit),g.hit);
 }
 close(g.pixelsPerChartMs(1.5)*1.5,g.pixelsPerChartMs(1));
 close(g.pixelsPerChartMs(.5)*.5,g.pixelsPerChartMs(1));
 assert.equal(g.laneAt(399.9),3);
});
test("responsive layout prevents negative lanes with high key count and spacing",()=>{
 const g=layoutStage(180,350,18,{...defaults,laneSpacing:12});
 assert.ok(g.laneWidth>=4);
 close(g.laneWidth*g.keys+g.spacing*(g.keys-1),180);
});
test("upscroll flips vertical arrow direction without reversing horizontal arrows",()=>{
 close(Math.cos(arrowAngle(2,4,true)),-1);
 close(Math.sin(arrowAngle(0,4,true)),Math.sin(arrowAngle(0,4,false)));
});
test("KPS counts independent physical presses and expires at playback rate",()=>{
 const p=new PracticePlayer([{lane:0,t:1000,end:1000}],4,{rate:1.5});
 p.press(0,1000,"a");p.press(0,1001,"b");p.release(0,1100,"a");p.release(0,1101,"b");
 p.press(1,1200,"c");assert.equal(p.kps(1300),2);assert.equal(p.kps(2600),1);
});
test("music clock correction cannot move backwards between successive typical frames",()=>{
 const c=new PlaybackClock(0,1,0);let prior=0;
 for(let t=16;t<400;t+=16){c.correct(0,t);assert.ok(c.time(t)>=prior);prior=c.time(t)}
});
test("score timing statistics retain precision with streaming sums",()=>{
 const p=new PracticePlayer([{lane:0,t:1000,end:1000},{lane:0,t:2000,end:2000}],1);
 p.press(0,990,"a");p.release(0,991,"a");p.press(0,2010,"a");
 close(p.score.mean,0);close(p.score.unstableRate,100);assert.equal(p.score.early,1);assert.equal(p.score.late,1);
});

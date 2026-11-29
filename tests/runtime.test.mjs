import test from "node:test";
import assert from "node:assert/strict";
import {PracticePlayer,hitWindows,judge,createScrollMap,PlaybackClock} from "../player-core.js";
import {patterns,generate} from "../engine.js";
test("OD windows and playback rate",()=>{
 const w=hitWindows(5,1);
 assert.ok(Math.abs(w[5]-19.4)<1e-6);
 assert.equal(w[4],49);assert.equal(w[0],173);
 assert.equal(judge(19.4,w),5);assert.equal(judge(20,w),4);
 assert.equal(judge(38.8,hitWindows(5,2)),5);
});
test("lane queue resolves a late miss before the next tap",()=>{
 const p=new PracticePlayer([{lane:0,t:1000,end:1000},{lane:0,t:1200,end:1200}],1);
 p.press(0,1200);p.release(0,1205);
 assert.equal(p.score.counts[0],1);assert.equal(p.score.counts[5],1);
});
test("long-note head and tail are separately judged; secondary key remains held",()=>{
 const p=new PracticePlayer([{lane:0,t:1000,end:1500}],1);
 p.press(0,1000,"a");p.press(0,1001,"b");p.release(0,1100,"a");
 assert.equal(p.score.count,1);assert.equal(p.isPressed(0),true);
 p.release(0,1500,"b");
 assert.equal(p.score.counts[5],2);assert.equal(p.score.accuracy,100);
 assert.equal(Math.round(p.score.score),1000000);
});
test("broken hold clears combo and caps its release grade",()=>{
 const p=new PracticePlayer([{lane:0,t:1000,end:2000}],1);
 p.press(0,1000);p.release(0,1200);assert.equal(p.score.combo,0);
 p.press(0,1900);p.release(0,2000);
 assert.equal(p.score.counts[5],1);assert.equal(p.score.counts[1],1);
});
test("missed hold registers two misses",()=>{
 const p=new PracticePlayer([{lane:0,t:1000,end:1500}],1);
 p.advance(2000);assert.equal(p.score.counts[0],2);
});
test("hold release gets 1.5x window",()=>{
 const p=new PracticePlayer([{lane:0,t:1000,end:1500}],1);
 p.press(0,1000);p.release(0,1525);assert.equal(p.score.counts[5],2);
});
test("accuracy uses 305 weight for a MAX",()=>{
 const p=new PracticePlayer([{lane:0,t:1000,end:1000}],1);
 p.press(0,1025);assert.ok(Math.abs(p.score.accuracy-100*300/305)<1e-8);
});
test("SV integration across inherited timing points",()=>{
 const chart={duration:2000,timing:[{t:0,beatLength:500,uninherited:true},{t:500,beatLength:-50,sv:2,uninherited:false},{t:1000,beatLength:-100,sv:1,uninherited:false}]};
 const m=createScrollMap(chart);
 assert.equal(m.distance(250,750),750);assert.equal(m.distance(750,250),-750);assert.equal(m.distance(0,1000),1500);
 assert.equal(createScrollMap(chart,true).distance(0,1000),1000);
});
test("clock survives pause without jumping",()=>{
 const c=new PlaybackClock(-1000,1.25,100);
 assert.equal(c.time(900),0);c.pause(1000);assert.equal(c.time(1500),125);c.resume(1500);assert.equal(c.time(1700),375);
});
for(const p of patterns)for(const keys of [4,7,9])test("perfect play "+p.id+" "+keys+"K",()=>{
 const c=generate(p.id,180,keys,4,4);
 const player=new PracticePlayer(c.notes,keys);
 const events=c.notes.flatMap((n,i)=>[{t:n.t,l:n.lane,d:true,id:"a"+i},{t:n.end>n.t?n.end:n.t+12,l:n.lane,d:false,id:"a"+i}]).sort((a,b)=>a.t-b.t||Number(a.d)-Number(b.d));
 for(const e of events){if(e.d)player.press(e.l,e.t,e.id);else player.release(e.l,e.t,e.id)}
 player.finish(c.duration);
 assert.equal(player.score.accuracy,100);assert.equal(Math.round(player.score.score),1000000);
});

import test from "node:test";
import assert from "node:assert/strict";
import {BpmLadder,composeTraining,isolateTraining,WeaknessTracker,PatternGrid,normalizeTraining} from "../training.js";
import {PracticePlayer} from "../player-core.js";
test("ladder holds on failure, requires consecutive passes, clamps final increment",()=>{
 const l=new BpmLadder({bpm:150,ceiling:162,step:5,target:97,passes:2});
 for(const a of [99,95,98])assert.equal(l.record(a).next,true);
 assert.equal(l.bpm,150);
 l.record(97);assert.equal(l.bpm,155);
 for(const a of [97,97,97,97])l.record(a);
 assert.equal(l.bpm,162);assert.equal(l.record(100).next,true);assert.equal(l.record(100).next,false);assert.equal(l.highest,162);
});
test("ladder rejects out of bounds settings safely",()=>{const c=normalizeTraining({bpm:700,ceiling:10,step:0,target:200,passes:0});assert.deepEqual([c.bpm,c.ceiling,c.step,c.target,c.passes],[400,400,1,100,1])});
test("chain is continuous, preserves order, clips holds and resets scroll velocity",()=>{
 const c=composeTraining(["ln-releases","sv","dense"],{bpm:240,keys:4,bars:1,division:4});
 assert.equal(c.duration,4000);assert.deepEqual(c.trainingSections.map(s=>s.start),[1000,2000,3000]);
 assert.deepEqual(c.trainingSections.map(s=>s.id),["ln-releases","sv","dense"]);
 for(const n of c.notes){const s=c.trainingSections.find(s=>s.start<=n.t&&n.t<s.end);assert.ok(n.t<=n.end&&n.end<s.end)}
 assert.ok(c.timing.some(p=>p.t===3000&&p.uninherited));
});
test("endurance honors exact duration including partial last block",()=>{
 const c=composeTraining(["streams","dense"],{bpm:173,keys:7,bars:4,division:8},{seconds:37.5});
 assert.equal(c.duration,38500);assert.equal(c.trainingSections.at(-1).end,38500);assert.ok(c.notes.every(n=>n.end<=38500));
 assert.ok(c.trainingSections.every((s,i)=>!i||Math.abs(s.start-c.trainingSections[i-1].end)<.001));
});
test("isolation uses original physical lanes and gives the odd center its own mode",()=>{
 const n=Array.from({length:5},(_,lane)=>({lane,t:1000,end:1000}));
 assert.deepEqual(isolateTraining(n,5,"left").map(n=>n.lane),[0,1]);
 assert.deepEqual(isolateTraining(n,5,"right").map(n=>n.lane),[3,4]);
 assert.deepEqual(isolateTraining(n,5,"center").map(n=>n.lane),[2]);
 assert.deepEqual(isolateTraining(n,5,"lane",4),[n[4]]);
});
test("weak replay selects actual chart timestamps, not late miss deadlines",()=>{
 const notes=Array.from({length:16},(_,i)=>({lane:i%4,t:1000+i*500,end:1000+i*500}));
 const w=new WeaknessTracker([1000,9000],1),p=new PracticePlayer(notes,4,{onJudgement:e=>w.record(e)});
 for(const n of notes.slice(0,8)){p.press(n.lane,n.t);p.release(n.lane,n.t+1)}
 p.finish(9000);const s=w.weakest(notes);
 assert.equal(s.range[1],9000);assert.ok(s.range[0]>=4750);assert.equal(s.miss,8);assert.equal(s.accuracy,0);
});
test("weak section expands to include crossing long notes; perfect run has no suggestion",()=>{
 const notes=[{lane:0,t:3500,end:6000},{lane:1,t:5500,end:5500}];
 const w=new WeaknessTracker([0,8000]);assert.equal(w.weakest(notes),null);
 w.record({grade:0,chartAt:5500});const s=w.weakest(notes);
 assert.equal(s.range[0],3500);assert.equal(s.notes.length,2);
});
test("custom editor handles holds, erase by tail, resize and loop boundaries",()=>{
 const g=new PatternGrid(4,8);g.toggle(0,1,4);assert.equal(g.at(0,3).length,4);g.toggle(0,3);assert.equal(g.notes.length,0);
 g.set(0,7,8);g.set(3,0,0);g.resize(4,8);
 const c=g.chart(120,4,2,"My drill");assert.equal(c.notes.length,4);assert.equal(c.duration,3000);
 assert.ok(c.notes[1].end<c.notes[2].t+1);assert.equal(c.title,"My drill");
});
test("composed, editor and isolation charts autoplay perfectly including hold transitions",()=>{
 const grid=new PatternGrid(4,8);grid.set(0,0,4);grid.set(1,7,2);
 for(const chart of [composeTraining(["ln-releases","ln-inversion","dense"],{bpm:230,keys:4,bars:2,division:4}),grid.chart(160,4,4)]){
  const p=new PracticePlayer(chart.notes,chart.keys),events=chart.notes.flatMap((n,i)=>[{t:n.t,lane:n.lane,id:i,down:true},{t:n.end>n.t?n.end:n.t+1,lane:n.lane,id:i,down:false}]).sort((a,b)=>a.t-b.t||Number(a.down)-Number(b.down));
  for(const e of events)e.down?p.press(e.lane,e.t,e.id):p.release(e.lane,e.t,e.id);p.finish(chart.duration);
  assert.equal(p.score.accuracy,100);assert.equal(p.score.counts[0],0);
 }
});

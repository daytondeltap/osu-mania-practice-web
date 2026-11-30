import test from "node:test";
import assert from "node:assert/strict";
import {BeatGrid,ClickTrack,normalizeMetronome,tapBpm} from "../metronome.js";
import {generate} from "../engine.js";
import {cleanRange,snapTime,cropNotes,expandHoldBoundaries,zoomWindow,panWindow,chartTempo,rateForBpm,cropStats,chartIdentity,RepetitionTracker} from "../cropper.js";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+" != "+b);
const chart={keys:4,duration:10000,timing:[{t:1000,beatLength:500,meter:4,uninherited:true},{t:1800,beatLength:-50,sv:2,uninherited:false},{t:3400,beatLength:400,meter:3,uninherited:true}],notes:[{t:1000,end:1000,lane:0},{t:1500,end:2500,lane:1},{t:2300,end:3600,lane:2},{t:4000,end:4000,lane:3}]};
test("generated grid is in phase with first note at arbitrary BPM",()=>{
 for(const bpm of [30,137,160,400]){
  const c=generate("streams",bpm,4,4,4),g=new BeatGrid(c,{division:4},.75);
  close(g.next(c.notes[0].t).t,c.notes[0].t);
  for(const n of c.notes.slice(0,16))close(g.next(n.t).t,n.t);
 }
});
test("chart tempo tracks playback rate and ignores inherited SV",()=>{
 const g=new BeatGrid(chart,{mode:"chart",division:2},.75);
 close(g.bpmAt(1900),90);close(g.bpmAt(3400),112.5);
 close(g.next(3399).t,3400);assert.equal(g.next(3400).accent,true);
});
test("fixed BPM stays independent of playback rate, even at slowest BPM",()=>{
 for(const rate of [.25,.75,1,2]){
  const g=new BeatGrid(chart,{mode:"fixed",bpm:30,division:1},rate,1000),e=g.next(1000),next=g.after(e);
  close(next.t-e.t,2000*rate);close(g.bpmAt(4000),30);
 }
});
test("subdivision, meter and accented downbeats remain consistent",()=>{
 const g=new BeatGrid(chart,{mode:"fixed",bpm:120,division:3,beats:3},1,1000);
 const a=g.next(1000),b=g.after(a);assert.equal(a.accent,true);assert.equal(b.accent,false);close(b.t-a.t,500/3);
 assert.equal(g.phase(2500).accent,true);assert.equal(g.phase(1500).beat,1);
});
test("tap BPM and preference normalization",()=>{
 assert.equal(tapBpm([0,500,1000,1500]),120);
 assert.equal(tapBpm([0]),null);assert.equal(normalizeMetronome({bpm:999,division:9,volume:8}).bpm,400);
 assert.equal(normalizeMetronome({bpm:999,division:9,volume:8}).division,1);
});
test("scheduler schedules once per beat and cancels pending clicks",()=>{
 const g=new BeatGrid(chart,{mode:"fixed",bpm:120},1,0),events=[],stopped=[];
 const dummy={state:"running",currentTime:0,destination:{},createOscillator(){return {frequency:{setValueAtTime(){}},connect(){},start(t){events.push(t)},stop(){stopped.push(1)}}},createGain(){return {gain:{setValueAtTime(){},linearRampToValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}}}};
 let t=0;const track=new ClickTrack(dummy,g,()=>t,{horizon:100,limit:600});
 track.start();track.pump();assert.equal(events.length,1);
 t=450;dummy.currentTime=.45;track.pump();track.pump();assert.equal(events.length,2);close(events[1],.5);
 track.stop();assert.equal(track.pending.size,0);assert.equal(track.running,false);
});
test("crop ranges clamp, order and preserve nonzero length",()=>{
 assert.deepEqual(cleanRange(9000,-20,10000),[0,9000]);
 assert.deepEqual(cleanRange(10000,10000,10000),[9999,10000]);
});
test("crop can trim intersecting long notes without altering source",()=>{
 const notes=cropNotes(chart,[2000,3000],"all",0,"trim");
 assert.deepEqual(notes.map(n=>[n.t,n.end]),[[2000,2500],[2300,3000]]);
 assert.equal(cropNotes(chart,[2000,3000],"all",0,"whole").length,0);
 assert.equal(chart.notes[1].t,1500);
 assert.deepEqual(expandHoldBoundaries(chart,[2000,3000]),[1500,3600]);
 assert.equal(cropNotes(chart,[0,4000],"right").length,1);
});
test("precise zoom, pan and snap",()=>{
 assert.deepEqual(zoomWindow([0,10000],5000,.5,10000),[2500,7500]);
 assert.deepEqual(panWindow([2500,7500],7000,10000),[5000,10000]);
 close(snapTime(chart,1517,4),1500);
});
test("target BPM matches reference tempo, with rate bounds",()=>{
 close(chartTempo(chart,2000),120);close(rateForBpm(chart,2000,90),.75);
 close(rateForBpm(chart,3500,10000),2);
 assert.equal(cropStats(chart,[2000,3000],cropNotes(chart,[2000,3000],"all",0,"trim")).crossing,2);
 assert.equal(chartIdentity(chart),chartIdentity(structuredClone(chart)));
});
test("fixed repetitions stop at the selected count",()=>{
 const t=new RepetitionTracker({mode:"fixed",target:3});
 assert.equal(t.record({acc:80}),true);assert.equal(t.record({acc:99}),true);assert.equal(t.record({acc:100}),false);assert.equal(t.label,"3 / 3");assert.equal(t.best,100);
});
test("mastery requires consecutive successful repetitions",()=>{
 const t=new RepetitionTracker({mode:"mastery",target:2,accuracy:95});
 for(const acc of [99,92,96])assert.equal(t.record({acc}),true);
 assert.equal(t.streak,1);assert.equal(t.record({acc:97}),false);assert.equal(t.completed,4);
});
test("continuous and single repetition modes",()=>{
 assert.equal(new RepetitionTracker({mode:"once"}).record({acc:80}),false);
 assert.equal(new RepetitionTracker({mode:"infinite"}).record({acc:80}),true);
});
test("HTML contains every statically bound application control",async()=>{
 const {readFile}=await import("node:fs/promises");
 const html=await readFile(new URL("../index.html",import.meta.url),"utf8"),js=await readFile(new URL("../app.js",import.meta.url),"utf8");
 const ids=new Set(Array.from(html.matchAll(/\bid="([^"]+)"/g),m=>m[1])),dynamic=new Set(["bindMode","constant","mirror","odOverride","resetKeys","resetSettings"]);
 const missing=Array.from(new Set(Array.from(js.matchAll(/\$\("([^"]+)"\)/g),m=>m[1]))).filter(id=>!ids.has(id)&&!dynamic.has(id));
 assert.deepEqual(missing,[]);
});

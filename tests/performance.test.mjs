import test from "node:test";
import assert from "node:assert/strict";
import {FrameBudget,CanvasSurface} from "../performance.js";
import {PracticePlayer} from "../player-core.js";
import {notesInRange,cropNotes} from "../cropper.js";
test("native 30, 60 and 120 Hz are not mistaken for overload",()=>{
 for(const hz of [30,60,120]){const b=new FrameBudget();for(let i=0;i<180;i++)b.observe(1000/hz,1000/hz*.15);assert.equal(b.reduced,false);assert.equal(b.spikes,0);assert.ok(Math.abs(b.fps-hz)<.01)}
});
test("sustained render pressure lowers effects, resolution only next attempt",()=>{
 const b=new FrameBudget({memory:8,cores:8,dpr:2});for(let i=0;i<60;i++)b.observe(16.67,2);
 for(let i=0;i<25;i++)b.observe(33.33,15);
 assert.equal(b.reduced,true);assert.equal(b.dpr,2);b.nextAttempt();assert.equal(b.dpr,1.25);
});
test("low-memory backing resolution cap",()=>assert.equal(new FrameBudget({memory:4,cores:4,dpr:3}).dpr,1.25));
test("canvas layout reads only when invalidated; DPR changes don't trigger layout",()=>{
 let reads=0,transforms=0,callback;
 const c={width:0,height:0,getContext:()=>({setTransform(){transforms++}}),getBoundingClientRect(){reads++;return{width:300,height:500}}};
 const s=new CanvasSurface(c,class{constructor(cb){callback=cb}observe(){}});
 for(let i=0;i<120;i++)s.get(2);assert.equal(reads,1);assert.equal(transforms,1);assert.equal(c.width,600);
 s.get(1);assert.equal(reads,1);assert.equal(c.width,300);callback();s.get(1);assert.equal(reads,2);
});
test("deadline fast path skips lane scans and preserves boundary semantics",()=>{
 const p=new PracticePlayer([{t:1000,end:1000,lane:0},{t:1300,end:1700,lane:1}],4);
 let scans=0;const orig=p.current.bind(p);p.current=i=>{scans++;return orig(i)};
 p.advance(0);const before=scans;for(let t=1;t<900;t+=5)p.advance(t);
 assert.equal(scans,before);const end=1000+p.windows[0];p.advance(end);assert.equal(p.score.count,0);p.advance(end+.01);assert.equal(p.score.count,1);
 p.press(1,1300);p.release(1,1700);assert.deepEqual(p.score.counts,[1,0,0,0,0,2]);
});
test("indexed windows retain crossing holds and exact crop boundary semantics",()=>{
 const chart={keys:4,notes:Array.from({length:10000},(_,i)=>({t:i*10,end:i===1?90000:i*10,lane:i%4}))};
 const a=79800,b=80000;
 assert.deepEqual(notesInRange(chart,a,b),chart.notes.filter(n=>n.t<=b&&n.end>=a));
 const result=cropNotes(chart,[a,b],"all",0,"trim");
 assert.ok(result.some(n=>n.trimmed&&n.t===a&&n.end===b));assert.equal(result.filter(n=>n.end===n.t).length,20);
});

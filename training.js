import {generate,patterns} from "./engine.js?v=44";
import {ACC_WEIGHTS} from "./player-core.js?v=46";
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const num=(v,f)=>Number.isFinite(+v)&&String(v).trim()!==""?+v:f;
export function normalizeTraining(c={}){
 const start=clamp(Math.round(num(c.bpm,160)),30,400);
 return {bpm:start,keys:clamp(Math.round(num(c.keys,4)),4,9),division:[2,4,8].includes(+c.division)?+c.division:4,bars:clamp(Math.round(num(c.bars,8)),1,32),step:clamp(Math.round(num(c.step,5)),1,50),ceiling:clamp(Math.round(num(c.ceiling,Math.min(400,start+40))),start,400),target:clamp(num(c.target,97),50,100),passes:clamp(Math.round(num(c.passes,2)),1,10),minutes:clamp(num(c.minutes,2),.5,10)};
}
export class BpmLadder{
 constructor(config){this.config=normalizeTraining(config);this.bpm=this.config.bpm;this.streak=0;this.complete=false;this.highest=null;}
 record(acc){
  if(this.complete)return {next:false,message:"Ladder complete"};
  const c=this.config;this.streak=acc>=c.target?this.streak+1:0;
  if(this.streak<c.passes)return {next:true,message:this.bpm+" BPM · "+this.streak+"/"+c.passes+" passes · "+(acc<c.target?"Repeat to reach "+c.target+"%":"One step closer")};
  this.highest=this.bpm;
  if(this.bpm>=c.ceiling){this.complete=true;return {next:false,message:"Goal reached · "+this.bpm+" BPM mastered"}}
  const old=this.bpm;this.bpm=Math.min(c.ceiling,this.bpm+c.step);this.streak=0;
  return {next:true,message:old+" BPM mastered · Next "+this.bpm+" BPM"};
 }
}
const ordered=(a,b)=>a.t-b.t||a.lane-b.lane;
export function composeTraining(sequence,config,{seconds=null}={}){
 const c=normalizeTraining(config),ids=sequence.filter(id=>patterns.some(p=>p.id===id));
 if(!ids.length)throw Error("Add at least one pattern.");
 const beat=60000/c.bpm,block=c.bars*4*beat,duration=seconds===null?block*ids.length:clamp(seconds,30,600)*1000;
 const notes=[],timing=[],sections=[];let offset=1000,remaining=duration,i=0;
 while(remaining>1e-5){
  const id=ids[i%ids.length],length=Math.min(block,remaining),end=remaining<=block+1e-5?1000+duration:offset+length,src=generate(id,c.bpm,c.keys,c.bars,c.division);
  for(const n of src.notes){const t=offset+n.t-1000;if(t>=end-1e-5)continue;notes.push({lane:n.lane,t,end:Math.max(t,Math.min(end-0.01,offset+n.end-1000))})}
  // Red timing point resets SV at each transition.
  for(const p of src.timing){const t=offset+p.t-1000;if(t<end)timing.push({...p,t})}
  sections.push({start:offset,end,name:src.title,id});
  offset=end;remaining=1000+duration-offset;i++;
 }
 return {title:seconds===null?"Pattern chain":"Endurance",artist:"Training tools",version:c.bpm+" BPM · "+c.keys+"K",keys:c.keys,od:5,notes:notes.sort(ordered),timing,duration:1000+duration,pattern:ids[0],trainingSections:sections};
}
export function isolateTraining(notes,keys,mode,lane=0){
 const middle=Math.floor(keys/2);
 return notes.filter(n=>mode==="left"?n.lane<middle:mode==="right"?n.lane>=Math.ceil(keys/2):mode==="center"?keys%2&&n.lane===middle:mode==="lane"?n.lane===lane:true);
}
export class WeaknessTracker{
 constructor(range,rate=1){this.range=[...range];this.span=4000*rate;this.bins=new Map();}
 record(ev){
  if(!Number.isFinite(ev.chartAt))return;
  const i=Math.max(0,Math.floor((Math.min(this.range[1]-.001,ev.chartAt)-this.range[0])/this.span));
  let b=this.bins.get(i);if(!b){b={i,count:0,weight:0,miss:0};this.bins.set(i,b)}
  b.count++;b.weight+=ACC_WEIGHTS[ev.grade];if(ev.grade===0)b.miss++;
 }
 weakest(notes){
  const candidates=[...this.bins.values()].filter(b=>b.weight<b.count*305);
  if(!candidates.length)return null;
  // Loss divided by at least four judgements keeps a single isolated
  // imperfect tap from beating a genuinely difficult phrase.
  candidates.sort((a,b)=>(b.count*305-b.weight)/Math.max(4,b.count)-(a.count*305-a.weight)/Math.max(4,a.count)||b.miss-a.miss||a.i-b.i);
  const b=candidates[0];let start=this.range[0]+b.i*this.span,end=Math.min(this.range[1],start+this.span);
  // Keep crossing holds intact and provide small context before/after.
  start=Math.max(this.range[0],start-250);end=Math.min(this.range[1],end+250);
  let changed=true;
  while(changed){changed=false;for(const n of notes){if(n.end>n.t&&n.end>start&&n.t<end){if(n.t<start){start=n.t;changed=true}if(n.end>end){end=n.end;changed=true}}}}
  const selected=notes.filter(n=>n.t>=start&&n.end<=end);
  return selected.length?{range:[start,end],notes:selected,accuracy:100*b.weight/(305*b.count),miss:b.miss}:null;
 }
}
// A compact editor model: each note occupies [step, step+length] on one lane;
// overlapping heads and holds are replaced on edit, including a held tail.
export class PatternGrid{
 constructor(keys=4,steps=16,notes=[]){this.keys=clamp(keys|0,4,9);this.steps=clamp(steps|0,4,64);this.notes=[];for(const n of notes)this.set(n.lane,n.step,n.length)}
 set(lane,step,length=0){
  if(!Number.isInteger(lane)||!Number.isInteger(step)||lane<0||lane>=this.keys||step<0||step>=this.steps)return;
  length=clamp(Math.round(num(length,0)),0,this.steps-step);
  this.notes=this.notes.filter(n=>n.lane!==lane||n.step+n.length<step||n.step>step+length);
  this.notes.push({lane,step,length});this.notes.sort((a,b)=>a.step-b.step||a.lane-b.lane);
 }
 at(lane,step){return this.notes.find(n=>n.lane===lane&&step>=n.step&&step<=n.step+n.length)}
 toggle(lane,step,length=0){const n=this.at(lane,step);if(n){this.notes=this.notes.filter(x=>x!==n);return}this.set(lane,step,length)}
 resize(keys,steps){this.keys=clamp(keys|0,4,9);this.steps=clamp(steps|0,4,64);this.notes=this.notes.filter(n=>n.lane<this.keys&&n.step<this.steps).map(n=>({...n,length:Math.min(n.length,this.steps-n.step)}))}
 chart(bpm,division,repeats=1,title="Custom pattern"){
  const c=normalizeTraining({keys:this.keys,bpm,division});const dt=60000/c.bpm/c.division,notes=[],count=clamp(Math.round(num(repeats,4)),1,32);
  for(let i=0;i<count;i++)for(const n of this.notes){const t=1000+(i*this.steps+n.step)*dt;notes.push({lane:n.lane,t,end:t+Math.min(n.length,this.steps-n.step)*dt-(n.length&&n.step+n.length>=this.steps?.01:0)})}
  return {title:String(title).trim().slice(0,80)||"Custom pattern",artist:"Custom patterns",version:c.bpm+" BPM · "+this.keys+"K",keys:this.keys,od:5,notes,timing:[{t:1000,beatLength:60000/c.bpm,meter:4,uninherited:true,sv:1}],duration:1000+this.steps*dt*count,pattern:"custom"};
 }
}

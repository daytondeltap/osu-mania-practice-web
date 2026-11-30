import {BeatGrid} from "./metronome.js?v=44";
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
export function cleanRange(start,end,duration,minSpan=1){
 const d=Math.max(0,Number(duration)||0),a=clamp(Number(start)||0,0,d),b=clamp(Number(end)||0,0,d);
 let lo=Math.min(a,b),hi=Math.max(a,b);
 if(hi-lo<minSpan){hi=Math.min(d,lo+minSpan);lo=Math.max(0,hi-minSpan)}
 return [lo,hi];
}
export function snapTime(chart,t,division=4){
 const grid=new BeatGrid(chart,{mode:"chart",division},1,0),phase=grid.phase(t),next=grid.next(t);
 const nearest=t-phase.t<=next.t-t?phase.t:next.t;
 return clamp(nearest,0,chart.duration);
}
// Index immutable chart notes once. Prefix maxima retain holds that started
// before the viewport, while binary search skips irrelevant early notes.
const indexes=new WeakMap();
export function notesInRange(chart,start,end){
 let index=indexes.get(chart);
 if(!index||index.notes!==chart.notes){
  const notes=chart.notes;const ends=new Float64Array(notes.length);
  let max=-Infinity;for(let i=0;i<notes.length;i++){max=Math.max(max,notes[i].end);ends[i]=max}
  index={notes,ends};indexes.set(chart,index);
 }
 const {notes,ends}=index;let lo=0,hi=notes.length;
 while(lo<hi){const mid=(lo+hi)>>>1;if(ends[mid]<start)lo=mid+1;else hi=mid}
 const result=[];for(let i=lo;i<notes.length&&notes[i].t<=end;i++)if(notes[i].end>=start)result.push(notes[i]);
 return result;
}
export function cropNotes(chart,range,mode="all",lane=0,boundary="whole"){
 const [a,b]=range,mid=chart.keys/2;
 const valid=n=>mode==="left"?n.lane<Math.floor(mid):mode==="right"?n.lane>=Math.ceil(mid):mode==="lane"?n.lane===lane:mode==="holds"?n.end>n.t:mode==="taps"?n.end===n.t:true;
 return notesInRange(chart,a,b).filter(valid).flatMap(n=>{
  if(n.end===n.t)return n.t>=a&&n.t<b?[n]:[];
  if(boundary==="trim")return n.end>a&&n.t<b?[{...n,t:Math.max(a,n.t),end:Math.min(b,n.end),trimmed:n.t<a||n.end>b}]:[];
  return n.t>=a&&n.end<=b?[n]:[];
 });
}
export function expandHoldBoundaries(chart,range){
 let [a,b]=range,changed=true;
 while(changed){
  changed=false;
  for(const n of notesInRange(chart,a,b))if(n.end>n.t&&n.end>a&&n.t<b){
   if(n.t<a){a=n.t;changed=true}
   if(n.end>b){b=n.end;changed=true}
  }
 }
 return cleanRange(a,b,chart.duration);
}
export function zoomWindow(view,center,factor,duration){
 const width=Math.min(duration,Math.max(Math.min(750,duration),(view[1]-view[0])*factor));
 const ratio=clamp((center-view[0])/Math.max(1,view[1]-view[0]),0,1);
 const start=clamp(center-width*ratio,0,Math.max(0,duration-width));
 return [start,start+width];
}
export function panWindow(view,delta,duration){
 const width=Math.min(duration,view[1]-view[0]),a=clamp(view[0]+delta,0,Math.max(0,duration-width));return [a,a+width];
}
export function chartTempo(chart,t){
 const grid=new BeatGrid(chart,{mode:"chart"},1,0);return grid.bpmAt(t);
}
export function rateForBpm(chart,t,bpm){return clamp(bpm/chartTempo(chart,t),.25,2)}
export function cropStats(chart,range,notes){
 const seconds=(range[1]-range[0])/1000;
 const long=notes.filter(n=>n.end>n.t).length;
 const crossing=notesInRange(chart,...range).filter(n=>n.end>n.t&&n.end>range[0]&&n.t<range[1]&&(n.t<range[0]||n.end>range[1])).length;
 return {count:notes.length,holds:long,crossing,nps:notes.length/Math.max(.001,seconds),duration:seconds,bpm:chartTempo(chart,range[0])};
}
export function chartIdentity(c){
 // Compact fingerprint independent of difficulty filenames or session IDs.
 let h=2166136261;
 const feed=n=>{h^=n|0;h=Math.imul(h,16777619)};
 for(const n of c.notes){feed(n.lane);feed(Math.round(n.t*10));feed(Math.round(n.end*10))}
 for(const t of c.timing){feed(Math.round(t.t*10));feed(Math.round(t.beatLength*100))}
 return c.keys+":"+c.notes.length+":"+(h>>>0).toString(16);
}
export class RepetitionTracker{
 constructor({mode="once",target=5,accuracy=95}={}){
  this.mode=["once","fixed","infinite","mastery"].includes(mode)?mode:"once";
  this.target=this.mode==="once"?1:clamp(Math.round(Number(target)||5),1,99);
  this.accuracy=clamp(Number(accuracy)||95,50,100);
  this.completed=0;this.streak=0;this.results=[];this.best=null;
 }
 record(result){
  this.completed++;const pass=result.acc>=this.accuracy;
  this.streak=pass?this.streak+1:0;
  this.results.push({...result,pass,index:this.completed});if(this.results.length>100)this.results.shift();
  this.best=this.best===null?result.acc:Math.max(this.best,result.acc);
  return this.shouldContinue();
 }
 shouldContinue(){return this.mode==="infinite"||this.mode==="fixed"&&this.completed<this.target||this.mode==="mastery"&&this.streak<this.target}
 get progress(){return this.mode==="mastery"?this.streak:this.completed}
 get label(){return this.mode==="infinite"?String(this.completed):this.progress+" / "+this.target}
}

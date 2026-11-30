/**
 * Chart-aware metronome. All grid events use chart milliseconds; Web Audio
 * converts those to the current playback clock and schedules short click
 * envelopes ahead of time. Fixed tempo is measured in actual wall-clock BPM.
 */
export const METRONOME_DEFAULTS={enabled:false,mode:"chart",bpm:160,division:1,beats:4,accent:true,volume:.55};
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const finite=(v,f)=>Number.isFinite(Number(v))?Number(v):f;
const mod=(n,d)=>((n%d)+d)%d;
export function normalizeMetronome(value={}){
 const v={...METRONOME_DEFAULTS,...value};
 return {enabled:!!v.enabled,mode:v.mode==="fixed"?"fixed":"chart",bpm:clamp(Math.round(finite(v.bpm,160)),30,400),division:[1,2,3,4].includes(+v.division)?+v.division:1,beats:clamp(Math.round(finite(v.beats,4)),2,7),accent:!!v.accent,volume:clamp(finite(v.volume,.55),0,1)};
}
export function tapBpm(taps){
 const recent=taps.slice(-6);
 if(recent.length<2)return null;
 const intervals=recent.slice(1).map((t,i)=>t-recent[i]).filter(d=>d>=150&&d<=2000);
 if(!intervals.length)return null;
 intervals.sort((a,b)=>a-b);
 const median=intervals[Math.floor(intervals.length/2)];
 const good=intervals.filter(d=>Math.abs(d-median)<=median*.3);
 return clamp(Math.round(60000/(good.reduce((s,d)=>s+d,0)/good.length)),30,400);
}
export class BeatGrid{
 constructor(chart,options={},rate=1,anchor=0){
  this.settings=normalizeMetronome(options);this.rate=Math.max(.05,finite(rate,1));
  const s=this.settings;
  const red=(chart?.timing||[]).filter(x=>x.uninherited&&Number.isFinite(x.t)&&Number.isFinite(x.beatLength)&&x.beatLength>0).sort((a,b)=>a.t-b.t);
  this.points=s.mode==="fixed"?[{t:anchor,length:60000/s.bpm*this.rate,meter:s.beats}]:
    red.map(p=>({t:p.t,length:p.beatLength,meter:clamp(Math.round(finite(p.meter,4)),1,32)}));
  if(!this.points.length)this.points=[{t:anchor,length:60000/s.bpm,meter:s.beats}];
  // When timing points share a timestamp, the last red point wins.
  this.points=this.points.filter((p,i,a)=>a[i+1]?.t!==p.t);
 }
 indexAt(t){
  let lo=0,hi=this.points.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(this.points[mid].t<=t+1e-6)lo=mid+1;else hi=mid}
  return Math.max(0,lo-1);
 }
 event(p,i,step){
  const d=this.settings.division,sub=mod(step,d),beat=mod(Math.floor(step/d),p.meter);
  return {t:p.t+step*p.length/d,beat,sub,meter:p.meter,step,index:i,accent:this.settings.accent&&sub===0&&beat===0,bpm:60000/p.length*this.rate};
 }
 next(t){
  let i=this.indexAt(t),p=this.points[i],step=Math.ceil((t-p.t)/(p.length/this.settings.division)-1e-7),e=this.event(p,i,step);
  // A new uninherited timing point defines a fresh beat origin. Do not
  // continue the old tempo beyond it (including exact boundary collisions).
  const after=this.points[i+1];
  if(after&&e.t>=after.t-1e-6){i++;p=after;e=this.event(p,i,0)}
  return e;
 }
 after(e){return this.next(e.t+0.01)}
 phase(t){
  const i=this.indexAt(t),p=this.points[i],step=Math.floor((t-p.t)/(p.length/this.settings.division)+1e-7),event=this.event(p,i,step);
  return {...event,elapsed:Math.max(0,(t-event.t)/this.rate)};
 }
 bpmAt(t){return 60000/this.points[this.indexAt(t)].length*this.rate}
}
export class ClickTrack{
 constructor(ctx,grid,clock,{volume=grid.settings.volume,limit=Infinity,horizon=100}={}){
  this.ctx=ctx;this.grid=grid;this.clock=clock;this.volume=volume;this.limit=limit;this.horizon=horizon;
  this.pending=new Set();this.nextEvent=null;this.interval=null;this.running=false;
 }
 start(){
  this.stop();this.running=true;
  this.nextEvent=this.grid.next(this.clock());
  this.pump();this.interval=setInterval(()=>this.pump(),25);
 }
 pump(){
  if(!this.running||!this.ctx||this.ctx.state!=="running")return;
  const t=this.clock(),rate=this.grid.rate,limit=Math.min(this.limit,t+this.horizon*rate);
  if(!Number.isFinite(t))return;
  // Skip missed beats rather than playing a burst after a suspended tab.
  if(!this.nextEvent||this.nextEvent.t<t-45*rate)this.nextEvent=this.grid.next(t);
  for(let i=0;this.nextEvent.t<=limit&&i<32;i++){
   const e=this.nextEvent;this.nextEvent=this.grid.after(e);
   if(this.volume<=0)continue;
   this.click(e,this.ctx.currentTime+Math.max(.003,(e.t-t)/rate/1000));
  }
 }
 click(e,time){
  try{
   const osc=this.ctx.createOscillator(),gain=this.ctx.createGain(),duration=e.sub?.034:.05;
   osc.type="triangle";osc.frequency.setValueAtTime(e.accent?1360:e.sub?920:1120,time);
   const level=Math.max(.0001,this.volume*(e.accent?.135:e.sub?.06:.095));
   gain.gain.setValueAtTime(.0001,time);gain.gain.linearRampToValueAtTime(level,time+.003);gain.gain.exponentialRampToValueAtTime(.0001,time+duration);
   osc.connect(gain);gain.connect(this.ctx.destination);const entry={osc,gain};this.pending.add(entry);
   osc.onended=()=>{this.pending.delete(entry);try{osc.disconnect();gain.disconnect()}catch{}};
   osc.start(time);osc.stop(time+duration+.008);
  }catch{}
 }
 stop(){
  this.running=false;clearInterval(this.interval);this.interval=null;
  for(const entry of this.pending){try{entry.gain.disconnect();entry.osc.stop()}catch{}}
  this.pending.clear();this.nextEvent=null;
 }
}

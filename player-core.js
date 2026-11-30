/**
 * ManiaLab practice runtime, adapted from MIT Web-Osu-Mania by Danny Duong.
 * Timing windows (beatmapParser.ts), scoring (systems/score.ts), lane queues
 * (systems/input.ts), head/tail judgement (sprites/tap/tap.ts, hold/hold.ts).
 * Independent implementation for silent drills, range loops and local charts.
 */
export const JUDGEMENTS = [0,50,100,200,300,320];
export const ACC_WEIGHTS = [0,50,100,200,300,305];
export const JUDGE_COLORS = ["#f17b86","#c2a5df","#f4c575","#8be4aa","#91c8ff","#d1f3ff"];
const bonusValue=[0,4,8,16,32,32],bonusChange=[-100,-44,-24,-8,1,2];
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
export function hitWindows(od=5,rate=1){
 od=clamp(Number.isFinite(od)?od:5,0,10);rate=Math.max(.1,rate);
 return [188-3*od,151-3*od,127-3*od,97-3*od,64-3*od,od<=5?22.4-.6*od:24.9-1.1*od].map(w=>w*rate);
}
export function judge(delta,windows,scale=1){
 const a=Math.abs(delta);for(let g=5;g>=1;g--)if(a<=windows[g]*scale)return g;return 0;
}
export class Score {
 constructor(total,keys,onJudgement=()=>{}){
  this.totalPossible=total;this.counts=[0,0,0,0,0,0];this.combo=0;this.maxCombo=0;this.score=0;this.weight=0;this.count=0;this.bonus=100;this.errors=[];this.errorSum=0;this.errorSq=0;this.recent=[];this.early=0;this.late=0;this.onJudgement=onJudgement;
  this.lanes=Array.from({length:keys},()=>({count:0,weight:0,miss:0,errors:[]}));
 }
 get accuracy(){return this.count?100*this.weight/(this.count*305):100}
 get mean(){return this.errors.length?this.errorSum/this.errors.length:0}
 get unstableRate(){const m=this.mean;return this.errors.length>1?10*Math.sqrt(Math.max(0,this.errorSq/this.errors.length-m*m)):0}
 breakCombo(){this.combo=0}
 hit(grade,lane,error,kind,at,chartAt=at){
  this.counts[grade]++;this.count++;this.weight+=ACC_WEIGHTS[grade];
  this.bonus=clamp(this.bonus+bonusChange[grade],0,100);
  this.score+=500000/Math.max(1,this.totalPossible)*(JUDGEMENTS[grade]+bonusValue[grade]*Math.sqrt(this.bonus))/320;
  const l=this.lanes[lane];l.count++;l.weight+=ACC_WEIGHTS[grade];
  if(!grade){this.combo=0;l.miss++}else{this.combo++;this.maxCombo=Math.max(this.combo,this.maxCombo)}
  if(Number.isFinite(error)){
   this.errors.push(error);this.errorSum+=error;this.errorSq+=error*error;l.errors.push(error);
   if(error<-1)this.early++;else if(error>1)this.late++;
   this.recent.push({error,grade,at});if(this.recent.length>80)this.recent.shift();
  }
  this.onJudgement({grade,lane,error,kind,at,chartAt,combo:this.combo});
 }
}
/** Precompute the signed pixel-time integral. SV changes affect notes already
 * flying, rather than multiplying distance by the note's endpoint SV. */
export function createScrollMap(chart,constant=false){
 const src=(chart.timing||[]).filter(p=>Number.isFinite(p.t)).slice().sort((a,b)=>a.t-b.t);
 const red=src.filter(p=>p.uninherited&&p.beatLength>0),duration=chart.duration||Math.max(0,src.at(-1)?.t||0);
 const lengths=new Map();
 for(let i=0;i<red.length;i++){
  const p=red[i],span=Math.max(0,Math.min(duration,red[i+1]?.t??duration)-Math.max(0,p.t));
  lengths.set(p.beatLength,(lengths.get(p.beatLength)||0)+span);
 }
 const base=[...lengths].sort((a,b)=>b[1]-a[1])[0]?.[0]||red[0]?.beatLength||500;
 let beat=red[0]?.beatLength||base,sv=1;
 const points=[{t:Math.min(0,src[0]?.t??0),speed:1,pos:0}];
 for(const p of src){
  if(p.uninherited&&p.beatLength>0){beat=p.beatLength;sv=1}
  else if(!p.uninherited)sv=Number.isFinite(p.sv)&&p.sv>0?p.sv:(p.beatLength<0?100/-p.beatLength:1);
  const speed=constant?1:clamp(base/beat*sv,.05,20);
  const prev=points.at(-1),pos=prev.pos+(p.t-prev.t)*prev.speed;
  if(p.t===prev.t)points[points.length-1]={t:p.t,speed,pos};else points.push({t:p.t,speed,pos});
 }
 function position(t){
  let lo=0,hi=points.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(points[mid].t<=t)lo=mid+1;else hi=mid}
  const p=points[Math.max(0,lo-1)];return p.pos+(t-p.t)*p.speed;
 }
 return {points,position,distance:(a,b)=>position(b)-position(a)};
}
export class PracticePlayer{
 constructor(notes,keys,{od=5,rate=1,onJudgement}={}){
  this.rate=rate;this.windows=hitWindows(od,rate);this.nextDeadline=-Infinity;
  this.lanes=Array.from({length:keys},()=>[]);
  this.cursors=Array(keys).fill(0);this.inputTimes=[];this.sources=Array.from({length:keys},()=>new Set());
  this.notes=notes.map((n,i)=>({...n,id:i,head:false,tail:n.end<=n.t,holding:false,broken:false,done:false})).sort((a,b)=>a.t-b.t||a.lane-b.lane);
  for(const n of this.notes)this.lanes[n.lane].push(n);
  this.score=new Score(this.notes.reduce((a,n)=>a+1+(n.end>n.t?1:0),0),keys,onJudgement);
 }
 isPressed(lane){return !!this.sources[lane]?.size}
 kps(t){const cutoff=t-1000*this.rate;while(this.inputTimes.length&&this.inputTimes[0]<cutoff)this.inputTimes.shift();return this.inputTimes.length}
 current(lane){const a=this.lanes[lane];while(this.cursors[lane]<a.length&&a[this.cursors[lane]].done)this.cursors[lane]++;return a[this.cursors[lane]]}
 _head(n,grade,error,at){if(n.head)return;this.nextDeadline=-Infinity;n.head=true;n.broken=grade===0;n.holding=!n.tail&&this.isPressed(n.lane);this.score.hit(grade,n.lane,error,"head",at,n.t);if(n.tail)n.done=true}
 _tail(n,grade,error,at){if(n.tail)return;this.nextDeadline=-Infinity;n.tail=true;n.holding=false;n.done=true;this.score.hit(grade,n.lane,error,"tail",at,n.end)}
 advance(t){
  // Resolve expired heads/tails chronologically, so scoring/combo is
  // independent of FPS and the order of columns.
  if(t<=this.nextDeadline)return;
  for(;;){
   let first=null,kind="",deadline=Infinity;
   for(let i=0;i<this.lanes.length;i++){
    const n=this.current(i);if(!n)continue;
    const head=!n.head,d=head?n.t+this.windows[0]:n.end+this.windows[0]*1.5;
    if(d<deadline){first=n;kind=head?"head":"tail";deadline=d}
   }
   if(!first||deadline>=t){this.nextDeadline=deadline;break;}
   if(kind==="head")this._head(first,0,null,deadline);else this._tail(first,0,null,deadline);
  }
 }
 press(lane,t,source="keyboard"){
  const tokens=this.sources[lane];if(!tokens||tokens.has(source))return false;
  const already=tokens.size>0;tokens.add(source);if(already)return false;
  this.inputTimes.push(t);
  this.advance(t);const n=this.current(lane);if(!n)return true;
  if(n.head&&!n.tail){n.holding=true;return true}
  if(Math.abs(t-n.t)>this.windows[0])return true;
  const error=(t-n.t)/this.rate;this._head(n,judge(t-n.t,this.windows),error,t);return true;
 }
 release(lane,t,source="keyboard"){
  const tokens=this.sources[lane];if(!tokens||!tokens.delete(source)||tokens.size)return false;
  this.advance(t);const n=this.current(lane);
  if(n?.head&&!n.tail&&n.holding){
   n.holding=false;const delta=t-n.end;
   if(Math.abs(delta)<=this.windows[0]*1.5){
    this._tail(n,n.broken?1:judge(delta,this.windows,1.5),delta/this.rate,t);
   }else if(delta<0){n.broken=true;this.score.breakCombo()}
  }
  return true;
 }
 suspendInputs(){for(let l=0;l<this.lanes.length;l++){this.sources[l].clear();const n=this.current(l);if(n)n.holding=false}}
 finish(t){this.advance(t+this.windows[0]*2+1);for(const n of this.notes){if(!n.head)this._head(n,0,null,t);if(!n.tail)this._tail(n,0,null,t)}}
}
export class PlaybackClock{
 constructor(start,rate,now){this.start=start;this.rate=rate;this.anchor=now;this.paused=false;this.last=start;this.lastCorrection=now}
 time(now){return this.paused?this.start:this.start+(now-this.anchor)*this.rate}
 pause(now){this.start=this.time(now);this.anchor=now;this.paused=true;return this.start}
 resume(now){this.anchor=now;this.paused=false;this.lastCorrection=now}
 correct(mediaTime,now){
  if(this.paused||!Number.isFinite(mediaTime))return;
  const t=this.time(now),diff=mediaTime-t,elapsed=clamp(now-this.lastCorrection,0,100);
  this.lastCorrection=now;
  // Gradual adjustment avoids sudden note jumps and prevents a backward
  // clock on ordinary frames. Silent playback never enters this path.
  if(Math.abs(diff)>18*this.rate)this.start+=clamp(diff*.06,-elapsed*this.rate*.35,elapsed*this.rate*.35);
 }
}


// HTML media time is in ORIGINAL song seconds even when playbackRate changes.
// Set both rate properties so loading/seeking/resuming cannot restore 1x.
export function configurePracticeAudio(media,rate){
 const speed=clamp(Number.isFinite(rate)?rate:1,.25,2);
 media.defaultPlaybackRate=speed;
 media.playbackRate=speed;
 if("preservesPitch" in media)media.preservesPitch=true;
 else if("webkitPreservesPitch" in media)media.webkitPreservesPitch=true;
 return speed;
}
export function playPracticeAudio(media,rate,chartTime){
 configurePracticeAudio(media,rate);
 // No division by speed: currentTime is a source-audio timestamp.
 media.currentTime=Math.max(0,chartTime/1000);
 return media.play();
}

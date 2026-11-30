// Bounded frame statistics and quality governor. Never changes chart time,
// input windows, or refresh rate; only optional effects and backing resolution.
export class FrameBudget {
 constructor({memory=8,cores=8,dpr=1}={}){
  this.cap=memory<=4||cores<=4?1.25:memory<=6||cores<=6?1.75:2.5;
  this.dpr=Math.min(dpr,this.cap);this.samples=new Float32Array(120);
  this.count=0;this.cursor=0;this.interval=16.67;this.best=Infinity;this.pressure=0;
  this.reduced=false;this.p95=0;this.spikes=0;this.fps=60;this.lastReport=0;this.frames=0;
 }
 observe(delta,cost){
  if(!(delta>0&&delta<200&&cost>=0))return;
  this.samples[this.cursor]=delta;this.cursor=(this.cursor+1)%this.samples.length;
  this.count=Math.min(this.count+1,this.samples.length);this.frames++;
  // Estimate native refresh using the faster frames, without treating a
  // 30Hz or 120Hz screen as a performance problem.
  this.best=Math.min(this.best,delta);
  if(this.frames<=30)this.interval=this.best;
  else if(delta<this.interval*1.15)this.interval=this.interval*.96+delta*.04;
  const bad=cost>this.interval*.65||delta>this.interval*1.6&&cost>this.interval*.30;
  this.pressure=Math.max(0,Math.min(24,this.pressure+(bad?2:-.5)));
  if(this.frames>30&&this.pressure>=18)this.reduced=true;
  if(this.frames%30===0){
   const sorted=Array.from(this.samples.subarray(0,this.count)).sort((a,b)=>a-b);
   this.p95=sorted[Math.max(0,Math.ceil(sorted.length*.95)-1)];
   this.spikes=sorted.filter(x=>x>this.interval*1.6).length;
   this.fps=1000/(sorted.reduce((a,b)=>a+b,0)/sorted.length);
  }
 }
 nextAttempt(){
  if(this.reduced)this.dpr=Math.min(this.dpr,1.25);
  this.pressure=0;this.count=0;this.cursor=0;this.frames=0;this.best=Infinity;
 }
}
// Cache layout measurements outside the animation hot path. The observer
// invalidates on real layout changes; DPR changes are checked separately.
export class CanvasSurface {
 constructor(canvas,observe=globalThis.ResizeObserver){
  this.canvas=canvas;this.ctx=canvas.getContext("2d");this.dirty=true;
  if(observe){this.observer=new observe(()=>{this.dirty=true});this.observer.observe(canvas)}
 }
 invalidate(){this.dirty=true}
 get(ratio=1){
  if(this.dirty||ratio!==this.ratio){
   if(this.dirty||!this.w){const rect=this.canvas.getBoundingClientRect();this.w=rect.width||this.w||200;this.h=rect.height||this.h||100;}
   this.ratio=ratio;const W=Math.max(1,Math.round(this.w*ratio)),H=Math.max(1,Math.round(this.h*ratio));
   if(this.canvas.width!==W)this.canvas.width=W;if(this.canvas.height!==H)this.canvas.height=H;
   this.ctx.setTransform(ratio,0,0,ratio,0,0);this.dirty=false;
  }
  return {ctx:this.ctx,w:this.w,h:this.h};
 }
}

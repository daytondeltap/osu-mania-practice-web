import {JUDGE_COLORS,JUDGEMENTS} from "./player-core.js?v=46";
import {layoutStage,arrowAngle} from "./playfield-layout.js?v=46";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const palettes={classic:["#f0f3fa","#81b0ee","#81b0ee","#f0f3fa"],cool:["#87aaf9","#81e1db","#a0e0f7","#a49bf6"],mono:["#dce5f4","#dce5f4","#dce5f4","#dce5f4"],rose:["#e6e5fd","#de9ed9","#de9ed9","#e6e5fd"]};
export function laneColor(i,k,theme="classic"){
 const p=palettes[theme]||palettes.classic;
 if(k%2&&i===Math.floor(k/2)&&k>1)return theme==="mono"?p[0]:"#eacb72";
 if(k===4)return p[i];
 if(theme==="classic"||theme==="rose"){
  if(k<=2)return p[1];
  // Symmetric alternating fingers, with the primary color at the centre.
  return p[(Math.floor((k-1)/2)-Math.min(i,k-1-i))%2?0:1];
 }
 return p[i%p.length];
}
export function rgba(hex,a){const n=parseInt(hex.slice(1),16);return "rgba("+(n>>16)+","+((n>>8)&255)+","+(n&255)+","+clamp(a,0,1)+")"}
function rounded(ctx,x,y,w,h,r){
 ctx.beginPath();ctx.roundRect(x,y,Math.max(0,w),Math.max(0,h),Math.max(0,Math.min(r,w/2,h/2)));
}
function shape(ctx,style,x,y,w,h,angle=0){
 ctx.beginPath();
 if(style==="bars"){ctx.roundRect(x-w/2,y-h/2,w,h,Math.min(2,h*.1));return}
 if(style==="circles"){ctx.ellipse(x,y,w/2,h/2,0,0,Math.PI*2);return}
 if(style==="diamonds"){
  ctx.moveTo(x,y-h/2);ctx.lineTo(x+w/2,y);ctx.lineTo(x,y+h/2);ctx.lineTo(x-w/2,y);ctx.closePath();return;
 }
 // Independent vector arrow; normalized size and direction match the layout.
 const poly=[[0,-.5],[.49,-.015],[.22,-.015],[.22,.5],[-.22,.5],[-.22,-.015],[-.49,-.015]],c=Math.cos(angle),s=Math.sin(angle);
 poly.forEach(([px,py],i)=>{const xx=x+(px*c-py*s)*w,yy=y+(px*s+py*c)*h;i?ctx.lineTo(xx,yy):ctx.moveTo(xx,yy)});ctx.closePath();
}
function spriteCanvas(w,h,dpr){
 if(typeof OffscreenCanvas!=="undefined")return new OffscreenCanvas(Math.max(1,Math.ceil(w*dpr)),Math.max(1,Math.ceil(h*dpr)));
 const c=document.createElement("canvas");c.width=Math.max(1,Math.ceil(w*dpr));c.height=Math.max(1,Math.ceil(h*dpr));return c;
}
class SpriteAtlas{
 constructor(geo,settings,dpr){
  this.g=geo;this.s=settings;this.dpr=dpr;this.cache=new Map();
 }
 get(lane,kind="tap"){
  const key=lane+":"+kind;if(this.cache.has(key))return this.cache.get(key);
  const {keys,style,noteWidth,noteHeight}=this.g,angle=arrowAngle(lane,keys,this.s.upscroll),color=laneColor(lane,keys,this.s.colorTheme);
  const border=clamp(this.s.noteBorder??1.5,0,Math.min(5,noteWidth*.15,noteHeight*.2)),extra=style==="arrows"&&Math.abs(Math.sin(angle*2))>.1?1.42:1;
  const margin=Math.max(3,border+1),w=noteWidth*extra+margin*2,h=noteHeight*extra+margin*2;
  const c=spriteCanvas(w,h,this.dpr),ctx=c.getContext("2d");ctx.setTransform(this.dpr,0,0,this.dpr,0,0);
  const sw=Math.max(1,noteWidth-border),sh=Math.max(1,noteHeight-border),x=w/2,y=h/2;
  shape(ctx,style,x,y,sw,sh,angle);
  if(kind==="tail")ctx.fillStyle=rgba(color,.55);
  else{
   const grad=ctx.createLinearGradient(0,y-sh/2,0,y+sh/2);grad.addColorStop(0,color);grad.addColorStop(1,rgba(color,.84));ctx.fillStyle=grad;
  }
  ctx.fill();
  if(border>0){ctx.strokeStyle=kind==="tail"?rgba(color,.7):"rgba(246,250,255,.74)";ctx.lineWidth=border;ctx.stroke()}
  // Highlight is baked into the texture; no per-note gradient creation.
  if(style==="bars"&&kind!=="tail"){
   ctx.fillStyle="rgba(255,255,255,.16)";ctx.fillRect(x-sw/2+border/2,y-sh/2+border/2,Math.max(0,sw-border),Math.min(2,sh*.10));
  }
  const sprite={canvas:c,width:w,height:h};this.cache.set(key,sprite);return sprite;
 }
 draw(ctx,lane,y,kind="tap",opacity=1){
  const s=this.get(lane,kind),cx=lane*this.g.stride+this.g.laneWidth/2,cy=this.g.noteCenter(y);
  ctx.globalAlpha=opacity;ctx.drawImage(s.canvas,cx-s.width/2,cy-s.height/2,s.width,s.height);ctx.globalAlpha=1;
 }
}
export function paintPreview(ctx,w,h,chart,notes,start,end,settings){
 const lw=w/chart.keys,duration=Math.max(1,end-start),pad=6,dir=settings.upscroll?1:-1;
 ctx.fillStyle="#0c1018";ctx.fillRect(0,0,w,h);
 for(let i=0;i<chart.keys;i++){ctx.fillStyle=i%2?"#161b25":"#111721";ctx.fillRect(i*lw,0,lw,h);ctx.fillStyle="#28313e";ctx.fillRect(i*lw,0,1,h)}
 const yOf=t=>dir===-1?h-pad-(t-start)/duration*(h-pad*2):pad+(t-start)/duration*(h-pad*2);
 const last=Array(chart.keys).fill(-Infinity);let minimum=Infinity;
 for(const n of notes){if(n.t<start||n.t>end)continue;const d=n.t-last[n.lane];if(d>0)minimum=Math.min(minimum,d);last[n.lane]=n.t}
 const previewHeight=clamp(minimum/duration*(h-pad*2)*.72,1.5,h<115?4:7);
 for(const n of notes){
  if(n.end<start||n.t>end)continue;const y=yOf(n.t),ey=yOf(n.end),color=laneColor(n.lane,chart.keys,settings.colorTheme),width=lw*.88,height=Math.min(previewHeight,clamp(lw*.18,1.5,7));
  if(n.end>n.t){ctx.fillStyle=rgba(color,.3);ctx.fillRect(n.lane*lw+lw*.11,Math.min(y,ey),lw*.78,Math.abs(y-ey))}
  if(n.t>=start){shape(ctx,"bars",(n.lane+.5)*lw,y,width,height);ctx.fillStyle=color;ctx.fill()}
 }
}
export class StageRenderer {
 constructor(keys){
  this.keys=keys;this.lanes=Array.from({length:keys},()=>({glow:0,scale:1,hit:0,pressed:false}));this.judgement=null;this.comboAt=0;this.lastFrame=0;this.atlas=null;this.atlasKey="";this.positions=new WeakMap();this.beams=[];this.beamKey="";
 }
 pulse(lane,grade,now){const l=this.lanes[lane];if(l){l.hit=grade?1:.28;l.hitColor=JUDGE_COLORS[grade]}this.comboAt=now}
 judgment(ev,now){this.pulse(ev.lane,ev.grade,now);this.judgement={...ev,now}}
 draw(ctx,w,h,game,settings,t,frame,keyLabel){
  const g=layoutStage(w,h,this.keys,settings),{keys:k,laneWidth:lw,stride,hit,dir,deck,playHeight,style,noteHeight:nh,noteWidth:nw}=g;
  const reduced=settings.reducedMotion||settings.performanceMode,dt=clamp(frame-(this.lastFrame||frame),1,50);this.lastFrame=frame;
  const dpr=game.renderDpr??Math.min(2.5,globalThis.devicePixelRatio||1),atlasKey=[lw.toFixed(2),nh.toFixed(2),nw.toFixed(2),style,settings.colorTheme,settings.upscroll,settings.noteBorder,dpr].join("|");
  if(atlasKey!==this.atlasKey){this.atlas=new SpriteAtlas(g,settings,dpr);this.atlasKey=atlasKey;for(let i=0;i<k;i++){this.atlas.get(i,"tap");if(game.player.lanes[i].some(n=>n.end>n.t))this.atlas.get(i,"tail")}}else this.atlas.g=g;
  ctx.clearRect(0,0,w,h);ctx.fillStyle=rgba("#080a10",settings.stageOpacity??.82);ctx.fillRect(0,0,w,h);
  const speed=g.pixelsPerChartMs(game.rate),offset=Number(settings.noteOffset)||0,pos=game.scroll.position(t),opacity=clamp(settings.receptorOpacity??1,0,1);
  const receptorOn=settings.receptorLighting!==false;
  const beamKey=[hit,dir,playHeight,settings.colorTheme,dpr].join("|");
  if(!reduced&&receptorOn&&(this.beamKey!==beamKey||this.beamContext!==ctx)){
   this.beamKey=beamKey;this.beamContext=ctx;
   this.beams=Array.from({length:k},(_,i)=>{const color=laneColor(i,k,settings.colorTheme),beam=ctx.createLinearGradient(0,hit,0,hit+dir*playHeight*.35);beam.addColorStop(0,rgba(color,.48));beam.addColorStop(.45,rgba(color,.13));beam.addColorStop(1,rgba(color,0));return beam});
  }
  for(let i=0;i<k;i++){
   const x=i*stride,a=this.lanes[i],color=laneColor(i,k,settings.colorTheme),pressed=game.player.isPressed(i);
   a.glow=pressed?1:a.glow*Math.exp(-dt/(reduced?8:105));
   a.scale+=((pressed?.93:1)-a.scale)*(1-Math.exp(-dt/(reduced?1:45)));
   a.hit*=Math.exp(-dt/(reduced?16:100));
   ctx.fillStyle=rgba(i%2?"#11151e":"#0d1018",settings.stageOpacity??.82);ctx.fillRect(x,0,lw,h);
   if(settings.showStageSides!==false){ctx.fillStyle="#242b38";ctx.fillRect(x,0,1,h)}
   if(receptorOn&&a.glow>.01){
    if(!reduced){const beamLength=playHeight*.35;ctx.globalAlpha=a.glow*opacity;ctx.fillStyle=this.beams[i];ctx.fillRect(x,Math.min(hit,hit+dir*beamLength),lw,beamLength);ctx.globalAlpha=1}
    else{ctx.fillStyle=rgba(color,.09*a.glow*opacity);ctx.fillRect(x,Math.min(hit,hit+dir*playHeight*.18),lw,playHeight*.18)}
   }
   if(style==="bars"){
    ctx.fillStyle="#171b25";ctx.fillRect(x,dir<0?hit:0,lw,deck);
    if(receptorOn&&a.glow>.01){ctx.fillStyle=rgba(color,.1*a.glow*opacity);ctx.fillRect(x,dir<0?hit:0,lw,deck)}
   }
  }
  // Centered targets for shapes; a bar's leading edge aligns to the hit line.
  // A little after-line space is shown for late judgments, as on a rhythm stage.
  for(let i=0;i<k;i++){
   const x=i*stride,cx=x+lw/2,color=laneColor(i,k,settings.colorTheme),a=this.lanes[i],pressed=game.player.isPressed(i);
   if(style==="bars"){
    ctx.fillStyle=rgba("#cadaee",.26*opacity);ctx.fillRect(x,hit-4,lw,8);
    if(receptorOn&&a.glow>.01){ctx.fillStyle=rgba(color,.9*a.glow*opacity);ctx.fillRect(x+1,hit-2,lw-2,4)}
   }else{
    ctx.save();ctx.globalAlpha=opacity;shape(ctx,style,cx,hit,nw,nh,arrowAngle(i,k,settings.upscroll));ctx.fillStyle=receptorOn?rgba(color,.18+.46*a.glow):"rgba(255,255,255,.045)";ctx.fill();ctx.strokeStyle=pressed&&receptorOn?color:"rgba(200,210,228,.55)";ctx.lineWidth=clamp(lw*.043,1.5,4);ctx.stroke();ctx.restore();
   }
  }
  ctx.save();ctx.beginPath();const extension=style==="bars"?Math.min(deck,nh*.65):Math.min(deck,nh*.7);ctx.rect(0,dir<0?0:Math.max(0,hit-extension),w,playHeight+extension);ctx.clip();
  for(let lane=0;lane<k;lane++){
   const col=game.player.lanes[lane],color=laneColor(lane,k,settings.colorTheme),x=lane*stride,bw=g.holdWidth,bx=x+(lw-bw)/2;
   for(let j=game.player.cursors[lane];j<col.length;j++){
    const n=col[j];if(n.done)continue;
    let points=this.positions.get(n);if(!points){points=[game.scroll.position(n.t),game.scroll.position(n.end)];this.positions.set(n,points)}
    let y=hit+dir*((points[0]-pos)*speed+offset),ey=hit+dir*((points[1]-pos)*speed+offset);
    if((dir<0&&y<-nh*1.5)||(dir>0&&y>h+nh*1.5))break;
    if(n.head&&n.end>n.t&&!n.broken)y=hit;
    if(n.end>n.t){
     const top=Math.min(y,ey),bottom=Math.max(y,ey);if(bottom< -nh||top>h+nh)continue;
     const alpha=n.broken?.24:n.holding?.68:.42;
     ctx.fillStyle=rgba(color,alpha);ctx.fillRect(bx,top,bw,Math.max(1,bottom-top));
     ctx.fillStyle=rgba(color,Math.min(1,alpha+.18));ctx.fillRect(bx,top,Math.min(2,bw/5),Math.max(1,bottom-top));ctx.fillRect(bx+bw-Math.min(2,bw/5),top,Math.min(2,bw/5),Math.max(1,bottom-top));
     this.atlas.draw(ctx,lane,ey,"tail",n.broken?.5:1);
     if(!n.head||n.holding)this.atlas.draw(ctx,lane,y,"tap",n.broken?.52:1);
    }else if(!n.head)this.atlas.draw(ctx,lane,y);
   }
  }
  ctx.restore();
  for(let i=0;i<k;i++){
   const x=i*stride,cx=x+lw/2,a=this.lanes[i],color=laneColor(i,k,settings.colorTheme),pressed=game.player.isPressed(i),angle=arrowAngle(i,k,settings.upscroll);
   if(style==="bars"){
    const goal=g.goalRadius*2*a.scale;
    ctx.save();ctx.globalAlpha=opacity;
    if(receptorOn&&a.glow>.1&&!reduced){ctx.shadowColor=color;ctx.shadowBlur=13*a.glow;}
    shape(ctx,"diamonds",cx,g.goalY,goal,goal);ctx.fillStyle=receptorOn?rgba(color,.16+.75*a.glow):"#333c4c";ctx.fill();ctx.lineWidth=1;ctx.strokeStyle=pressed?color:"#4b566a";ctx.stroke();ctx.restore();
   }else if(receptorOn&&a.glow>.01){
    ctx.save();ctx.globalAlpha=a.glow*opacity*.76;shape(ctx,style,cx,hit,nw*a.scale,nh*a.scale,angle);ctx.strokeStyle=color;ctx.lineWidth=clamp(lw*.037,1.4,3.5);if(!reduced){ctx.shadowColor=color;ctx.shadowBlur=9*a.glow}ctx.stroke();ctx.restore();
   }
   if(receptorOn&&a.hit>.03){
    if(style==="bars"){ctx.fillStyle=rgba(a.hitColor||color,.65*a.hit*opacity);ctx.fillRect(x+1,hit-2,lw-2,4)}
    else{ctx.save();shape(ctx,style,cx,hit,nw,nh,angle);ctx.strokeStyle=rgba(a.hitColor||color,.68*a.hit*opacity);ctx.lineWidth=clamp(lw*.045,1.5,4);ctx.stroke();ctx.restore()}
   }
   if(settings.showKeyLabels!==false){
    const y=style==="bars"?g.goalY-dir*(g.goalRadius+20):hit-dir*(nw/2+18);
    ctx.textAlign="center";ctx.font="600 "+clamp(lw*.22,8,13)+"px system-ui";ctx.fillStyle=pressed?"#f4f8ff":"#8695ac";ctx.fillText(keyLabel(i),cx,clamp(y,11,h-5));
   }
  }
  const posY=clamp(settings.stageHudPosition??.66,.25,.78),judgeY=clamp(dir<0?h*(1-posY):h*posY-44,65,h-80);
  ctx.textAlign="center";
  if(t<game.range[0]){
   const sec=Math.max(1,Math.ceil((game.range[0]-t)/game.rate/1000));ctx.font="bold 48px system-ui";ctx.fillStyle="#e3ecfb";ctx.fillText(String(sec),w/2,judgeY);ctx.font="600 10px system-ui";ctx.fillStyle="#a9b5cb";ctx.fillText("GET READY",w/2,judgeY+23);
  }else if(settings.showJudgement!==false&&this.judgement){
   const j=this.judgement,age=frame-j.now;
   if(age<950&&(settings.show300g!==false||j.grade!==5)){
    const fade=clamp((950-age)/260,0,1),scale=reduced?1:1+.16*Math.exp(-age/66),fontSize=clamp(w*.105,24,46)*scale;
    ctx.save();ctx.globalAlpha=fade;ctx.font="800 "+fontSize+"px system-ui";ctx.fillStyle=JUDGE_COLORS[j.grade];ctx.strokeStyle="#0b1018";ctx.lineWidth=3;const word=j.grade?String(JUDGEMENTS[j.grade]):"MISS";ctx.strokeText(word,w/2,judgeY);ctx.fillText(word,w/2,judgeY);
    ctx.font="600 11px system-ui";
    if(Number.isFinite(j.error)&&Math.abs(j.error)>19){ctx.fillStyle=j.error<0?"#8ae0ae":"#e8b77c";ctx.fillText((j.error<0?"EARLY ":"LATE ")+Math.abs(j.error).toFixed(0)+" ms",w/2,judgeY+18)}ctx.restore();
   }
  }
  if(settings.stageCombo!==false&&game.player.score.combo){
   const scale=reduced?1:1+.08*Math.exp(-(frame-this.comboAt)/80);ctx.font="bold "+clamp(24*scale,12,27)+"px system-ui";ctx.fillStyle="rgba(230,237,252,.84)";ctx.fillText(game.player.score.combo+"×",w/2,judgeY+47);
  }
  if(settings.showErrorBar!==false){
   const y=dir<0?Math.min(h-8,hit+deck*.89):Math.max(8,hit-deck*.89),cx=w/2,half=Math.min(w*.42,190),windows=game.player.windows;
   ctx.fillStyle="rgba(4,7,12,.85)";ctx.fillRect(cx-half,y-6,half*2,12);
   for(let g=1;g<=5;g++){const extent=half*windows[g]/windows[0];ctx.fillStyle=rgba(JUDGE_COLORS[g],.35);ctx.fillRect(cx-extent,y-3,extent*2,6)}
   ctx.fillStyle="#d6e0f2";ctx.fillRect(cx-1,y-6,2,12);
   for(let i=Math.max(0,game.player.score.recent.length-24);i<game.player.score.recent.length;i++){const m=game.player.score.recent[i];const age=Math.max(0,(t-m.at)/game.rate),alpha=clamp(1-age/2200,0,1);if(!alpha)continue;const x=cx+clamp(m.error*game.rate/windows[0],-1,1)*half;ctx.fillStyle=rgba(JUDGE_COLORS[m.grade],alpha);ctx.fillRect(x-1,y-5,2,10)}
   if(game.player.score.errors.length){const x=cx+clamp(game.player.score.mean*game.rate/windows[0],-1,1)*half;ctx.fillStyle="#eef3ff";ctx.beginPath();ctx.moveTo(x-4,y-9);ctx.lineTo(x+4,y-9);ctx.lineTo(x,y-4);ctx.closePath();ctx.fill()}
  }
  if(settings.showFpsCounter){ctx.textAlign="left";ctx.font="11px ui-monospace,monospace";ctx.fillStyle="#8b9cb2";ctx.fillText(Math.round(game.fps||60)+" FPS"+(game.budget?.p95?" · p95 "+game.budget.p95.toFixed(1)+" ms · "+game.budget.spikes+" spikes":"")+(game.budget?.reduced?" · Auto low":""),6,14)}
 }
}

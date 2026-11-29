import {JUDGE_COLORS,JUDGEMENTS} from "./player-core.js?v=2";
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const tones=["#86baff","#edf2fb","#edf2fb","#86baff"];
const palettes={classic:["#80b6ff","#e5e9f3","#e5e9f3","#80b6ff"],cool:["#89acf9","#81e1db","#a0e0f7","#a49bf6"],mono:["#dce5f4","#dce5f4","#dce5f4","#dce5f4"],rose:["#e6a3df","#e6e5fd","#e6e5fd","#e6a3df"]};
export function laneColor(i,k,theme="classic"){
 const p=palettes[theme]||tones;
 if(k%2&&i===Math.floor(k/2))return theme==="mono"?p[0]:"#f6d481";
 if(k===4)return p[i];
 if(theme==="classic"||theme==="rose")return p[Math.min(i,k-1-i)%2];
 return p[i%p.length];
}
function rgba(hex,a){const n=parseInt(hex.slice(1),16);return "rgba("+(n>>16)+","+((n>>8)&255)+","+(n&255)+","+clamp(a,0,1)+")"}
function rounded(ctx,x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,Math.max(0,w),Math.max(0,h),Math.max(0,Math.min(r,w/2,h/2)))}
function marker(ctx,style,cx,cy,r,direction){
 ctx.beginPath();
 if(style==="circles"){ctx.arc(cx,cy,r*.8,0,Math.PI*2)}
 else if(style==="arrows"){
  const base=[[0,-1],[1,0],[.48,0],[.48,.94],[-.48,.94],[-.48,0],[-1,0]];
  const ang=direction*Math.PI/2,co=Math.cos(ang),si=Math.sin(ang);
  base.forEach(([x,y],i)=>{const tx=cx+(x*co-y*si)*r,ty=cy+(x*si+y*co)*r;i?ctx.lineTo(tx,ty):ctx.moveTo(tx,ty)});ctx.closePath();
 }else{
  ctx.moveTo(cx,cy-r);ctx.lineTo(cx+r,cy);ctx.lineTo(cx,cy+r);ctx.lineTo(cx-r,cy);ctx.closePath();
 }
}
function direction(i,k){if(k===4)return [3,2,0,1][i];return [3,2,0,1][i%4]}
function tap(ctx,x,y,lw,nh,style,color,i,k,opacity=1,flat=false){
 ctx.save();ctx.globalAlpha=opacity;
 const margin=clamp(lw*.07,1,5),radius=Math.min(lw*.36,nh*.92),cx=x+lw/2;
 if(style==="bars"||flat){
  const xx=x+margin,ww=Math.max(2,lw-margin*2),hh=Math.max(4,nh);
  rounded(ctx,xx,y-hh/2,ww,hh,2);
  const g=ctx.createLinearGradient(0,y-hh/2,0,y+hh/2);
  g.addColorStop(0,color);g.addColorStop(1,rgba(color,.76));ctx.fillStyle=g;ctx.fill();
  ctx.fillStyle="rgba(255,255,255,.37)";ctx.fillRect(xx+1,y-hh/2+1,Math.max(0,ww-2),1.2);
 }else{
  marker(ctx,style,cx,y,radius,direction(i,k));ctx.fillStyle=color;ctx.fill();ctx.strokeStyle="rgba(255,255,255,.35)";ctx.lineWidth=1.2;ctx.stroke();
 }
 ctx.restore();
}
export function paintPreview(ctx,w,h,chart,notes,start,end,settings){
 const lw=w/chart.keys, duration=Math.max(1,end-start),pad=9,dir=settings.upscroll?1:-1;
 ctx.fillStyle="#0e111a";ctx.fillRect(0,0,w,h);
 for(let i=0;i<chart.keys;i++){
  ctx.fillStyle=i%2?"#161b25":"#111721";ctx.fillRect(i*lw,0,lw,h);
  ctx.fillStyle="#29313f";ctx.fillRect(i*lw,0,1,h);
 }
 const yOf=t=>dir===-1?h-pad-(t-start)/duration*(h-pad*2):pad+(t-start)/duration*(h-pad*2);
 for(const n of notes){
  if(n.end<start||n.t>end)continue;const y=yOf(n.t),ey=yOf(n.end),color=laneColor(n.lane,chart.keys,settings.colorTheme);
  if(n.end>n.t){ctx.fillStyle=rgba(color,.33);ctx.fillRect(n.lane*lw+lw*.27,Math.min(y,ey),lw*.46,Math.abs(y-ey))}
  if(n.t>=start)tap(ctx,n.lane*lw,y,lw,clamp(lw*.22,3,7),settings.style,color,n.lane,chart.keys);
 }
}
export class StageRenderer {
 constructor(keys){this.keys=keys;this.lanes=Array.from({length:keys},()=>({glow:0,scale:1,hit:0,pressed:false}));this.judgement=null;this.comboAt=0;this.lastFrame=0}
 pulse(lane,grade,now){const l=this.lanes[lane];if(l){l.hit=grade?1:.2;l.hitColor=JUDGE_COLORS[grade]}this.comboAt=now}
 judgment(ev,now){this.pulse(ev.lane,ev.grade,now);this.judgement={...ev,now}}
 draw(ctx,w,h,game,settings,t,frame,keyLabel){
  const k=this.keys,spacing=Math.min(settings.laneSpacing||0,Math.max(0,w/k-8)),lw=(w-spacing*(k-1))/k, stride=lw+spacing;
  const hit=settings.upscroll?clamp(settings.hitPositionOffset,35,h*.4):h-clamp(settings.hitPositionOffset,35,h*.4),dir=settings.upscroll?1:-1;
  const reduced=settings.reducedMotion||settings.performanceMode,dt=clamp(frame-(this.lastFrame||frame),1,50);this.lastFrame=frame;
  ctx.clearRect(0,0,w,h);ctx.fillStyle="#080a10";ctx.fillRect(0,0,w,h);
  const playHeight=dir<0?hit:h-hit, speed=playHeight/Math.max(180,11485/(settings.scrollSpeed||20))/game.rate;
  const offset=Number(settings.noteOffset)||0,pos=game.scroll.position(t);
  const keyH=dir<0?h-hit:hit;
  for(let i=0;i<k;i++){
   const x=i*stride,a=this.lanes[i],color=laneColor(i,k,settings.colorTheme),pressed=game.player.isPressed(i);
   a.glow=pressed?1:a.glow*Math.exp(-dt/(reduced?12:90));
   a.scale+=( (pressed ? .83 : 1)-a.scale)*(1-Math.exp(-dt/(reduced?1:42)));
   a.hit*=Math.exp(-dt/(reduced?18:105));
   ctx.fillStyle=i%2?"#10131b":"#0c1017";ctx.fillRect(x,0,lw,h);
   ctx.fillStyle="#202733";ctx.fillRect(x,0,1,h);
   if(settings.receptorLighting!==false&&a.glow>.01){
    if(!reduced){const beam=ctx.createLinearGradient(0,hit,0,hit+dir*playHeight*.4);beam.addColorStop(0,rgba(color,.42*a.glow));beam.addColorStop(.5,rgba(color,.09*a.glow));beam.addColorStop(1,rgba(color,0));ctx.fillStyle=beam;ctx.fillRect(x+1,Math.min(hit,hit+dir*playHeight*.4),lw-2,playHeight*.4)}
    ctx.fillStyle=rgba(color,.035*a.glow);ctx.fillRect(x+1,0,lw-2,h);
   }
   // Actual receptor deck is separate from the falling-note area.
   ctx.fillStyle="#151921";ctx.fillRect(x,dir<0?hit:0,lw,keyH);
   if(settings.receptorLighting!==false&&a.glow>.01){
    ctx.fillStyle=rgba(color,.11*a.glow);ctx.fillRect(x,dir<0?hit:0,lw,keyH);
   }
  }
  ctx.save();ctx.beginPath();ctx.rect(0,dir<0?0:hit,w,playHeight);ctx.clip();
  for(let lane=0;lane<k;lane++){
   const col=game.player.lanes[lane],color=laneColor(lane,k,settings.colorTheme),x=lane*stride;
   const nh=clamp((settings.noteScale||.9)*(settings.style==="bars"?13:lw*.40),4,lw*.48);
   for(let j=game.player.cursors[lane];j<col.length;j++){
    const n=col[j];if(n.done)continue;
    let y=hit+dir*((game.scroll.position(n.t)-pos)*speed+offset),ey=hit+dir*((game.scroll.position(n.end)-pos)*speed+offset);
    if((dir<0&&y<-nh)||(dir>0&&y>h+nh))break;
    if(n.head&&n.end>n.t)y=hit;
    if(n.end>n.t){
     const top=Math.min(y,ey),bottom=Math.max(y,ey),bw=lw*.54,bx=x+(lw-bw)/2;
     if(bottom<0||top>h)continue;
     const alpha=n.broken ? .27 : n.holding ? .77 : .53;
     ctx.fillStyle=rgba(color,alpha);ctx.fillRect(bx,top,bw,Math.max(1,bottom-top));
     ctx.fillStyle=rgba(color,Math.min(1,alpha+.22));ctx.fillRect(bx,top,2,Math.max(1,bottom-top));ctx.fillRect(bx+bw-2,top,2,Math.max(1,bottom-top));
     if(n.holding&&!reduced){ctx.fillStyle=rgba("#ffffff",.14);ctx.fillRect(bx+2,top,bw-4,Math.max(1,bottom-top))}
     tap(ctx,x,ey,lw,nh,settings.style,color,lane,k,n.broken ? .48 : 1);
     if(!n.head||n.holding)tap(ctx,x,y,lw,nh,settings.style,color,lane,k,n.broken ? .48 : 1);
    }else if(!n.head)tap(ctx,x,y,lw,nh,settings.style,color,lane,k);
   }
  }
  ctx.restore();
  // Hit line and responsive key markers; smooth release fade.
  ctx.fillStyle="#8391ab";ctx.globalAlpha=.7;ctx.fillRect(0,hit-1,w,2);ctx.globalAlpha=1;
  for(let i=0;i<k;i++){
   const x=i*stride,a=this.lanes[i],color=laneColor(i,k,settings.colorTheme),pressed=game.player.isPressed(i),deckY=hit-dir*Math.min(35,keyH*.28),r=clamp(lw*.22,4,20)*a.scale;
   const lit=settings.receptorLighting!==false;
   if(lit&&a.hit>.015){
    ctx.fillStyle=rgba(a.hitColor||color,.85*a.hit);ctx.fillRect(x+2,hit-2,lw-4,4);
    if(!reduced){const rr=r+(1-a.hit)*lw*.3;ctx.strokeStyle=rgba(a.hitColor||color,.65*a.hit);ctx.lineWidth=1.7;ctx.beginPath();ctx.arc(x+lw/2,deckY,rr,0,Math.PI*2);ctx.stroke()}
   }
   ctx.save();if(lit&&a.glow>.1&&!reduced){ctx.shadowColor=color;ctx.shadowBlur=10*a.glow}
   marker(ctx,settings.style,x+lw/2,deckY,r,direction(i,k));ctx.fillStyle=lit&&pressed?color:lit?rgba(color,.28+.28*a.glow):"#444c5b";ctx.fill();ctx.lineWidth=1;ctx.strokeStyle=lit&&pressed?"#f2f6ff":"#555e6d";ctx.stroke();ctx.restore();
   if(settings.showKeyLabels!==false){ctx.textAlign="center";ctx.font="600 "+clamp(lw*.24,8,12)+"px system-ui";ctx.fillStyle=pressed?"#f8fcff":"#778497";ctx.fillText(keyLabel(i),x+lw/2,clamp(deckY-dir*(r+17),12,h-5))}
  }
  const judgeY=dir<0?hit*.54:hit+(h-hit)*.46;
  ctx.textAlign="center";
  if(t<game.range[0]){
   const sec=Math.max(1,Math.ceil((game.range[0]-t)/game.rate/1000));ctx.font="700 52px system-ui";ctx.fillStyle="#dbe8f8";ctx.fillText(String(sec),w/2,judgeY);ctx.font="600 11px system-ui";ctx.fillStyle="#8c9ab3";ctx.fillText("GET READY",w/2,judgeY+24);
  }else if(settings.showJudgement!==false&&this.judgement){
   const j=this.judgement,age=frame-j.now;
   if(age<850&&(settings.show300g!==false||j.grade!==5)){
    const fade=clamp((850-age)/250,0,1),scale=reduced?1:1+.18*Math.exp(-age/62),fontSize=clamp(w*.11,23,44)*scale;
    ctx.save();ctx.globalAlpha=fade;ctx.font="800 "+fontSize+"px system-ui";ctx.fillStyle=JUDGE_COLORS[j.grade];
    if(!reduced){ctx.shadowColor=rgba(JUDGE_COLORS[j.grade],.4);ctx.shadowBlur=12}
    ctx.fillText(j.grade?String(JUDGEMENTS[j.grade]):"MISS",w/2,judgeY);
    ctx.shadowBlur=0;ctx.font="600 11px system-ui";ctx.fillStyle="#a5b3c9";
    if(Number.isFinite(j.error)&&Math.abs(j.error)>19){ctx.fillStyle=j.error<0?"#8ae0ae":"#e8b77c";ctx.fillText((j.error<0?"EARLY ":"LATE ")+Math.abs(j.error).toFixed(0)+" ms",w/2,judgeY+19)}
    ctx.restore();
   }
  }
  if(settings.stageCombo!==false&&game.player.score.combo){
   const scale=reduced?1:1+.07*Math.exp(-(frame-this.comboAt)/80);ctx.textAlign="center";ctx.font="600 "+clamp(23*scale,12,25)+"px system-ui";ctx.fillStyle="rgba(222,232,249,.82)";ctx.fillText(game.player.score.combo+"×",w/2,judgeY+49);
  }
  if(settings.showErrorBar!==false){
   const y=dir<0?Math.min(h-7,hit+keyH*.85):Math.max(7,hit-keyH*.85),cx=w/2,half=w*.34,windows=game.player.windows;
   for(let g=1;g<=5;g++){const extent=half*windows[g]/windows[0];ctx.fillStyle=rgba(JUDGE_COLORS[g],.23);ctx.fillRect(cx-extent,y-2,extent*2,4)}
   ctx.fillStyle="#c9d7ec";ctx.fillRect(cx-1,y-6,2,12);
   for(const m of game.player.score.recent.slice(-24)){const age=Math.max(0,(t-m.at)/game.rate),alpha=Math.max(.11,1-age/2200);if(alpha===.11&&age>5500)continue;const x=cx+clamp(m.error*game.rate/windows[0],-1,1)*half;ctx.fillStyle=rgba(JUDGE_COLORS[m.grade],alpha);ctx.fillRect(x-1,y-5,2,10)}
  }
  if(settings.showFpsCounter){ctx.textAlign="left";ctx.font="11px ui-monospace,monospace";ctx.fillStyle="#8795aa";ctx.fillText(Math.round(game.fps||60)+" FPS",6,14)}
 }
}

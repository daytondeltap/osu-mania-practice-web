import {normalizeTraining,BpmLadder,composeTraining,isolateTraining,WeaknessTracker,PatternGrid} from "./training.js?v=46";
import {CanvasSurface,FrameBudget} from "./performance.js?v=44";
import {defaults,keyModes,parseOsu,beatAt} from "./upstream.js?v=48";
import {PracticePlayer,PlaybackClock,createScrollMap,JUDGE_COLORS,configurePracticeAudio,playPracticeAudio} from "./player-core.js?v=46";
import {StageRenderer,paintPreview,laneColor} from "./stage-renderer.js?v=46";
import {layoutStage,desiredStageWidth} from "./playfield-layout.js?v=46";
import {BeatGrid,ClickTrack,normalizeMetronome,tapBpm} from "./metronome.js?v=44";
import {patterns,generate,analyze,isolate,unzip} from "./engine.js?v=44";
import {cleanRange,snapTime,cropNotes,expandHoldBoundaries,zoomWindow,panWindow,chartTempo,rateForBpm,cropStats,chartIdentity,RepetitionTracker,notesInRange} from "./cropper.js?v=44";
const $=id=>document.getElementById(id), clamp=(x,a,b)=>Math.min(b,Math.max(a,x)), fmt=t=>{let s=Math.max(0,Math.floor(t/1000));return Math.floor(s/60)+":"+String(s%60).padStart(2,"0")}, name=id=>patterns.find(p=>p.id===id)?.name||id;
const esc=s=>String(s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const load=(k,d)=>{try{return JSON.parse(localStorage.getItem(k))||d}catch{return d}},save=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const savedSettings=load("mania-lab-settings",{});
let settings={...structuredClone(defaults),...savedSettings,mods:{...defaults.mods,...savedSettings.mods},keybinds:{...structuredClone(defaults.keybinds),...savedSettings.keybinds}}, history=load("mania-lab-history",[]), group="All", selected="streams", chart, segments=[], range=[0,0], imported=[], archive=null, audioUrl=null, page="library", game=null, raf=0, ctxAudio=null, activeSegment=-1, toastTimeout;
if(!Number.isFinite(settings.mods.odOverride))settings.mods.odOverride=-1;
if(savedSettings.autoLaneWidth===undefined&&savedSettings.laneWidth&&savedSettings.laneWidth!==76)settings.autoLaneWidth=false;
let libraryView=load("mania-lab-view","grid")==="list"?"list":"grid";
let filtersVisible=load("mania-lab-filters",true)!==false;
function syncLibraryView(){
 $("patternGrid").classList.toggle("list-view",libraryView==="list");
 $("viewGrid").setAttribute("aria-pressed",String(libraryView==="grid"));
 $("viewList").setAttribute("aria-pressed",String(libraryView==="list"));
 document.querySelector("main").classList.toggle("filters-hidden",!filtersVisible);
 $("filterToggle").setAttribute("aria-expanded",String(filtersVisible));
}
$("filterToggle").onclick=()=>{filtersVisible=!filtersVisible;save("mania-lab-filters",filtersVisible);syncLibraryView();requestAnimationFrame(renderPatterns)};
for(const [id,view] of [["viewGrid","grid"],["viewList","list"]])$(id).onclick=()=>{libraryView=view;save("mania-lab-view",view);syncLibraryView();renderPatterns()};
function updateStageLayout(){
 if(!game)return;
 $("gameCanvas").style.setProperty("--stage-width",Math.round(desiredStageWidth(game.chart.keys,innerWidth,settings))+"px");
 surfaces.get($("gameCanvas"))?.invalidate();
 $("game").classList.toggle("minimal-hud",!!settings.minimalHud);
 $("gameBody").dataset.align=settings.stageAlignment||"center";
}

const keyLabel=k=>k?.replace(/^Gamepad(\d+)$/,"PAD $1").replace(/^Key/,"").replace("Space","SPACE").replace("Semicolon",";").replace("Comma",",").replace("Period",".")||"—";
function keysFor(k){return settings.keybinds?.keyModes?.[k-1]||keyModes[k-1]}
function toast(s){$("toast").textContent=s;$("toast").classList.remove("hidden");clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$("toast").classList.add("hidden"),3300)}
function readConfig(){let bpm=clamp(+$("bpm").value||160,30,400),keys=+$("keys").value,bars=+$("bars").value,division=+$("division").value;return {bpm,keys,bars,division}}
function makeChart(id=selected){const c=readConfig();return generate(id,c.bpm,c.keys,c.bars,c.division)}
function showPage(p){if(p!==page)stopListen();page=p;document.querySelector("main").classList.toggle("crop-active",p==="analyzer");for(const el of document.querySelectorAll(".page"))el.classList.toggle("hidden",el.id!==p);for(const el of document.querySelectorAll("nav button"))el.classList.toggle("active",el.dataset.page===p);if(p==="analyzer")requestAnimationFrame(drawAnalysis);if(p==="progress")renderHistory();syncMetroUI()}
document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>showPage(b.dataset.page));document.querySelectorAll("[data-group]").forEach(b=>b.onclick=()=>{group=b.dataset.group;document.querySelectorAll("[data-group]").forEach(x=>x.classList.toggle("selected",x===b));showPage("library");renderPatterns()});
const surfaces=new WeakMap();
function liveCanvas(c,ratio){let surface=surfaces.get(c);if(!surface){surface=new CanvasSurface(c);surfaces.set(c,surface)}return surface.get(ratio)}
function canvasContext(c){
 const rect=c.getBoundingClientRect(),ratio=Math.min(2.5,devicePixelRatio||1);
 const w=rect.width||+c.dataset.logicalWidth||c.width||200,h=rect.height||+c.dataset.logicalHeight||c.height||100;
 c.dataset.logicalWidth=w;c.dataset.logicalHeight=h;
 const W=Math.max(1,Math.round(w*ratio)),H=Math.max(1,Math.round(h*ratio));
 if(c.width!==W||c.height!==H){c.width=W;c.height=H}
 const ctx=c.getContext("2d");ctx.setTransform(ratio,0,0,ratio,0,0);return {ctx,w,h};
}
function preview(c,source,start,end){const {ctx,w,h}=canvasContext(c);paintPreview(ctx,w,h,source,source.notes,start,end,settings)}
function renderPatterns(){
 const q=$("search").value.toLowerCase(),list=patterns.filter(p=>(group==="All"||p.group===group)&&(p.name+" "+p.desc).toLowerCase().includes(q)),cfg=readConfig();
 $("patternHeading").textContent=group==="All"?"All patterns":group;$("patternCount").textContent=list.length+" pattern"+(list.length===1?"":"s");
 $("patternGrid").innerHTML=list.length?list.map(p=>'<button class="pattern '+(selected===p.id?"chosen":"")+'" aria-pressed="'+(selected===p.id)+'" data-id="'+p.id+'"><div class="pattern-preview"><canvas height="104"></canvas><span class="pattern-category">'+p.group+'</span></div><div class="pattern-copy"><strong>'+p.name+'</strong><small>'+p.desc+'</small></div><span class="pattern-action" aria-hidden="true">›</span></button>').join(""):'<div class="empty-state">No matching patterns. Try a different search or filter.</div>';
 for(const b of $("patternGrid").querySelectorAll(".pattern")){
  const c=generate(b.dataset.id,cfg.bpm,cfg.keys,2,cfg.division);preview(b.querySelector("canvas"),c,900,2400);
  b.onclick=()=>selectPattern(b.dataset.id);b.ondblclick=()=>launchPattern(b.dataset.id);
 }
}
function selectPattern(id){
 selected=id;clearAudio();setChart(makeChart(),false);
 for(const b of $("patternGrid").querySelectorAll(".pattern")){const on=b.dataset.id===id;b.classList.toggle("chosen",on);b.setAttribute("aria-pressed",String(on))}
 updateInspector();
}
function updateInspector(){const p=patterns.find(x=>x.id===selected),c=makeChart();$("selectedName").textContent=p.name;$("selectedDesc").textContent=p.desc;$("detailsKeys").textContent=c.keys+"K";$("detailsBpm").textContent=readConfig().bpm+" BPM";$("detailsCount").textContent=c.notes.length;preview($("sample"),c,900,3300)}
function setChart(c,isImport=false){chart=c;segments=analyze(c);range=[Math.max(0,c.notes[0].t-300),c.duration];activeSegment=-1;$("sideTitle").textContent=c.title;$("sideInfo").textContent=c.artist+" · "+c.keys+"K";$("chartTitle").textContent=c.title;$("chartMeta").textContent=c.artist+" · "+c.version+(c.pattern?"":" · "+c.keys+"K")+" · "+c.notes.length+" notes";$("diffWrap").classList.toggle("hidden",!isImport||imported.length<2);$("lane").max=c.keys;$("lane").value=clamp(+$("lane").value,1,c.keys);resetCrop(c,isImport);renderSegments();if(page==="analyzer")requestAnimationFrame(drawAnalysis);syncMetroUI()}
let noteView=[0,1000],cropDrag=null,activeBookmark=null,chartId="",lastCropSession=null,cropListen=null;
const crops=load("mania-lab-crops",{}), timecode=t=>{const ms=Math.max(0,Math.round(t)),m=Math.floor(ms/60000),s=Math.floor(ms/1000)%60;return m+":"+String(s).padStart(2,"0")+"."+String(ms%1000).padStart(3,"0")};
const cropOptions=()=>({mode:$("isolate").value,lane:+$("lane").value-1,boundary:$("cropHoldEdge").value});
const currentCropNotes=()=>{const o=cropOptions();return cropNotes(chart,range,o.mode,o.lane,o.boundary)};
function cropRate(){return clamp(+$("anSpeed").value||100,25,200)/100}
function setCropRate(rate){
 const n=clamp(Math.round(rate*1000)/10,25,200);
 $("anSpeed").value=n;$("cropRate").value=n;save("mania-lab-crop-speed",n);
 if(cropListen){configurePracticeAudio(cropListen.audio,n/100);$("listenCrop").textContent="Stop listening · "+fmtBpm(n)+"%"}
 syncCropDetails();syncMetroUI();
}
function syncRange(){
 $("start").value=(range[0]/1000).toFixed(3);$("end").value=(range[1]/1000).toFixed(3);
 $("start").max=$("end").max=(chart.duration/1000).toFixed(3);
 syncCropDetails();syncMetroUI();
}
function syncCropDetails(){
 if(!chart)return;
 const notes=currentCropNotes(),stats=cropStats(chart,range,notes),rate=cropRate();
 $("cropRangeLabel").textContent=timecode(range[0])+" – "+timecode(range[1]);
 $("cropLength").textContent=stats.duration.toFixed(2)+"s";$("cropRateText").textContent=fmtBpm(rate*100)+"%";
 for(const b of document.querySelectorAll("[data-rate]"))b.classList.toggle("active",+b.dataset.rate===Math.round(rate*100));
 $("targetBpm").value=Math.round(stats.bpm*rate*10)/10;
 $("cropTempoInfo").textContent=fmtBpm(stats.bpm)+" original BPM · "+fmtBpm(stats.bpm*rate)+" effective BPM";
 $("cropSelectionStats").innerHTML='<span><b>'+stats.count+'</b> notes</span><span><b>'+stats.holds+'</b> holds</span><span><b>'+stats.nps.toFixed(1)+'</b> NPS</span><span><b>'+(stats.duration/rate).toFixed(2)+'s</b> at speed</span>'+(stats.crossing?'<span class="edge-warning">'+stats.crossing+' hold'+(stats.crossing===1?"":"s")+' cross selection</span>':'');
 $("laneWrap").classList.toggle("hidden",$("isolate").value!=="lane");
 $("playSelected").disabled=!notes.length;$("watchSelected").disabled=!notes.length;$("cropStartQuick").disabled=!notes.length;$("cropWatchQuick").disabled=!notes.length;
 $("listenCrop").disabled=!audioUrl;
 $("repCountWrap").classList.toggle("hidden",["infinite","once"].includes($("repMode").value));
 $("repAccWrap").classList.toggle("hidden",$("repMode").value!=="mastery");
}
function resetCrop(c,isImport){
 chartId=chartIdentity(c);noteView=[0,Math.min(c.duration,7000)];lastCropSession=null;activeBookmark=null;
 range=isImport?[0,c.duration]:range;
 $("cropSource").textContent=isImport?"IMPORTED BEATMAP":"GENERATED DRILL";
 $("cropRate").value=$("anSpeed").value;renderBookmarks();renderReps();syncRange();
}
function fitSelection(){
 noteView=[...range];if(noteView[1]-noteView[0]<750)noteView=zoomWindow(noteView,(range[0]+range[1])/2,750/Math.max(1,noteView[1]-noteView[0]),chart.duration);
 drawAnalysis();
}
function setCropRange(a,b,{snap=false,fit=false}={}){
 stopListen();
 if(snap&&+$("snap").value){a=snapTime(chart,a,+$("snap").value);b=snapTime(chart,b,+$("snap").value)}
 range=cleanRange(a,b,chart.duration,1);activeSegment=-1;activeBookmark=null;
 syncRange();if(fit)fitSelection();else drawAnalysis();
}
function renderSegments(){
 $("segments").innerHTML=segments.map((s,i)=>'<button class="segment '+(i===activeSegment?"active":"")+'" data-i="'+i+'"><b>'+timecode(s.start)+' – '+timecode(s.end)+' <span class="nps-pill">'+s.nps.toFixed(1)+' NPS</span></b><span>'+s.tags.map(name).join(" · ")+'</span></button>').join("");
 for(const b of $("segments").children)b.onclick=()=>{const i=+b.dataset.i,s=segments[i];setCropRange(s.start,s.end,{fit:true});activeSegment=i;renderSegments();renderBookmarks()};
}
function drawAnalysis(){
 if(!chart||page!=="analyzer")return;
 const {ctx,w,h}=canvasContext($("timeline")),dur=chart.duration,max=Math.max(1,...segments.map(s=>s.nps)),bw=w/dur;
 ctx.fillStyle="#10151d";ctx.fillRect(0,0,w,h);
 for(const s of segments){const bx=s.start*bw,ww=Math.max(1,(s.end-s.start)*bw),hh=9+(h-39)*s.nps/max;ctx.fillStyle=s.tags.includes("long-notes")?"#b28cce":s.tags.includes("jacks")||s.tags.includes("chordjacks")?"#d39c75":"#6c97ce";ctx.fillRect(bx,h-23-hh,Math.max(1,ww-1),hh)}
 ctx.fillStyle="#7db5ff30";ctx.fillRect(range[0]*bw,0,(range[1]-range[0])*bw,h-21);
 ctx.strokeStyle="#9abfff";ctx.lineWidth=1.5;ctx.strokeRect(range[0]*bw,1,Math.max(1,(range[1]-range[0])*bw),h-22);
 for(const t of range){const x=t*bw;ctx.fillStyle="#a7c8f8";ctx.fillRect(clamp(x-2,0,w-4),0,4,h-21)}
 ctx.fillStyle="#9aaecb";ctx.font="11px system-ui";
 for(let i=0;i<=5;i++){const x=i*w/5;ctx.fillText(fmt(dur*i/5),clamp(x,3,w-30),h-5)}
 $("timelineInfo").textContent=segments.length+" passages · "+fmt(dur);drawNotePlot();
}
function drawNotePlot(){
 const {ctx,w,h}=canvasContext($("noteCanvas")),start=noteView[0],end=noteView[1],span=Math.max(1,end-start),left=38,top=28,bottom=h-28,k=chart.keys,laneH=(bottom-top)/k,width=Math.max(1,w-left-9);
 const x=t=>left+(t-start)/span*width,y=l=>top+l*laneH;
 ctx.fillStyle="#10151e";ctx.fillRect(0,0,w,h);
 for(let l=0;l<k;l++){ctx.fillStyle=l%2?"#18202d":"#151c27";ctx.fillRect(left,y(l),width,laneH-1);ctx.fillStyle="#9cadc9";ctx.font="600 11px system-ui";ctx.textAlign="center";ctx.fillText(keyLabel(keysFor(k)[l][0]),left/2,y(l)+laneH*.6)}
 ctx.save();ctx.beginPath();ctx.rect(left,top,width,bottom-top);ctx.clip();
 ctx.fillStyle="#82b6fc20";ctx.fillRect(x(range[0]),top,Math.max(0,x(range[1])-x(range[0])),bottom-top);
 // Beat lines with bar accents, adapt grid density to viewport resolution.
 const grid=new BeatGrid(chart,{mode:"chart",division:1},1,0);let ev=grid.next(start),i=0;
 while(ev.t<=end&&i++<2500){
  if((span/width<13)||ev.beat===0){ctx.strokeStyle=ev.beat===0?"#50617b":"#29394b";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(x(ev.t),top);ctx.lineTo(x(ev.t),bottom);ctx.stroke()}
  ev=grid.after(ev);
 }
 const o=cropOptions();
 const valid=n=>o.mode==="left"?n.lane<Math.floor(k/2):o.mode==="right"?n.lane>=Math.ceil(k/2):o.mode==="lane"?n.lane===o.lane:o.mode==="holds"?n.end>n.t:o.mode==="taps"?n.end===n.t:true;
 for(const n of notesInRange(chart,start,end)){
  if(n.t>=end)break;
  const inside=n.t>=range[0]&&n.t<range[1]&&n.end<=range[1],active=valid(n),
  color=laneColor(n.lane,k,settings.colorTheme),cy=y(n.lane)+laneH*.19,nh=laneH*.62,tw=clamp(width/span*24,3,9);
  const draw=(a,b,alpha)=>{
   const cx=x(a);ctx.globalAlpha=alpha;
   if(b>a){ctx.fillStyle=color+"75";ctx.fillRect(cx,cy+nh*.22,Math.max(1,x(b)-cx),nh*.56);ctx.fillStyle=color;ctx.fillRect(x(b)-2,cy,4,nh)}
   ctx.fillStyle=color;ctx.fillRect(cx-tw/2,cy,tw,nh);ctx.globalAlpha=1;
  };
  if(active&&o.boundary==="trim"&&n.end>n.t&&n.end>range[0]&&n.t<range[1]&&!inside){
   draw(n.t,n.end,.25);draw(Math.max(n.t,range[0]),Math.min(n.end,range[1]),1);
  }else draw(n.t,n.end,inside&&active?1:.32);
 }
 ctx.restore();
 for(const t of range){if(t<start||t>end)continue;ctx.strokeStyle="#a9caff";ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(x(t),top);ctx.lineTo(x(t),bottom);ctx.stroke()}
 ctx.font="11px system-ui";ctx.textAlign="left";ctx.fillStyle="#93a6c4";for(let i=0;i<=5;i++){const xx=left+i*width/5;ctx.fillText(timecode(start+i*span/5),clamp(xx,1,w-68),17)}
 $("noteWindowLabel").textContent=timecode(start)+" – "+timecode(end);
 $("noteZoomLabel").textContent=(chart.duration/span).toFixed(1)+"×";
 $("notePan").value=chart.duration>span?Math.round(start/(chart.duration-span)*1000):0;
 $("notePan").disabled=chart.duration<=span+1;
}
function ptrTime(e,kind){
 const r=e.currentTarget.getBoundingClientRect();
 return kind==="timeline"?clamp((e.clientX-r.left)/r.width,0,1)*chart.duration:noteView[0]+clamp((e.clientX-r.left-38)/Math.max(1,r.width-47),0,1)*(noteView[1]-noteView[0]);
}
let pendingCrop=null,cropFrame=0;
function flushCrop(){if(cropFrame)cancelAnimationFrame(cropFrame);cropFrame=0;const p=pendingCrop;pendingCrop=null;if(p)setCropRange(p[0],p[1],{snap:true});}
function queueCrop(a,b){pendingCrop=[a,b];if(!cropFrame)cropFrame=requestAnimationFrame(flushCrop)}
function bindCropSelection(id,kind){
 const el=$(id);
 el.onpointerdown=e=>{if(!chart)return;const t=ptrTime(e,kind),px=e.clientX;cropDrag={kind,t,px,edge:kind==="timeline"&&Math.abs(t-range[0])<chart.duration*7/el.clientWidth?"start":kind==="timeline"&&Math.abs(t-range[1])<chart.duration*7/el.clientWidth?"end":null,original:[...range]};el.setPointerCapture(e.pointerId)};
 el.onpointermove=e=>{
  if(cropDrag?.kind===kind){
   const d=cropDrag,t=ptrTime(e,kind);
   if(d.edge==="start")queueCrop(Math.min(t,d.original[1]-1),d.original[1]);
   else if(d.edge==="end")queueCrop(d.original[0],Math.max(t,d.original[0]+1));
   else queueCrop(d.t,t);
  }else if(kind==="notes"){
   const r=el.getBoundingClientRect(),t=ptrTime(e,kind),l=Math.floor((e.clientY-r.top-28)/((r.height-56)/chart.keys));
   const tolerance=Math.max(12,(noteView[1]-noteView[0])/Math.max(1,r.width-47)*7);
   let best=null,dist=Infinity;for(const n of notesInRange(chart,t-tolerance,t+tolerance)){if(n.lane!==l)continue;const d=n.end>n.t&&t>=n.t&&t<=n.end?0:Math.min(Math.abs(n.t-t),Math.abs(n.end-t));if(d<dist&&d<=tolerance){dist=d;best=n}}
   $("noteHover").textContent=best?"Lane "+(best.lane+1)+" · "+timecode(best.t)+(best.end>best.t?" → "+timecode(best.end)+" · "+Math.round(best.end-best.t)+"ms hold":" · Tap"):"Cursor "+timecode(t)+" · Drag to select";
  }
 };
 el.onpointerup=e=>{if(cropDrag?.kind!==kind)return;const d=cropDrag;flushCrop();cropDrag=null;if(Math.abs(e.clientX-d.px)<5&&!d.edge){const t=ptrTime(e,kind),s=segments.find(s=>s.start<=t&&t<s.end);if(kind==="timeline"&&s)setCropRange(s.start,s.end,{fit:true});else if(kind==="timeline")setCropRange(t,Math.min(chart.duration,t+2000),{fit:true});else $("noteHover").textContent="Cursor "+timecode(t)}else if(kind==="timeline")fitSelection();renderSegments();renderBookmarks()};
 el.onpointercancel=()=>{flushCrop();cropDrag=null};
}
bindCropSelection("timeline","timeline");bindCropSelection("noteCanvas","notes");
$("noteCanvas").addEventListener("wheel",e=>{e.preventDefault();const center=ptrTime(e,"notes");noteView=zoomWindow(noteView,center,e.deltaY<0?.7:1.4,chart.duration);drawNotePlot()},{passive:false});
$("zoomIn").onclick=()=>{noteView=zoomWindow(noteView,(noteView[0]+noteView[1])/2,.5,chart.duration);drawNotePlot()};
$("zoomOut").onclick=()=>{noteView=zoomWindow(noteView,(noteView[0]+noteView[1])/2,2,chart.duration);drawNotePlot()};
$("zoomFit").onclick=fitSelection;$("applyRange").onclick=applyRangeFields;
function pan(dir){noteView=panWindow(noteView,dir*(noteView[1]-noteView[0])*.7,chart.duration);drawNotePlot()}
$("panLeft").onclick=()=>pan(-1);$("panRight").onclick=()=>pan(1);
$("noteCanvas").addEventListener("keydown",e=>{if(e.key==="ArrowLeft"||e.key==="ArrowRight"){e.preventDefault();pan(e.key==="ArrowLeft"?-1:1)}});
$("notePan").oninput=()=>{const size=noteView[1]-noteView[0],a=+$("notePan").value/1000*Math.max(0,chart.duration-size);noteView=[a,a+size];drawNotePlot()};
function applyRangeFields(){
 const start=Number($("start").value),end=Number($("end").value);
 if(!Number.isFinite(start)||!Number.isFinite(end))return;
 setCropRange(start*1000,end*1000,{fit:true});renderSegments();renderBookmarks();
}
$("start").onchange=applyRangeFields;$("end").onchange=applyRangeFields;
for(const id of ["start","end"])$(id).addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();applyRangeFields();e.target.blur()}});
for(const id of ["isolate","lane","cropHoldEdge"])$(id).onchange=()=>{syncCropDetails();drawAnalysis()};
$("fullRange").onclick=()=>setCropRange(0,chart.duration,{fit:true});
$("extendHolds").onclick=()=>{const r=expandHoldBoundaries(chart,range);setCropRange(...r,{fit:true});toast("Selection includes complete crossing holds")};
$("cropRate").oninput=()=>setCropRate(+$("cropRate").value/100);
$("anSpeed").onchange=()=>setCropRate(cropRate());
function applyTargetBpm(){const bpm=Number($("targetBpm").value);if(bpm>0)setCropRate(rateForBpm(chart,range[0],bpm))}
$("targetBpm").onchange=applyTargetBpm;$("applyCropBpm").onclick=applyTargetBpm;
$("targetBpm").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();applyTargetBpm();e.target.blur()}});
$("anSpeed").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();setCropRate(cropRate());e.target.blur()}});
$("useMetroTempo").onclick=()=>{
 const bpm=metroSettings.bpm;setCropRate(rateForBpm(chart,range[0],bpm));saveMetro({mode:"chart",enabled:true});
 toast("Target tempo: "+fmtBpm(chartTempo(chart,range[0])*cropRate())+" BPM at selection start");
};
document.querySelectorAll("[data-rate]").forEach(b=>b.onclick=()=>setCropRate(+b.dataset.rate/100));
const savedRep=load("mania-lab-repeat",{});
 for(const [id,value] of [["repMode",savedRep.mode],["repCount",savedRep.target],["repAcc",savedRep.accuracy],["repRest",savedRep.rest]])if(value!==undefined)$(id).value=value;
 for(const id of ["repMode","repCount","repAcc","repRest"])$(id).onchange=()=>{save("mania-lab-repeat",repConfig());syncCropDetails();if(!lastCropSession)renderReps()};
$("cropImport").onclick=()=>$("file").click();
$("cropDrop").ondragover=e=>{e.preventDefault();$("cropDrop").classList.add("drag-over")};
$("cropDrop").ondragleave=()=>$("cropDrop").classList.remove("drag-over");
$("cropDrop").ondrop=e=>{e.preventDefault();$("cropDrop").classList.remove("drag-over");if(e.dataTransfer.files[0])importFile(e.dataTransfer.files[0])};
function renderBookmarks(){
 const arr=crops[chartId]||[];
 $("cropList").innerHTML=arr.length?arr.map((b,i)=>'<div class="saved-crop '+(activeBookmark===i?"active":"")+'"><button data-crop="'+i+'"><b>'+esc(b.name)+'</b><small>'+timecode(b.start)+' – '+timecode(b.end)+' · '+fmtBpm(b.rate*100)+'%</small></button><button data-remove="'+i+'" class="small-button" aria-label="Remove saved section">×</button></div>').join(""):'<p class="muted">No saved sections. Select a range and save it for later.</p>';
 $("cropList").querySelectorAll("[data-crop]").forEach(b=>b.onclick=()=>{const i=+b.dataset.crop,c=arr[i];$("isolate").value=c.mode;$("lane").value=c.lane+1;$("cropHoldEdge").value=c.boundary||"whole";setCropRange(c.start,c.end,{fit:true});setCropRate(c.rate);if(c.repeat){$("repMode").value=c.repeat.mode;$("repCount").value=c.repeat.target;$("repAcc").value=c.repeat.accuracy;$("repRest").value=c.repeat.rest}syncCropDetails();activeBookmark=i;renderBookmarks()});
 $("cropList").querySelectorAll("[data-remove]").forEach(b=>b.onclick=()=>{arr.splice(+b.dataset.remove,1);activeBookmark=null;save("mania-lab-crops",crops);renderBookmarks()});
}
$("saveCrop").onclick=()=>{
 const arr=crops[chartId]??=[],o=cropOptions();
 if(!currentCropNotes().length){toast("Select a range containing notes first.");return}
 const label=$("cropName").value.trim()||"Section "+(arr.length+1);
 arr.push({name:label.slice(0,80),start:range[0],end:range[1],rate:cropRate(),repeat:repConfig(),...o});$("cropName").value="";
 if(arr.length>100)arr.shift();activeBookmark=arr.length-1;save("mania-lab-crops",crops);renderBookmarks();toast("Section saved");
};
function repConfig(){
 return {mode:$("repMode").value,target:clamp(+$("repCount").value||5,1,99),accuracy:clamp(+$("repAcc").value||95,50,100),rest:clamp(+$("repRest").value||0,0,30)};
}
function renderReps(){
 const t=lastCropSession;
 $("repTotal").textContent=t?t.completed+" completed":"0 completed";
 const target=t?.mode==="infinite"?Math.min(10,Math.max(5,t.completed+1)):Math.min(20,t?.target||repConfig().target);
 const progress=t?.progress||0;
 $("repProgress").innerHTML=Array.from({length:target},(_,i)=>'<i class="'+(i<Math.round(progress*target/Math.max(target,t?.target||target))?"done":"")+'"></i>').join("");
 $("repResults").innerHTML=t?.results.length?t.results.slice(-8).reverse().map(r=>'<div class="rep-result"><span>Rep '+r.index+' <small>'+fmtBpm(r.rate*100)+'%</small></span><b class="'+(r.pass?"good":"")+'">'+r.acc.toFixed(2)+'%</b></div>').join(""):'<p class="muted">Your repetitions will appear here after practice.</p>';
}
function songPlayer(){
 const audio=$("songPlayer");
 if(audio.getAttribute("src")!==audioUrl)audio.src=audioUrl;
 audio.volume=clamp(Number(settings.musicVolume)||0,0,1);
 return audio;
}
function stopListen(){
 if(cropListen){cropListen.audio.pause();clearInterval(cropListen.timer);cropListen=null}
 $("listenCrop").textContent="Listen";
}
$("listenCrop").onclick=()=>{
 if(cropListen){stopListen();return}
 if(!audioUrl)return;
 const audio=songPlayer(),rate=cropRate(),end=range[1]/1000;
 const preview={audio,timer:setInterval(()=>{if(audio.currentTime>=end||audio.ended)stopListen()},25)};
 cropListen=preview;
 $("listenCrop").textContent="Stop listening · "+fmtBpm(rate*100)+"%";
 const fail=()=>{if(cropListen===preview){stopListen();toast("Unable to play song audio.")}};
 try{Promise.resolve(playPracticeAudio(audio,rate,range[0])).catch(fail)}catch{fail()}
};
function launchCrop(watch=false){
 stopListen();const a=Number($("start").value)*1000,b=Number($("end").value)*1000;if(Math.abs(a-range[0])>1||Math.abs(b-range[1])>1)applyRangeFields();
 const config=repConfig(),o=cropOptions();
 startGame({mode:o.mode,boundary:o.boundary,repeat:watch?{mode:"once",target:1,rest:0}:config,loop:!watch&&config.mode!=="once",rate:cropRate(),adaptive:!watch&&$("adaptive").checked,metro:metroSettings.enabled,audio:$("useAudio").checked&&!!audioUrl,watch,crop:true});
}
$("playSelected").onclick=$("cropStartQuick").onclick=()=>launchCrop(false);$("watchSelected").onclick=$("cropWatchQuick").onclick=()=>launchCrop(true);

$("search").oninput=renderPatterns;
$("bpm").addEventListener("input",syncMetroUI);$("anSpeed").addEventListener("input",syncMetroUI);for(const id of ["keys","bpm","bars","division"])$(id).onchange=()=>{renderPatterns();updateInspector();if(!archive&&!imported.length)setChart(makeChart());save("mania-lab-tempo",{bpm:readConfig().bpm,rate:+$("speed").value});syncMetroUI()};$("speed").oninput=()=>{$("speedLabel").textContent=$("speed").value+"%";save("mania-lab-tempo",{bpm:readConfig().bpm,rate:+$("speed").value});syncMetroUI()};$("inspect").onclick=()=>{clearAudio();setChart(makeChart());showPage("analyzer")};$("quickPlay").onclick=()=>launchPattern(selected);function launchPattern(id,watch=false){clearAudio();setChart(makeChart(id));startGame({mode:"all",loop:!watch,rate:+$("speed").value/100,adaptive:!watch&&$("adaptive").checked,metro:$("metro").checked,audio:false,watch})}
$("watchPattern").onclick=()=>launchPattern(selected,true);
function releaseSong(){const audio=$("songPlayer");audio.pause();audio.removeAttribute("src");audio.load()}
function clearAudio(){audioLoadVersion++;stopListen();releaseSong();if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=null;archive=null;imported=[];$("useAudio").checked=false;$("useAudio").disabled=true}
$("import").onclick=()=>$("file").click();$("file").onchange=()=>{const f=$("file").files[0];if(f)importFile(f)};async function importFile(f){if(!f)return;try{toast("Reading "+f.name+"…");clearAudio();if(f.name.toLowerCase().endsWith(".osu")){imported=[{chart:parseOsu(await f.text()),path:f.name}]}else{archive=await unzip(await f.arrayBuffer());for(const [path,read] of archive){if(path.toLowerCase().endsWith(".osu"))try{imported.push({chart:parseOsu(new TextDecoder().decode(await read())),path})}catch{}}}if(!imported.length)throw Error("No mania difficulties found.");$("difficulty").innerHTML=imported.map((i,n)=>'<option value="'+n+'">'+esc(i.chart.version||i.chart.title)+' · '+i.chart.keys+'K</option>').join("");await chooseDifficulty(0);showPage("analyzer");toast("Imported "+imported.length+(imported.length===1?" difficulty":" difficulties"))}catch(e){toast(e.message);console.error(e)}finally{$("file").value=""}}
let audioLoadVersion=0;
async function chooseDifficulty(i){const revision=++audioLoadVersion;stopListen();releaseSong();$("useAudio").disabled=true;$("listenCrop").disabled=true;if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=null;const selected=imported[i];if(!selected)return;setChart(selected.chart,true);if(archive&&selected.chart.audio){const target=selected.chart.audio.toLowerCase();const pair=[...archive].find(([k])=>k.toLowerCase()===target||k.toLowerCase().endsWith("/"+target));if(pair)try{const bytes=await pair[1]();if(revision!==audioLoadVersion)return;audioUrl=URL.createObjectURL(new Blob([bytes],{type:target.endsWith(".ogg")?"audio/ogg":target.endsWith(".wav")?"audio/wav":"audio/mpeg"}))}catch{}}if(revision!==audioLoadVersion)return;$("useAudio").disabled=!audioUrl;if(!audioUrl)$("useAudio").checked=false;else $("useAudio").checked=true;syncCropDetails()}
$("difficulty").onchange=()=>chooseDifficulty(+$("difficulty").value);
function writeSettings(){
 save("mania-lab-settings",settings);
 updateStageLayout();updateSettingsPreviewInfo();
 if(game){cacheBindings();game.hudNodes=null;game.hudDirty=true;}else if(page==="library"){renderPatterns();updateInspector()}else drawAnalysis();syncMetroUI();
}
let settingsTab="play",bindMode=4,bindCleanup=null;
function cleanBinding(){if(bindCleanup){bindCleanup();bindCleanup=null}}
function openSettings(tab="play"){
 settingsTab=tab;bindMode=game?.chart.keys||chart.keys;
 renderSettings();if(!$("settingsDialog").open)$("settingsDialog").showModal();startSettingsPreview();
}
const section=(title,body)=>'<section class="setting-section"><h3>'+title+'</h3>'+body+'</section>';
const control=(key,label,min,max,step=.1)=>'<label class="setting"><span>'+label+'</span><input data-setting="'+key+'" type="number" value="'+settings[key]+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>';
const slider=(key,label,min,max,step=1,help="")=>'<label class="setting slider-setting"><span>'+label+(help?'<small>'+help+'</small>':'')+'</span><div class="slider-control"><input data-setting="'+key+'" type="range" value="'+settings[key]+'" min="'+min+'" max="'+max+'" step="'+step+'"><output data-readout="'+key+'">'+settings[key]+'</output></div></label>';
const check=(key,label,help="")=>'<label class="setting"><span>'+label+(help?'<small>'+help+'</small>':'')+'</span><input data-setting="'+key+'" type="checkbox" '+(settings[key]?"checked":"")+'></label>';
const selectSetting=(key,label,options)=>'<label class="setting"><span>'+label+'</span><select data-setting="'+key+'">'+options.map(([value,label])=>'<option value="'+value+'" '+(settings[key]===value?"selected":"")+'>'+label+'</option>').join("")+'</select></label>';
function renderSettings(){
 cleanBinding();
 $("settingsTabs").innerHTML=[["play","Gameplay"],["keys","Keybinds"],["mods","Mods & timing"]].map(([id,label])=>'<button type="button" data-stab="'+id+'" class="'+(settingsTab===id?"active":"")+'">'+label+'</button>').join("");
 document.querySelectorAll("[data-stab]").forEach(b=>b.onclick=()=>{settingsTab=b.dataset.stab;renderSettings()});
 $("settingsPreviewPane").classList.toggle("hidden",settingsTab!=="play");
 if(settingsTab==="play"){
  $("settingsFields").innerHTML=
  section("Playfield",slider("scrollSpeed","Scroll speed",5,40,.5)+check("autoLaneWidth","Automatic lane size","Scale the stage to your screen and key mode")+slider("laneWidthAdjustment","Lane width adjustment",-20,30,1)+slider("laneWidth","Manual lane width (px)",24,160,2)+slider("laneSpacing","Lane spacing (px)",0,12,1)+slider("noteScale","Shape scale",.35,1.25,.05,"Circles, arrows and diamonds")+slider("barHeightScale","Bar thickness",.4,1.6,.05,"Default = 40% of lane width")+slider("noteBorder","Note border (px)",0,5,.5)+slider("hitPositionOffset","Judgement position (px)",45,260,5)+check("upscroll","Upscroll")+selectSetting("style","Note skin",[["bars","Bars"],["circles","Circles"],["arrows","Arrows"],["diamonds","Diamonds"]])+selectSetting("colorTheme","Lane colors",[["classic","Ice blue"],["cool","Spectrum"],["mono","Monochrome"],["rose","Rose"]]))+
  section("Stage",selectSetting("stageAlignment","Stage alignment",[["left","Left"],["center","Center"],["right","Right"]])+slider("stageOpacity","Stage opacity",.2,1,.05)+slider("receptorOpacity","Target opacity",.1,1,.05)+slider("stageHudPosition","Judgement HUD position",.25,.78,.01)+check("showStageSides","Lane separators"))+
  section("Feedback",check("receptorLighting","Receptor lighting","Illuminate columns on press")+check("showJudgement","Hit judgement")+check("show300g","Show 320 judgement")+check("showKeyLabels","Key labels")+check("showErrorBar","Timing error bar")+check("stageCombo","Combo on playfield")+check("showFpsCounter","FPS counter")+check("minimalHud","Minimal HUD")+check("reducedMotion","Reduced motion","Disable glow and pop effects"))+
  section("Audio",control("musicVolume","Music volume",0,1,.05)+control("sfxVolume","Cue volume",0,1,.05)+check("keySounds","Keypress sounds"));
 }else if(settingsTab==="keys"){
  $("settingsFields").innerHTML='<div class="key-editor"><label>Key mode <select id="bindMode">'+Array.from({length:18},(_,i)=>'<option value="'+(i+1)+'" '+(bindMode===i+1?"selected":"")+'>'+(i+1)+'K</option>').join("")+'</select></label><p class="muted">Click a slot, then press a keyboard key or gamepad button. Use Backspace to clear a secondary binding.</p><div class="binding-table"><div class="binding-head"><span>Lane</span><span>Primary</span><span>Secondary</span></div>'+keysFor(bindMode).map((k,i)=>'<div class="binding-row"><span><i style="background:'+laneColor(i,bindMode,settings.colorTheme)+'"></i>Lane '+(i+1)+'</span><button type="button" data-lane="'+i+'" data-slot="0">'+esc(keyLabel(k[0]))+'</button><button type="button" data-lane="'+i+'" data-slot="1">'+esc(keyLabel(k[1]))+'</button></div>').join("")+'</div><button class="button" type="button" id="resetKeys">Reset '+bindMode+'K keybinds</button><div class="shortcut-list"><kbd>Esc</kbd> Pause / exit <kbd>F2</kbd> Retry <kbd>F3</kbd> Slower scroll <kbd>F4</kbd> Faster scroll</div></div>';
  $("bindMode").onchange=e=>{bindMode=+e.target.value;renderSettings()};
  $("resetKeys").onclick=()=>{settings.keybinds.keyModes[bindMode-1]=structuredClone(keyModes[bindMode-1]);writeSettings();renderSettings()};
  document.querySelectorAll("[data-lane][data-slot]").forEach(b=>b.onclick=()=>captureBinding(b,+b.dataset.lane,+b.dataset.slot));
 }else{
  $("settingsFields").innerHTML=section("Practice modifiers",check("restartOnMiss","Instant miss","Restart the exercise on the first MISS judgement")+'<label class="setting"><span>Constant scroll speed<small>Ignore scroll-velocity changes</small></span><input type="checkbox" id="constant" '+(settings.mods.constantSpeed?"checked":"")+'></label><label class="setting"><span>Mirror lanes</span><input type="checkbox" id="mirror" '+(settings.mods.mirror?"checked":"")+'></label><label class="setting"><span>OD override<small>-1 uses beatmap OD; 0–10 manually sets it</small></span><input id="odOverride" type="number" min="-1" max="10" step=".5" value="'+settings.mods.odOverride+'"></label>'+control("countIn","Count-in (seconds)",1,5,1)+control("audioOffset","Input timing offset (ms)",-200,200,1)+control("noteOffset","Visual note offset (px)",-70,70,1)+check("performanceMode","Performance mode","Force lightweight rendering; automatic optimization is always on"))+'<p class="muted">Changes to OD, count-in, mirror and constant speed apply to the next practice attempt.</p>';
  $("constant").onchange=e=>{settings.mods.constantSpeed=e.target.checked;writeSettings()};
  $("mirror").onchange=e=>{settings.mods.mirror=e.target.checked;writeSettings()};
  $("odOverride").onchange=e=>{settings.mods.odOverride=clamp(+e.target.value,-1,10);writeSettings()};
 }
 $("settingsFields").insertAdjacentHTML("beforeend",'<div class="reset-row"><button class="button" type="button" id="resetSettings">Reset all settings</button></div>');
 document.querySelectorAll("[data-setting]").forEach(el=>{
  const apply=()=>{
   settings[el.dataset.setting]=el.type==="checkbox"?el.checked:["number","range"].includes(el.type)?clamp(Number(el.value)||0,+el.min,+el.max):el.value;
   const out=document.querySelector('[data-readout="'+el.dataset.setting+'"]');if(out)out.value=el.value;
   updateStageLayout();updateSettingsPreviewInfo();syncWidthControls();
  };
  if(el.type==="range")el.oninput=apply;
  el.onchange=()=>{apply();writeSettings()};
 });
 syncWidthControls();updateSettingsPreviewInfo();
 $("resetSettings").onclick=()=>{cleanBinding();settings=structuredClone(defaults);writeSettings();renderSettings()};
}
function captureBinding(button,lane,slot){
 cleanBinding();button.classList.add("listening");button.textContent="Press a key…";
 let stopped=false,padFrame=0;
 const stop=()=>{stopped=true;document.removeEventListener("keydown",onKey,true);cancelAnimationFrame(padFrame);button.classList.remove("listening");if(button.isConnected)button.textContent=keyLabel(keysFor(bindMode)[lane][slot])};
 bindCleanup=stop;
 const assign=code=>{
  if(stopped)return;
  if(code==="Escape"){cleanBinding();return}
  if(["F2","F3","F4"].includes(code)){toast("Reserved gameplay shortcut.");cleanBinding();return}
  if(code==="Backspace"&&slot===1)code=null;
  const keys=keysFor(bindMode);
  if(code&&keys.some((pair,i)=>pair.some((v,j)=>v===code&&(i!==lane||j!==slot)))){toast("Already assigned to a different slot.");cleanBinding();return}
  if(code===null&&slot===0){cleanBinding();return}
  keys[lane][slot]=code;cleanBinding();writeSettings();renderSettings();
 };
 const onKey=e=>{e.preventDefault();e.stopImmediatePropagation();if(!e.repeat)assign(e.code)};
 document.addEventListener("keydown",onKey,true);
 const initial=new Set();for(const pad of Array.from(navigator.getGamepads?.()||[]))if(pad)pad.buttons.forEach((b,i)=>{if(b.pressed)initial.add(pad.index+":"+i)});
 const poll=()=>{if(stopped)return;for(const pad of Array.from(navigator.getGamepads?.()||[]))if(pad)for(let i=0;i<pad.buttons.length;i++){const key=pad.index+":"+i;if(!pad.buttons[i].pressed)initial.delete(key);else if(!initial.has(key)){assign("Gamepad"+i);return}}padFrame=requestAnimationFrame(poll)};padFrame=requestAnimationFrame(poll);
}
$("settings").onclick=()=>openSettings("play");$("keybinds").onclick=()=>openSettings("keys");$("mods").onclick=()=>openSettings("mods");
$("settingsDialog").addEventListener("close",()=>{cleanBinding();cancelAnimationFrame(settingsPreviewFrame);settingsPreviewFrame=0;settingsPreview=null;});
function syncWidthControls(){
 for(const [key,disabled] of [["laneWidth",settings.autoLaneWidth],["laneWidthAdjustment",!settings.autoLaneWidth],["noteScale",settings.style==="bars"],["barHeightScale",settings.style!=="bars"]]){
  const el=document.querySelector('[data-setting="'+key+'"]');if(el){el.disabled=disabled;el.closest(".setting").classList.toggle("disabled-setting",disabled)}
 }
}
let settingsPreview=null,settingsPreviewFrame=0,lastPreviewDraw=0;
function updateSettingsPreviewInfo(){
 if(!$("settingsDialog").open&&settingsTab!=="play")return;
 const k=game?.chart.keys||chart?.keys||4,reserve=settings.minimalHud?innerWidth*.05:innerWidth>1150?460:innerWidth>930?430:innerWidth>700?300:90,
 maxStage=Math.max(100,innerWidth-reserve),actual=game?$("gameCanvas").getBoundingClientRect():null,
 w=actual?.width||Math.min(maxStage,desiredStageWidth(k,innerWidth,settings)),g=layoutStage(w,actual?.height||Math.max(320,innerHeight-108),k,settings);
 $("previewGeometry").textContent=k+"K · "+Math.round(g.laneWidth)+" px lanes · "+Math.round(g.noteHeight)+" px "+(settings.style==="bars"?"bars":"notes");
}
function startSettingsPreview(){if(!settingsPreviewFrame)settingsPreviewFrame=requestAnimationFrame(drawSettingsPreview)}
function drawSettingsPreview(frame){
 if(!$("settingsDialog").open){settingsPreviewFrame=0;return}
 settingsPreviewFrame=requestAnimationFrame(drawSettingsPreview);
 if(settingsTab!=="play"||frame-lastPreviewDraw<1000/30-1)return;
 lastPreviewDraw=frame;
 const k=game?.chart.keys||chart?.keys||4;
 if(!settingsPreview||settingsPreview.keys!==k||frame-settingsPreview.started>7300){
  const c=generate("mixed",132,k,4,4),notes=c.notes.slice(0,Math.min(c.notes.length,90)),player=new PracticePlayer(notes,k),renderer=new StageRenderer(k),scroll=createScrollMap(c,true);
  const events=notes.flatMap((n,i)=>[{t:n.t,lane:n.lane,down:true,id:"preview"+i},{t:n.end>n.t?n.end:n.t+18,lane:n.lane,down:false,id:"preview"+i}]).sort((a,b)=>a.t-b.t||Number(a.down)-Number(b.down));
  settingsPreview={keys:k,started:frame-850,player,renderer,scroll,range:[0,8000],rate:1,events,index:0,fps:60};
 }
 const p=settingsPreview,t=frame-p.started;
 while(p.index<p.events.length&&p.events[p.index].t<=t){const e=p.events[p.index++];if(e.down)p.player.press(e.lane,e.t,e.id);else p.player.release(e.lane,e.t,e.id)}
 p.player.advance(t);
 const {ctx,w,h}=liveCanvas($("settingsStage"),Math.min(1.5,devicePixelRatio||1)),scale=Math.min(.7,w/Math.max(1,desiredStageWidth(k,innerWidth,settings)));
 p.renderDpr=Math.min(1.5,devicePixelRatio||1);
 const previewStyle={...settings,hitPositionOffset:settings.hitPositionOffset*.5,laneSpacing:settings.laneSpacing*scale,noteBorder:settings.noteBorder*scale,showErrorBar:false,stageCombo:false,showJudgement:false,showFpsCounter:false};
 p.renderer.draw(ctx,w,h,p,previewStyle,t,frame,i=>keyLabel(keysFor(k)[i][0]));
}


function unlockAudio(){
 try{ctxAudio ||= new AudioContext();if(ctxAudio.state==="suspended")ctxAudio.resume().catch(()=>{});return ctxAudio}catch{return null}
}
function beep(freq=780,volume=settings.sfxVolume*.075,duration=.045){try{if(volume<=0||!unlockAudio())return;const osc=ctxAudio.createOscillator(),gain=ctxAudio.createGain(),now=ctxAudio.currentTime;osc.type="sine";osc.frequency.setValueAtTime(freq,now);gain.gain.setValueAtTime(Math.max(.001,volume),now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);osc.connect(gain);gain.connect(ctxAudio.destination);osc.start(now);osc.stop(now+duration+.005)}catch{}}
let metroSettings=normalizeMetronome(load("mania-lab-metronome",{})),metroTestTrack=null,metroTestFrame=0,metroTaps=[];
const fmtBpm=value=>Number.isInteger(Math.round(value*10)/10)?String(Math.round(value)):String(Math.round(value*10)/10);
function tempoContext(){
 if(game)return {chart:game.chart,rate:game.rate,t:game.clock?now():game.range[0],anchor:game.source[0]?.t??game.range[0]};
 if(page==="library"){
  const config=readConfig(),rate=(+$("speed").value||100)/100;
  return {chart:{timing:[{t:1000,beatLength:60000/config.bpm,meter:4,uninherited:true}]},rate,t:1000,anchor:1000};
 }
 return {chart,rate:cropRate(),t:range[0]||0,anchor:chart?.notes[0]?.t??range[0]};
}
function currentMetroTempo(){
 const c=tempoContext(),grid=new BeatGrid(c.chart,metroSettings,c.rate,c.anchor);
 return {bpm:grid.bpmAt(c.t),meter:grid.phase(c.t).meter,chartBpm:new BeatGrid(c.chart,{...metroSettings,mode:"chart"},c.rate,c.anchor).bpmAt(c.t)};
}
function syncMetroUI(){
 const {bpm,chartBpm}=currentMetroTempo(),label=fmtBpm(bpm);
 $("metro").checked=metroSettings.enabled;
 $("metroLibrary").setAttribute("aria-checked",String(metroSettings.enabled));
 $("metroSummary").textContent=metroSettings.enabled?label+" BPM · "+(metroSettings.mode==="chart"?"Follow drill":"Fixed tempo"):(metroSettings.mode==="chart"?"Follow drill":"Fixed "+label+" BPM")+" · Off";
 $("drillTempo").textContent=fmtBpm(chartBpm)+" BPM actual";
 if($("metroDialog").open)updateMetroReadout();
 if(game){game.config.metro=metroSettings.enabled;syncGameMetroLabel(bpm)}
}
function saveMetro(change){
 metroSettings=normalizeMetronome({...metroSettings,...change});save("mania-lab-metronome",metroSettings);
 syncMetroUI();
 if($("metroDialog").open)syncMetroDialog();
 if(metroTestTrack)startMetroTest();
 if(game&&!game.finished&&!game.clock.paused){stopGameMetro();startGameMetro()}
}
function syncGameMetroLabel(bpm){
 const label=metroSettings.enabled?(metroSettings.mode==="fixed"?"Metro fixed ":"Metro ")+fmtBpm(bpm):"Metro off";
 if($("gameMetroLabel").textContent!==label)$("gameMetroLabel").textContent=label;
 $("gameMetro").classList.toggle("active",metroSettings.enabled);
}
function stopGameMetro(){
 if(!game)return;
 game.metroTrack?.stop();game.metroTrack=null;
 $("gameMetroPulse").classList.remove("flash","accent");
}
function startGameMetro(){
 if(!game)return;
 stopGameMetro();
 const g=game,anchor=g.source[0]?.t??g.range[0];
 g.metroGrid=new BeatGrid(g.chart,metroSettings,g.rate,anchor);
 syncGameMetroLabel(g.metroGrid.bpmAt(now()));
 if(!metroSettings.enabled||g.finished||g.clock.paused)return;
 const ctx=unlockAudio();
 if(!ctx)return;
 g.metroTrack=new ClickTrack(ctx,g.metroGrid,()=>g.clock.time(performance.now()),{limit:g.range[1],volume:metroSettings.volume});
 g.metroTrack.start();
}
function updateGameMetro(t){
 if(!game||!metroSettings.enabled||game.finished||game.clock.paused)return;
 const grid=game.metroGrid;
 if(!grid)return;
 const p=grid.phase(t);
 syncGameMetroLabel(p.bpm);
 const lit=metroSettings.enabled&&!game.finished&&!game.clock.paused&&t<=game.range[1]&&p.elapsed<85;
 $("gameMetroPulse").classList.toggle("flash",lit);
 $("gameMetroPulse").classList.toggle("accent",lit&&p.accent);
}
function buildMetroDots(meter){
 const count=Math.min(12,meter);
 if($("metroBeatDots").children.length!==count)$("metroBeatDots").innerHTML=Array.from({length:count},(_,i)=>'<i class="beat-dot '+(i===0?"downbeat":"")+'"></i>').join("");
}
function updateMetroReadout(){
 const {bpm,meter,chartBpm}=currentMetroTempo();
 $("metroEffective").textContent=fmtBpm(bpm);
 $("metroDisplayMode").textContent=metroSettings.mode==="chart"?"FOLLOW CHART":"FIXED TEMPO";
 $("metroEffectiveHint").textContent=metroSettings.mode==="chart"?"Actual tempo at current playback rate":"Independent of drill speed ("+fmtBpm(chartBpm)+" BPM)";
 buildMetroDots(meter);
}
function syncMetroDialog(){
 $("metroEnabled").checked=metroSettings.enabled;$("metroSource").value=metroSettings.mode;$("metroBpm").value=metroSettings.bpm;
 $("metroDivision").value=metroSettings.division;$("metroBeats").value=metroSettings.beats;$("metroAccent").checked=metroSettings.accent;
 $("metroVolume").value=Math.round(metroSettings.volume*100);$("metroVolumeValue").value=Math.round(metroSettings.volume*100)+"%";
 $("metroBeats").disabled=metroSettings.mode==="chart";
 $("metroSetDrill").disabled=!!game||page==="progress";$("metroSetDrill").textContent=page==="analyzer"?"Use custom BPM for selection":"Use custom BPM for drill";
 updateMetroReadout();
}
function openMetro(){
 if(game&&!game.finished&&!game.clock.paused)pauseGame();
 if(game?.finished){clearTimeout(game.loopTimer);game.nextAttemptAt=null;}
 metroTaps=[];$("metroTapHint").textContent="Tap repeatedly to measure a tempo.";
 syncMetroDialog();
 if(!$("metroDialog").open)$("metroDialog").showModal();
}
function stopMetroTest(){
 metroTestTrack?.stop();metroTestTrack=null;cancelAnimationFrame(metroTestFrame);metroTestFrame=0;
 $("metroTest").textContent="Test sound";$("metroTest").classList.remove("active");
 $("metroTestState").textContent="Preview stopped";
 for(const d of $("metroBeatDots").children)d.classList.remove("lit","accent");
}
function startMetroTest(){
 stopMetroTest();
 const ctx=unlockAudio();if(!ctx){$("metroTestState").textContent="Audio unavailable";return}
 const {bpm,meter}=currentMetroTempo(),start=performance.now(),
 grid=new BeatGrid(null,{...metroSettings,mode:"fixed",bpm,beats:meter},1,0);
 // Keep the actual chart tempo's fractional BPM rather than rounding to the
 // fixed BPM input, and keep time signatures larger than seven when previewing.
 grid.points[0].length=60000/bpm;grid.points[0].meter=meter;
 metroTestTrack=new ClickTrack(ctx,grid,()=>performance.now()-start);
 metroTestTrack.start();$("metroTest").textContent="Stop test";$("metroTest").classList.add("active");$("metroTestState").textContent="Playing preview";
 const frame=()=>{
  if(!metroTestTrack||!$("metroDialog").open){stopMetroTest();return}
  const p=grid.phase(performance.now()-start);buildMetroDots(meter);
  for(let i=0;i<$("metroBeatDots").children.length;i++){
   const dot=$("metroBeatDots").children[i],lit=i===p.beat&&p.elapsed<110;
   dot.classList.toggle("lit",lit);dot.classList.toggle("accent",lit&&p.accent);
  }
  metroTestFrame=requestAnimationFrame(frame);
 };metroTestFrame=requestAnimationFrame(frame);
}
$("metroLibrary").onclick=()=>saveMetro({enabled:!metroSettings.enabled});
$("metro").onchange=e=>saveMetro({enabled:e.target.checked});
$("metroSettings").onclick=openMetro;$("metroAnalyzer").onclick=openMetro;$("gameMetro").onclick=openMetro;$("overlayMetro").onclick=openMetro;
$("metroDialog").addEventListener("close",stopMetroTest);
$("metroEnabled").onchange=e=>saveMetro({enabled:e.target.checked});
$("metroSource").onchange=e=>saveMetro({mode:e.target.value});
function applyMetroBpm(){saveMetro({bpm:+$("metroBpm").value||metroSettings.bpm,mode:"fixed"})}
$("metroBpm").onchange=applyMetroBpm;$("metroApply").onclick=applyMetroBpm;
$("metroBpm").addEventListener("keydown",e=>{if(e.key==="Enter"){e.preventDefault();applyMetroBpm();e.target.blur()}});

$("metroMinus").onclick=()=>saveMetro({bpm:metroSettings.bpm-1,mode:"fixed"});
$("metroPlus").onclick=()=>saveMetro({bpm:metroSettings.bpm+1,mode:"fixed"});
$("metroTap").onclick=()=>{
 const t=performance.now();
 if(metroTaps.length&&t-metroTaps.at(-1)>2600)metroTaps=[];
 metroTaps.push(t);metroTaps=metroTaps.slice(-6);
 const bpm=tapBpm(metroTaps);
 if(bpm){saveMetro({bpm,mode:"fixed"});$("metroTapHint").textContent=bpm+" BPM measured · "+metroTaps.length+" taps"}
 else $("metroTapHint").textContent="Keep tapping the beat…";
};
$("metroSetDrill").onclick=()=>{
 if(game||page==="progress")return;
 metroSettings=normalizeMetronome({...metroSettings,bpm:+$("metroBpm").value||metroSettings.bpm});
 if(page==="analyzer"){setCropRate(rateForBpm(chart,range[0],metroSettings.bpm));saveMetro({mode:"chart",enabled:true});toast("Selection speed matched to BPM");return}
 $("bpm").value=metroSettings.bpm;
 $("bpm").dispatchEvent(new Event("change"));
 saveMetro({mode:"chart"});toast("Drill tempo set to "+metroSettings.bpm+" BPM");
};
$("metroDivision").onchange=e=>saveMetro({division:+e.target.value});
$("metroBeats").onchange=e=>saveMetro({beats:+e.target.value});
$("metroAccent").onchange=e=>saveMetro({accent:e.target.checked});
$("metroVolume").oninput=e=>$("metroVolumeValue").value=e.target.value+"%";
$("metroVolume").onchange=e=>saveMetro({volume:+e.target.value/100});
$("metroTest").onclick=()=>metroTestTrack?stopMetroTest():startMetroTest();

// Training tools: independent charts leave the library and imported beatmap intact.
let editorUndoStack=[],editorFocus=[0,0],trainingMode="ladder",trainingOrigin="library",trainingChain=load("mania-lab-training-chain",["streams","jumpstreams","trills"]),editorDraft=load("mania-lab-editor",{}),editorModel=new PatternGrid(editorDraft.keys||4,editorDraft.steps||16,Array.isArray(editorDraft.notes)?editorDraft.notes:[]);
if(!Array.isArray(trainingChain))trainingChain=["streams","jumpstreams","trills"];
trainingChain=trainingChain.filter(id=>patterns.some(p=>p.id===id)).slice(0,16);
const trainingNames={ladder:"BPM ladder",weak:"Weak section replay",chain:"Pattern chain",endurance:"Endurance",isolation:"Hand isolation",custom:"Pattern editor"};
const trainingDescriptions={ladder:"Master a pattern at progressively higher tempos. A failed run repeats the same BPM instead of increasing it.",weak:"Find the passage costing you the most accuracy and drill it before retrying the complete selection.",chain:"Build an ordered session from your favorite patterns without breaks between blocks.",endurance:"Play nonstop for a fixed time. Use one pattern or rotate through your chain.",isolation:"Keep the original timing and play only the columns you want to strengthen.",custom:"Design a rhythm by placing taps and holds on the grid. Practice your creation at any tempo."};
function trainingConfig(){
 return normalizeTraining({bpm:$("trainingBpm").value,keys:$("trainingKeys").value,division:$("trainingDivision").value,bars:$("trainingBars").value,step:$("ladderStep").value,ceiling:$("ladderCeiling").value,target:trainingMode==="weak"?$("weakTarget").value:$("ladderTarget").value,passes:trainingMode==="weak"?$("weakPasses").value:$("ladderPasses").value,minutes:$("enduranceMinutes").value});
}
function trainingUsesCrop(){return trainingOrigin==="analyzer"&&["weak","isolation"].includes(trainingMode)&&$("trainingSource").value==="selection"}
function trainingBase(c){
 if(trainingUsesCrop())return {chart,range:[...range],notes:currentCropNotes(),rate:cropRate(),audio:$("useAudio").checked&&!!audioUrl};
 const ch=generate($("trainingPattern").value,c.bpm,c.keys,c.bars,c.division);
 // Include long notes that extend beyond the final beat.
 const end=ch.notes.reduce((m,n)=>Math.max(m,n.end),ch.duration);
 return {chart:ch,range:[Math.max(0,ch.notes[0].t-300),end],notes:ch.notes,rate:1,audio:false};
}
function openTraining(){
 trainingOrigin=page;if(page==="analyzer"){const a=Number($("start").value)*1000,b=Number($("end").value)*1000;if(Math.abs(a-range[0])>1||Math.abs(b-range[1])>1)applyRangeFields()}const c=readConfig();
 $("trainingKeys").value=c.keys;$("trainingBpm").value=c.bpm;
 $("trainingDivision").value=c.division;$("trainingBars").value=c.bars;$("trainingPattern").value=selected;
 $("ladderCeiling").value=Math.max(c.bpm,Math.min(400,Number($("ladderCeiling").value)||c.bpm+40));
 $("trainingSource").value=page==="analyzer"?"selection":"drill";
 $("editorName").value=editorDraft.name||"Custom pattern";$("editorSteps").value=editorModel.steps;
 if(trainingMode==="custom")$("trainingKeys").value=editorModel.keys;
 showTrainingMode(trainingMode);$("trainingDialog").showModal();
}
function showTrainingMode(mode){
 trainingMode=mode;
 for(const b of document.querySelectorAll("[data-training]"))b.setAttribute("aria-pressed",String(b.dataset.training===mode));
 for(const [id,m] of [["trainingLadder","ladder"],["trainingWeak","weak"],["trainingChain","chain"],["trainingEndurance","endurance"],["trainingIsolation","isolation"],["trainingCustom","custom"]])$(id).classList.toggle("hidden",mode!==m);
 $("trainingDescription").textContent=trainingDescriptions[mode];
 $("trainingSourceWrap").classList.toggle("hidden",trainingOrigin!=="analyzer"||!["weak","isolation"].includes(mode));
 if(mode==="custom")$("trainingKeys").value=editorModel.keys;
 renderChain();refreshTraining();
}
function renderChain(){
 const list=$("chainList");list.replaceChildren();
 trainingChain.forEach((id,i)=>{
  const row=document.createElement("div");row.className="training-queue-row";
  row.innerHTML='<small>'+String(i+1).padStart(2,"0")+'</small><strong>'+esc(name(id))+'</strong><button class="button" data-move="-1" aria-label="Move '+esc(name(id))+' up" '+(i===0?"disabled":"")+'>↑</button><button class="button" data-move="1" aria-label="Move '+esc(name(id))+' down" '+(i===trainingChain.length-1?"disabled":"")+'>↓</button><button class="button" data-move="remove" aria-label="Remove '+esc(name(id))+'">×</button>';
  for(const b of row.querySelectorAll("button"))b.onclick=()=>{if(b.dataset.move==="remove")trainingChain.splice(i,1);else{const j=i+Number(b.dataset.move);[trainingChain[i],trainingChain[j]]=[trainingChain[j],trainingChain[i]]}save("mania-lab-training-chain",trainingChain);renderChain();refreshTraining()};
  list.append(row);
 });
 if(!trainingChain.length)list.textContent="No patterns queued. Add one to continue.";
 $("chainAdd").disabled=trainingChain.length>=16;
}
function saveEditor(){
 editorDraft={name:$("editorName").value,keys:editorModel.keys,steps:editorModel.steps,notes:editorModel.notes};save("mania-lab-editor",editorDraft);
}
function editorCheckpoint(){editorUndoStack.push({keys:editorModel.keys,steps:editorModel.steps,notes:editorModel.notes.map(n=>({...n}))});if(editorUndoStack.length>30)editorUndoStack.shift();$("editorUndo").disabled=false}
function renderEditor(rebuild=false){
 const grid=$("editorGrid"),division=+$("trainingDivision").value;
 if(rebuild||grid.dataset.geometry!==editorModel.keys+":"+editorModel.steps+":"+division){
  grid.dataset.geometry=editorModel.keys+":"+editorModel.steps+":"+division;grid.style.gridTemplateColumns="48px repeat("+editorModel.steps+", minmax(26px,1fr))";
  const frag=document.createDocumentFragment();
  const label=(text,cls)=>{const d=document.createElement("span");d.className=cls;d.textContent=text;frag.append(d)};
  label("KEY","editor-axis editor-lane");
  for(let s=0;s<editorModel.steps;s++)label(s%division===0?String(1+Math.floor(s/division)):"·","editor-axis");
  for(let l=0;l<editorModel.keys;l++){
   label(keyLabel(keysFor(editorModel.keys)[l][0]),"editor-axis editor-lane");
   for(let s=0;s<editorModel.steps;s++){
    const b=document.createElement("button");b.type="button";b.className="editor-cell";b.dataset.lane=l;b.dataset.step=s;
    b.onclick=()=>{editorFocus=[l,s];editorCheckpoint();editorModel.toggle(l,s,+$("editorTool").value);saveEditor();renderEditor();refreshTraining(false)};frag.append(b);
   }
  }
  grid.replaceChildren(frag);
 }
 for(const b of grid.querySelectorAll(".editor-cell")){
  const l=+b.dataset.lane,s=+b.dataset.step,n=editorModel.at(l,s),kind=!n?"empty":s===n.step?n.length?"hold":"tap":"tail";
  b.className="editor-cell "+kind+(s%division===0?" beat":"");b.textContent=kind==="tap"?"•":kind==="hold"?"▸":kind==="tail"?"─":"";
  b.setAttribute("aria-label","Lane "+(l+1)+", step "+(s+1)+", "+(kind==="empty"?"empty":kind));b.setAttribute("aria-pressed",String(!!n));b.tabIndex=l===editorFocus[0]&&s===editorFocus[1]?0:-1;
 }
 $("editorCount").textContent=editorModel.notes.length+" notes · "+editorModel.steps+" steps";
}
function refreshTraining(drawEditor=true){
 const c=trainingConfig(),crop=trainingUsesCrop(),mode=trainingMode;
 $("trainingCommon").classList.toggle("hidden",crop);
 $("trainingPatternWrap").classList.toggle("hidden",mode==="chain"||mode==="custom"||mode==="endurance"&&$("enduranceMode").value==="chain");
 $("trainingBarsWrap").classList.toggle("hidden",mode==="custom");
 $("isolationLaneWrap").classList.toggle("hidden",$("isolationMode").value!=="lane");
 const k=crop?chart.keys:c.keys,oldLane=+$("isolationLane").value||0;
 if($("isolationLane").options.length!==k){$("isolationLane").innerHTML=Array.from({length:k},(_,i)=>'<option value="'+i+'">Lane '+(i+1)+' · '+esc(keyLabel(keysFor(k)[i][0]))+'</option>').join("");$("isolationLane").value=Math.min(oldLane,k-1)}
 let summary="",error=false;
 const length=c.bars*4*60/c.bpm;
 if(mode==="ladder"){summary=c.bpm+" → "+c.ceiling+" BPM · +"+c.step+" BPM · "+c.passes+" consecutive passes at "+c.target+"%";if(+$("ladderCeiling").value<c.bpm){summary="Goal BPM must be at least the start BPM.";error=true}}
 if(mode==="weak")summary=(crop?chart.title+" · "+timecode(range[0])+"–"+timecode(range[1]):name($("trainingPattern").value))+" · "+c.passes+" focus reps, then full retest · "+c.target+"% goal";
 if(mode==="chain"){error=!trainingChain.length;summary=error?"Add at least one pattern.":trainingChain.length+" blocks · "+fmt(length*trainingChain.length*1000)+" · "+c.bpm+" BPM"}
 if(mode==="endurance"){error=$("enduranceMode").value==="chain"&&!trainingChain.length;summary=error?"Add patterns in Pattern chain first.":fmt(c.minutes*60000)+" continuous · "+c.bpm+" BPM"}
 if(mode==="isolation"){const base=trainingBase(c),notes=isolateTraining(base.notes,base.chart.keys,$("isolationMode").value,+$("isolationLane").value);error=!notes.length;summary=error?"No notes in that lane or hand. Try another pattern or key.":notes.length+" of "+base.notes.length+" notes · "+base.chart.keys+"K · original timing"}
 if(mode==="custom"){
  if(editorModel.keys!==c.keys||editorModel.steps!==+$("editorSteps").value){editorCheckpoint();editorModel.resize(c.keys,+$("editorSteps").value);editorFocus=[Math.min(editorFocus[0],editorModel.keys-1),Math.min(editorFocus[1],editorModel.steps-1)];saveEditor()}
  if(drawEditor)renderEditor();
  const repeats=clamp(Math.round(+$("editorRepeats").value||1),1,32);error=!editorModel.notes.length;summary=error?"Place a note to begin.":editorModel.notes.length*repeats+" notes · "+fmt(editorModel.steps*repeats*60000/c.bpm/c.division)+" · "+c.bpm+" BPM";
 }
 if(mode==="weak"&&crop&&!currentCropNotes().length){summary="The current crop has no playable notes.";error=true}
 $("trainingSummary").textContent=summary;$("trainingSummary").classList.toggle("error",error);$("trainingStart").disabled=error;$("trainingWatch").disabled=error;
 $("trainingWatch").classList.toggle("hidden",mode==="weak"||mode==="ladder");
}
function launchTraining(watch=false){
 const c=trainingConfig(),mode=trainingMode;let base,plan={mode};
 if(mode==="chain"||mode==="endurance"){
  const ids=mode==="chain"||$("enduranceMode").value==="chain"?trainingChain:[$("trainingPattern").value];
  const ch=composeTraining(ids,c,{seconds:mode==="endurance"?c.minutes*60:null});base={chart:ch,range:[1000,ch.duration],notes:ch.notes,rate:1,audio:false};
 }else if(mode==="custom"){
  const ch=editorModel.chart(c.bpm,c.division,+$("editorRepeats").value,$("editorName").value);base={chart:ch,range:[1000,ch.duration],notes:ch.notes,rate:1,audio:false};saveEditor();
 }else{
  base=trainingBase(c);
  if(mode==="ladder")plan={mode,ladder:new BpmLadder(c),pattern:$("trainingPattern").value,settings:c};
  if(mode==="weak")plan={mode,phase:"diagnostic",original:base,target:c.target,reps:c.passes,remaining:c.passes};
  if(mode==="isolation"){base.notes=isolateTraining(base.notes,base.chart.keys,$("isolationMode").value,+$("isolationLane").value);plan.label=$("isolationMode").value==="lane"?"Lane "+(+$("isolationLane").value+1):$("isolationMode").selectedOptions[0].textContent}
 }
 if(!base.notes.length){toast("No notes to practice.");return}
 $("trainingDialog").close();
 startGame({mode:"all",rate:base.rate,audio:base.audio,watch,training:watch?{mode,label:trainingNames[mode]}:plan,trainingBase:base,repeat:{mode:"once",target:1,rest:2}});
}
const patternOptions=patterns.map(p=>'<option value="'+p.id+'">'+esc(p.name)+'</option>').join("");
$("trainingPattern").innerHTML=$("chainPattern").innerHTML=patternOptions;
$("openTraining").onclick=$("cropTraining").onclick=openTraining;$("trainingClose").onclick=()=>$("trainingDialog").close();
for(const b of document.querySelectorAll("[data-training]"))b.onclick=()=>showTrainingMode(b.dataset.training);
$("trainingDialog").addEventListener("input",e=>{if(e.target.type==="number"&&trainingMode!=="isolation")refreshTraining(false)});
$("trainingDialog").addEventListener("change",e=>{if(e.target.id==="editorName")saveEditor();refreshTraining()});
$("chainAdd").onclick=()=>{if(trainingChain.length<16){trainingChain.push($("chainPattern").value);save("mania-lab-training-chain",trainingChain);renderChain();refreshTraining()}};
$("editorClear").onclick=()=>{editorCheckpoint();editorModel.notes=[];saveEditor();renderEditor();refreshTraining(false)};
$("editorSeed").onclick=()=>{editorCheckpoint();const c=trainingConfig(),ch=generate($("trainingPattern").value,c.bpm,c.keys,Math.ceil(editorModel.steps/(4*c.division)),c.division),step=60000/c.bpm/c.division;editorModel.notes=[];for(const n of ch.notes)editorModel.set(n.lane,Math.round((n.t-1000)/step),Math.round((n.end-n.t)/step));saveEditor();renderEditor();refreshTraining(false)};
$("editorUndo").onclick=()=>{const old=editorUndoStack.pop();if(!old)return;editorModel=new PatternGrid(old.keys,old.steps,old.notes);$("trainingKeys").value=old.keys;$("editorSteps").value=old.steps;editorFocus=[Math.min(editorFocus[0],old.keys-1),Math.min(editorFocus[1],old.steps-1)];$("editorUndo").disabled=!editorUndoStack.length;saveEditor();renderEditor(true);refreshTraining(false)};
$("editorGrid").addEventListener("keydown",e=>{
 const current=e.target.closest(".editor-cell"),delta={ArrowLeft:[0,-1],ArrowRight:[0,1],ArrowUp:[-1,0],ArrowDown:[1,0]}[e.key];
 if(!current||!delta)return;e.preventDefault();
 const l=clamp(+current.dataset.lane+delta[0],0,editorModel.keys-1),step=clamp(+current.dataset.step+delta[1],0,editorModel.steps-1);
 const next=$("editorGrid").querySelector('[data-lane="'+l+'"][data-step="'+step+'"]');if(next){current.tabIndex=-1;next.tabIndex=0;editorFocus=[l,step];next.focus()}
});
$("trainingStart").onclick=()=>launchTraining();$("trainingWatch").onclick=()=>launchTraining(true);

function applyTrainingBase(base){
 game.chart=base.chart;game.range=[...base.range];game.source=base.notes.map(n=>({...n}));game.rate=base.rate;
}
function ladderBase(plan){
 const c=generate(plan.pattern,plan.ladder.bpm,plan.settings.keys,plan.settings.bars,plan.settings.division);
 const end=c.notes.reduce((m,n)=>Math.max(m,n.end),c.duration);
 return {chart:c,range:[Math.max(0,c.notes[0].t-300),end],notes:c.notes,rate:1,audio:false};
}
function focusBase(suggestion){
 return {chart:game.chart,range:suggestion.range,notes:suggestion.notes,rate:game.rate,audio:!!game.audio};
}
function trainingStatus(){
 const p=game.training;if(!p)return "";
 if(p.ladder)return p.ladder.bpm+" BPM · "+p.ladder.streak+"/"+p.ladder.config.passes+" passes";
 if(p.mode==="weak")return p.phase==="focus"?"Focus "+(p.reps-p.remaining+1)+"/"+p.reps:p.phase==="retest"?"Full retest":"Diagnostic run";
 if(p.mode==="focus")return "Focus "+Math.min(game.tracker.completed+1,game.tracker.target)+"/"+game.tracker.target;
 return p.label||"";
}
function updateTrainingHeader(){
 const p=game.training,ch=game.chart;
 $("gameTitle").textContent=ch.title;
 $("gameSub").textContent=ch.keys+"K · "+fmt(game.range[0])+"–"+fmt(game.range[1])+" · "+(game.config.watch?"Watch":p?.ladder?p.ladder.bpm+" BPM":p?trainingNames[p.mode]||"Weak passage":game.config.mode==="all"?"Full pattern":game.config.mode+" isolation");
}
function trainingAfterAttempt(acc){
 const p=game.training;if(!p)return null;
 if(p.ladder){const result=p.ladder.record(acc);if(result.next&&p.ladder.bpm!==Number(game.chart.version.split(" ")[0]))game.trainingNext=ladderBase(p);return result}
 if(p.mode==="focus")return null;
 if(p.mode!=="weak")return null;
 if(p.phase==="focus"){
  p.remaining--;
  if(p.remaining>0)return {next:true,message:"Focus rep "+(p.reps-p.remaining)+"/"+p.reps+" complete"};
  p.phase="retest";game.trainingNext=p.original;return {next:true,message:"Focus complete · Full selection next"};
 }
 if(acc>=p.target){p.complete=true;return {next:false,message:"Target reached · Full selection mastered"}}
 const weak=game.weakSuggestion;
 if(!weak)return {next:false,message:"No weak passage detected"};
 p.phase="focus";p.remaining=p.reps;game.trainingNext=focusBase(weak);
 return {next:true,message:"Focus next · "+timecode(weak.range[0])+"–"+timecode(weak.range[1])+" ("+weak.accuracy.toFixed(1)+"%)"};
}
function showWeakResult(){
 const w=game.weakSuggestion,visible=!!w&&!game.config.watch&&game.training?.mode!=="weak"&&game.training?.mode!=="focus";
 $("weakResult").classList.toggle("hidden",!visible);
 if(visible)$("weakResultText").textContent="Weakest passage · "+timecode(w.range[0])+"–"+timecode(w.range[1])+" · "+w.accuracy.toFixed(1)+"%";
}
$("weakReplay").onclick=()=>{
 if(!game?.finished||!game.weakSuggestion)return;
 const base=focusBase(game.weakSuggestion);clearTimeout(game.loopTimer);game.nextAttemptAt=null;game.trainingNext=null;
 game.training={mode:"focus"};game.config={...game.config,crop:false,adaptive:false,loop:false,repeat:{mode:"fixed",target:3,rest:2}};
 game.tracker=new RepetitionTracker(game.config.repeat);game.attempt=1;applyTrainingBase(base);resetAttempt();
};

const labels=["MISS","50","100","200","300","320"];
function startGame(config){
 const base=config.trainingBase;
 const n=base?base.notes:config.crop?cropNotes(chart,range,config.mode,+$("lane").value-1,config.boundary):isolate(chart,...range,config.mode,+$("lane").value-1);
 if(!n.length){toast("No notes in this selection.");return}
 if(game)exit();stopListen();stopMetroTest();
 let source=n.map(x=>({...x}));
 game={config,source,chart:base?.chart||chart,range:[...(base?.range||range)],training:config.training||null,attempt:1,streak:0,tracker:new RepetitionTracker(config.repeat||{mode:config.loop?"infinite":"once",accuracy:95}),rate:config.rate,audio:config.audio&&audioUrl?songPlayer():null};
 if(config.crop&&!config.watch){lastCropSession=game.tracker;renderReps()}
 $("game").classList.remove("hidden");$("game").classList.toggle("minimal-hud",settings.minimalHud);
 document.body.classList.add("game-active");document.querySelector("main").inert=true;document.querySelector("header").inert=true;
 $("game").focus({preventScroll:true});
 updateTrainingHeader();
 resetAttempt();
 if(game.audio&&game.clock.start<0)prepareSongLeadIn(game);
 cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);
}
function resetAttempt(){
 if(!game)return;clearTimeout(game.loopTimer);game.nextAttemptAt=null;stopGameMetro();
 if(game.trainingNext){const next=game.trainingNext;game.trainingNext=null;applyTrainingBase(next)}
 game.weakness=new WeaknessTracker(game.range,game.rate);game.weakSuggestion=null;$("weakResult").classList.add("hidden");updateTrainingHeader();
 game.renderer=new StageRenderer(game.chart.keys);
 game.missRestartPending=false;
 if(game.budget)game.budget.nextAttempt();else game.budget=new FrameBudget({memory:navigator.deviceMemory,cores:navigator.hardwareConcurrency,dpr:devicePixelRatio||1});
 game.lastPaint=0;game.lastStatus=0;game.sectionIndex=0;game.hudNodes=null;cacheBindings();
 game.attemptSource=game.source.map(x=>({...x,lane:settings.mods.mirror?game.chart.keys-1-x.lane:x.lane}));
 game.player=new PracticePlayer(game.attemptSource,game.chart.keys,{rate:game.rate,od:settings.mods.odOverride>=0?settings.mods.odOverride:game.chart.od,onJudgement:j=>{
  if(!game)return;
  if(!game.config.watch&&settings.restartOnMiss&&j.grade===0)game.missRestartPending=true;
  game.renderer.judgment(j,performance.now());game.hudDirty=true;if(!game.config.watch)game.weakness.record(j);
 }});
 game.scroll=createScrollMap(game.chart,settings.mods.constantSpeed);
 game.clock=new PlaybackClock(game.range[0]-(settings.countIn||2)*1000*game.rate,game.rate,performance.now());
 game.finished=false;game.audioStarted=false;game.audioReady=false;game.audioPending=null;game.audioEpoch=(game.audioEpoch||0)+1;game.lastFrame=0;game.fps=60;game.hudDirty=true;game.lastHud=0;game.lastKps=0;game.gamepadSources=new Set();game.autoIndex=0;
 game.autoEvents=game.config.watch?game.attemptSource.flatMap((n,i)=>[{t:n.t,lane:n.lane,down:true,id:"auto"+i},{t:n.end>n.t?n.end:n.t+Math.min(30,12*game.rate),lane:n.lane,down:false,id:"auto"+i}]).sort((a,b)=>a.t-b.t||Number(a.down)-Number(b.down)):[];
 if(game.audio){try{game.audio.pause();configurePracticeAudio(game.audio,game.rate);game.audio.currentTime=Math.max(0,game.clock.start/1000)}catch{}}
 updateStageLayout();
 $("game").classList.toggle("minimal-hud",!!settings.minimalHud);
 $("gameOverlay").classList.add("hidden");$("gamePause").textContent="Pause";$("gameRate").textContent=game.training?fmtBpm(chartTempo(game.chart,game.source[0].t)*game.rate)+" BPM":Math.round(game.rate*100)+"%";$("attempt").textContent=game.attempt;$("gameRepProgress").textContent=game.config.crop&&!game.config.watch?"Reps "+game.tracker.label:"";$("gameMode").textContent=game.config.watch?"WATCH":game.training?trainingNames[game.training.mode]?.toUpperCase()||"FOCUS REPLAY":game.config.audio?"MUSIC":"SILENT DRILL";if(game.training)$("gameRepProgress").textContent=trainingStatus();
 $("gameAudioStatus").classList.toggle("hidden",!game.audio);
 if(game.audio)setSongStatus(game,"Ready");
 startGameMetro();updateHud();
 if(game.audio&&game.clock.start>=0)startPracticeMusic(game,game.clock.start);
}
function eventTime(ev){
 const p=performance.now(),stamp=ev?.timeStamp;
 return Number.isFinite(stamp)&&Math.abs(stamp-p)<250?stamp:p;
}
function now(frame=performance.now()){return game.clock.time(frame)}
function gameTime(ev){return now(eventTime(ev))-(Number(settings.audioOffset)||0)*game.rate}
function press(lane,source,ev){
 if(!game||game.finished||game.clock.paused||game.audioPending||game.missRestartPending||game.config.watch)return;
 const t=gameTime(ev);
 if(game.player.press(lane,t,source)){
  if(settings.keySounds)beep(290+lane*41,settings.sfxVolume*.07,.025);
  game.hudDirty=true;
 }
}
function release(lane,source,ev){
 if(!game||game.finished||game.missRestartPending||game.config.watch)return;
 const tokens=game.player.sources[lane];
 if(game.clock.paused){tokens?.delete(source);return}
 if(game.player.release(lane,gameTime(ev),source))game.hudDirty=true;
}
function setText(el,value){value=String(value);if(el.textContent!==value)el.textContent=value}
function cacheBindings(){
 const binds=keysFor(game.chart.keys);game.keyLabels=binds.map(b=>keyLabel(b[0]));game.padBinds=[];
 for(let i=0;i<binds.length;i++)for(const code of binds[i]){
  const m=/^(?:Gamepad|🎮Btn)(\d+)$/.exec(code||"");if(m)game.padBinds.push({lane:i,index:+m[1],id:"pad"+m[1],token:i+":pad"+m[1]});
 }
}
function updateHud(){
 const s=game.player.score;
 if(!game.hudNodes){
  $("judgements").innerHTML=labels.map((label,i)=>'<div><span><i style="background:'+JUDGE_COLORS[i]+'"></i>'+label+'</span><b>0</b></div>').reverse().join("");
  $("laneStats").innerHTML=s.lanes.map((l,i)=>'<div><span>'+esc(game.keyLabels[i])+'</span><b>—</b></div>').join("");
  game.hudNodes={judges:Array.from($("judgements").querySelectorAll("b")).reverse(),lanes:Array.from($("laneStats").querySelectorAll("b"))};
 }
 setText($("acc"),s.accuracy.toFixed(2)+"%");setText($("combo"),s.combo+"×");setText($("scoreValue"),Math.min(1000000,Math.round(s.score)).toLocaleString("en-US"));
 for(let i=0;i<s.counts.length;i++)setText(game.hudNodes.judges[i],s.counts[i]);
 for(let i=0;i<s.lanes.length;i++){const l=s.lanes[i];setText(game.hudNodes.lanes[i],l.count?Math.round(l.weight/(l.count*305)*100)+"%":"—")}
 setText($("timingMean"),s.errors.length?(s.mean>=0?"+":"")+s.mean.toFixed(1)+" ms":"—");
 setText($("timingUr"),s.errors.length>1?s.unstableRate.toFixed(1):"—");setText($("judgedCount"),s.count+" / "+s.totalPossible);
 game.hudDirty=false;game.lastHud=performance.now();
}
function updateGamepad(frame){
 if(!navigator.getGamepads||game.config.watch||!game.padBinds.length)return;
 const pads=navigator.getGamepads();let pad;for(let i=0;i<pads.length;i++)if(pads[i]?.connected){pad=pads[i];break}
 for(const b of game.padBinds){
  const active=game.gamepadSources.has(b.token),down=!!pad?.buttons[b.index]?.pressed;
  if(down&&!active){game.gamepadSources.add(b.token);press(b.lane,b.id,{timeStamp:frame})}
  else if(!down&&active){game.gamepadSources.delete(b.token);release(b.lane,b.id,{timeStamp:frame})}
 }
}
function setSongStatus(g,status){
 const percent=fmtBpm((status==="Playing"?g.audio.playbackRate:g.rate)*100)+"%";
 setText($("gameAudioStatus"),status==="Playing"?"Song "+percent:"Song "+status.toLowerCase()+" · "+percent);
}
function prepareSongLeadIn(g){
 // Request playback from the launch gesture during a negative count-in.
 // Silence the preroll and seek back to the source timestamp before gameplay.
 const epoch=g.audioEpoch,audio=g.audio,volume=audio.volume;
 audio.volume=0;
 const done=()=>{
  if(game!==g||g.audioEpoch!==epoch)return;
  audio.pause();audio.volume=volume;
 };
 try{Promise.resolve(playPracticeAudio(audio,g.rate,0)).then(done,done)}catch{done()}
}
function settleSongStart(g,epoch,playing){
 if(game!==g||g.audioEpoch!==epoch||!g.audioPending)return;
 const pending=g.audioPending;
 g.audioPending=null;g.audioEpoch++;
 g.audioReady=playing;
 if(!playing)g.audio.pause();
 const t=playing?Math.max(0,g.audio.currentTime*1000):pending.t;
 g.clock=new PlaybackClock(t,g.rate,performance.now());
 setSongStatus(g,playing?(g.audio.volume===0?"Muted":"Playing"):"Unavailable");
 if(!playing)toast("Song audio could not start. Continuing with notes.");
 startGameMetro();
}
function startPracticeMusic(g,t){
 const epoch=++g.audioEpoch;
 g.audioStarted=true;g.audioReady=false;
 g.audio.volume=clamp(Number(settings.musicVolume)||0,0,1);
 g.audioPending={t,deadline:performance.now()+3000};
 stopGameMetro();setSongStatus(g,"Loading");
 const fail=()=>settleSongStart(g,epoch,false);
 try{Promise.resolve(playPracticeAudio(g.audio,g.rate,t)).then(()=>settleSongStart(g,epoch,true),fail)}catch{fail()}
}
// Restart outside judgement callbacks so the previous player can finish its update.
function restartAfterMiss(){
 if(!game.missRestartPending)return false;
 if(!settings.restartOnMiss){game.missRestartPending=false;return false}
 game.attempt++;
 resetAttempt();
 toast("Miss · restarting");
 return true;
}
function tick(frame=performance.now()){
 if(!game)return;
 const started=performance.now(),idle=game.finished||game.clock.paused;
 if(idle&&frame-game.lastPaint<125){raf=requestAnimationFrame(tick);return}
 let delta=game.lastFrame?frame-game.lastFrame:1000/60;
 if(!idle&&Number.isFinite(delta)&&delta>0&&delta<200)game.fps=.9*game.fps+.1*1000/delta;
 game.lastFrame=frame;let t=now(frame);
 if(!game.clock.paused&&!game.finished){
  if(restartAfterMiss()){raf=requestAnimationFrame(tick);return}
  if(game.audio&&!game.audioStarted&&t>=0)startPracticeMusic(game,0);
  if(game.audioPending&&frame>=game.audioPending.deadline)settleSongStart(game,game.audioEpoch,false);
  if(game.audioReady&&!game.audio.paused&&!game.audio.seeking&&game.audio.readyState>=2)game.clock.correct(game.audio.currentTime*1000,frame);
  t=game.audioPending?.t??now(frame);
  if(!game.audioPending){
   if(game.config.watch){
    while(game.autoIndex<game.autoEvents.length&&game.autoEvents[game.autoIndex].t<=t){
     const ev=game.autoEvents[game.autoIndex++];if(ev.down)game.player.press(ev.lane,ev.t,ev.id);else game.player.release(ev.lane,ev.t,ev.id);
    }
   }else updateGamepad(frame);
   if(!game.missRestartPending)game.player.advance(t-(game.config.watch?0:(Number(settings.audioOffset)||0)*game.rate));
   if(restartAfterMiss()){raf=requestAnimationFrame(tick);return}
   if(t>game.range[1]+Math.max(100,game.player.windows[0]*1.6+Math.abs(settings.audioOffset||0)*game.rate))finishAttempt();
   if(restartAfterMiss()){raf=requestAnimationFrame(tick);return}
  }
 }
 if(!game)return;
 if(game.finished&&game.nextAttemptAt!==null&&game.nextAttemptAt!==undefined){
  const remaining=Math.max(0,(game.nextAttemptAt-performance.now())/1000);
  setText($("overlayResume"),"Next · "+remaining.toFixed(1)+"s");
 }
 updateGameMetro(t);
 if(game.hudDirty&&frame-game.lastHud>83)updateHud();
 if(!game.lastKps||frame-game.lastKps>100){setText($("gameKps"),game.player.kps(t)+" KPS");game.lastKps=frame;}
 const autoLow=game.budget.reduced,low=settings.performanceMode||autoLow;
 game.renderDpr=Math.min(devicePixelRatio||1,settings.performanceMode?1:game.budget.dpr);
 const {ctx,w,h}=liveCanvas($("gameCanvas"),game.renderDpr);
 const renderSettings=low&&!settings.performanceMode?{...settings,performanceMode:true}:settings;
 game.renderer.draw(ctx,w,h,game,renderSettings,t,frame,i=>game.keyLabels[i]);
 game.lastPaint=frame;
 if(!game.lastStatus||frame-game.lastStatus>=83){
  $("gameProgress").style.transform="scaleX("+clamp((t-game.range[0])/(game.range[1]-game.range[0]),0,1)+")";
  setText($("gameTime"),fmt(clamp(t,game.range[0],game.range[1])-game.range[0])+" / "+fmt(game.range[1]-game.range[0]));if(game.chart.trainingSections&&["chain","endurance"].includes(game.training?.mode)){const sections=game.chart.trainingSections;let i=game.sectionIndex||0;while(i<sections.length-1&&t>=sections[i].end)i++;game.sectionIndex=i;setText($("gameRepProgress"),(i+1)+"/"+sections.length+" · "+sections[i].name)}game.lastStatus=frame;
 }
 if(!idle&&!game.finished)game.budget.observe(delta,performance.now()-started);
 if(game)raf=requestAnimationFrame(tick);
}
function finishAttempt(){
 if(game.finished)return;
 game.player.finish(game.range[1]);
 if(game.missRestartPending)return;
 game.finished=true;stopGameMetro();game.clock.pause(performance.now());game.audio?.pause();updateHud();
 const s=game.player.score,acc=s.accuracy,rate=game.rate;
 let autoNext=game.tracker.record({acc,rate,miss:s.counts[0],score:Math.round(s.score)});
 if(game.config.crop&&!game.config.watch){lastCropSession=game.tracker;renderReps();$("gameRepProgress").textContent="Reps "+game.tracker.label}
 if(!game.config.watch){
  history.unshift({title:game.chart.title,pattern:game.chart.pattern||segments.find(s=>s.start<=game.range[0]&&s.end>=game.range[0])?.tags[0]||"mixed",acc,rate,miss:s.counts[0],avg:s.mean,ur:s.unstableRate,score:Math.round(s.score),count:s.count,date:Date.now()});
  history=history.slice(0,200);save("mania-lab-history",history);
 }
 let hint="";
 if(!game.config.watch){game.weakSuggestion=game.weakness.weakest(game.source);const result=trainingAfterAttempt(acc);if(result){autoNext=result.next;hint=" · "+result.message;}showWeakResult();}
 if(autoNext&&game.config.adaptive&&!game.config.watch){
  game.streak=acc>=97?game.streak+1:0;
  if(game.streak>=3){game.rate=Math.min(game.config.crop?2:1.5,game.rate+.05);game.streak=0}
  else if(acc<90)game.rate=Math.max(game.config.crop?.25:.4,game.rate-.05);
  if(game.rate!==rate)hint=" · Next rate "+Math.round(game.rate*100)+"%";
 }
 const rest=game.config.repeat?.rest??2;
 $("overlayTitle").textContent=game.config.watch?"Preview complete":acc.toFixed(2)+"%";
 $("overlayText").textContent=s.counts[0]+" missed · "+s.maxCombo+" max combo"+hint+(autoNext?" · Next in "+rest+"s":"");
 $("repOverlay").classList.toggle("hidden",(!game.config.crop&&game.training?.mode!=="focus")||game.config.watch);
 $("repOverlay").textContent=game.tracker.completed+" completed · "+(game.tracker.mode==="mastery"?game.tracker.streak+" / "+game.tracker.target+" consecutive passes":game.tracker.mode==="infinite"?"Continuous loop":game.tracker.completed+" / "+game.tracker.target+" repetitions")+(autoNext?"":" · Session complete");
 $("resultMetrics").innerHTML='<div><span>Score</span><strong>'+Math.round(s.score).toLocaleString("en-US")+'</strong></div><div><span>Timing mean</span><strong>'+(s.errors.length?s.mean.toFixed(1)+" ms":"—")+'</strong></div><div><span>Unstable rate</span><strong>'+(s.errors.length>1?s.unstableRate.toFixed(1):"—")+'</strong></div>';
 $("resultMetrics").classList.remove("hidden");$("overlayResume").textContent=autoNext?"Next attempt":"Practice again";$("gameOverlay").classList.remove("hidden");
 $("stopReps").classList.toggle("hidden",!autoNext);
 game.nextAttemptAt=null;
 if(autoNext){const g=game;game.nextAttemptAt=performance.now()+rest*1000;game.loopTimer=setTimeout(()=>{if(game===g&&game.finished){game.attempt++;resetAttempt()}},rest*1000)}
}
function pauseGame(){
 if(!game||game.finished)return;
 if(game.clock.paused){
  game.clock.resume(performance.now());game.lastFrame=0;startGameMetro();game.player.suspendInputs();game.gamepadSources.clear();
  if(game.audioStarted&&game.audio)startPracticeMusic(game,now());
  $("gameOverlay").classList.add("hidden");$("gamePause").textContent="Pause";
 }else{
  if(game.audioPending)game.clock=new PlaybackClock(game.audioPending.t,game.rate,performance.now());
  game.clock.pause(performance.now());stopGameMetro();game.audioEpoch++;game.audioPending=null;game.audioReady=false;game.audio?.pause();game.player.suspendInputs();game.gamepadSources.clear();
  $("weakResult").classList.add("hidden");$("resultMetrics").classList.add("hidden");$("repOverlay").classList.add("hidden");$("stopReps").classList.add("hidden");$("overlayTitle").textContent="Paused";$("overlayText").textContent="Resume when you're ready."; $("overlayResume").textContent="Resume";$("gameOverlay").classList.remove("hidden");$("gamePause").textContent="Resume";
 }
}
function retry(){if(!game)return;clearTimeout(game.loopTimer);game.nextAttemptAt=null;if(game.finished&&game.training?.mode==="weak"&&game.training.complete){game.training.complete=false;game.training.phase="diagnostic";game.trainingNext=game.training.original}if(game.finished&&game.training?.ladder?.complete){game.training.ladder=new BpmLadder(game.training.settings);game.trainingNext=ladderBase(game.training)}if(game.finished&&!game.tracker.shouldContinue()){game.tracker=new RepetitionTracker(game.config.repeat||{mode:game.config.loop?"infinite":"once"});if(game.config.crop){lastCropSession=game.tracker;renderReps()}}game.attempt++;resetAttempt()}
function exit(){if(!game)return;clearTimeout(game.loopTimer);stopGameMetro();game.audio?.pause();if(game.fullscreen&&document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});game=null;cancelAnimationFrame(raf);pointers.clear();$("game").classList.add("hidden");$("gameOverlay").classList.add("hidden");
 document.body.classList.remove("game-active");document.querySelector("main").inert=false;document.querySelector("header").inert=false;
 if(page==="progress")renderHistory();if(page==="analyzer"){renderReps();syncCropDetails();drawAnalysis()}else if(page==="library"){renderPatterns();updateInspector()}}
$("gamePause").onclick=pauseGame;$("gameRetry").onclick=retry;$("gameClose").onclick=exit;
$("stopReps").onclick=()=>{if(!game?.finished)return;clearTimeout(game.loopTimer);game.nextAttemptAt=null;$("stopReps").classList.add("hidden");$("overlayResume").textContent="Next attempt";$("overlayText").textContent="Automatic repeat paused · "+game.tracker.completed+" completed"};
$("overlayResume").onclick=()=>game?.finished?retry():pauseGame();$("overlayRetry").onclick=retry;$("overlayExit").onclick=exit;
$("gameFullscreen").onclick=()=>{if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});else if(game){game.fullscreen=true;document.documentElement.requestFullscreen?.().catch(()=>{})}};
$("gameSettings").onclick=()=>{if(game&&!game.finished&&!game.clock.paused)pauseGame();if(game?.finished){clearTimeout(game.loopTimer);game.nextAttemptAt=null;}openSettings("play")};
$("overlaySettings").onclick=()=>{if(game?.finished){clearTimeout(game.loopTimer);game.nextAttemptAt=null;}openSettings("play")};
document.addEventListener("keydown",e=>{
 if(!game||$("settingsDialog").open||$("metroDialog").open)return;
 if(e.code==="Escape"){e.preventDefault();if(game.finished)exit();else pauseGame();return}
 if(e.code==="F2"){e.preventDefault();retry();return}
 if(e.code==="F3"||e.code==="F4"){e.preventDefault();settings.scrollSpeed=clamp(settings.scrollSpeed+(e.code==="F4"?1:-1),5,40);save("mania-lab-settings",settings);toast("Scroll speed "+settings.scrollSpeed);return}
 const lane=keysFor(game.chart.keys).findIndex(k=>k.includes(e.code));if(lane>=0){e.preventDefault();if(!e.repeat)press(lane,e.code,e)}
});
document.addEventListener("keyup",e=>{if(!game)return;let lane=keysFor(game.chart.keys).findIndex(k=>k.includes(e.code));if(lane>=0){e.preventDefault();release(lane,e.code,e)}});
window.addEventListener("blur",()=>{if(game&&!game.clock.paused&&!game.finished)pauseGame();stopListen()});
document.addEventListener("visibilitychange",()=>{if(document.hidden){if(game&&!game.clock.paused&&!game.finished)pauseGame();stopListen();stopMetroTest()}});
const pointers=new Map();
$("gameCanvas").onpointerdown=e=>{
 if(!game)return;const r=e.currentTarget.getBoundingClientRect(),k=game.chart.keys,
 lane=layoutStage(r.width,r.height,k,settings).laneAt(e.clientX-r.left);
 pointers.set(e.pointerId,lane);try{e.currentTarget.setPointerCapture(e.pointerId)}catch{}press(lane,"touch"+e.pointerId,e);
};
for(const event of ["pointerup","pointercancel","lostpointercapture"])$("gameCanvas").addEventListener(event,e=>{const lane=pointers.get(e.pointerId);if(lane!==undefined)release(lane,"touch"+e.pointerId,e);pointers.delete(e.pointerId)});

function renderHistory(){const avg=history.length?history.reduce((s,x)=>s+x.acc,0)/history.length:0;const by={};for(const x of history){(by[x.pattern]??=[]).push(x.acc)}const weakest=Object.entries(by).map(([k,a])=>[k,a.reduce((s,x)=>s+x,0)/a.length]).sort((a,b)=>a[1]-b[1])[0];$("stats").innerHTML='<div class="card stat"><span>Attempts</span><strong>'+history.length+'</strong></div><div class="card stat"><span>Mean accuracy</span><strong>'+avg.toFixed(2)+'%</strong></div><div class="card stat"><span>Focus area</span><strong>'+esc(weakest?name(weakest[0]):"—")+'</strong></div>';$("history").innerHTML=history.length?history.map(h=>'<div class="historyRow"><div><b>'+esc(h.title)+'</b><br><span>'+Math.round(h.rate*100)+'% speed · '+h.miss+' misses · '+(h.avg||0).toFixed(1)+' ms mean</span></div><strong>'+h.acc.toFixed(2)+'%</strong></div>').join(""):'<p class="muted">Complete a practice attempt to start tracking progress.</p>'}
$("clearHistory").onclick=()=>{if(confirm("Clear all local practice history?")){history=[];save("mania-lab-history",history);renderHistory()}};
let resizeTimer;window.addEventListener("resize",()=>{updateStageLayout();surfaces.get($("settingsStage"))?.invalidate();clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{updateSettingsPreviewInfo();if(game)return;if(page==="library"){renderPatterns();updateInspector()}else drawAnalysis()},120)});
const savedTempo=load("mania-lab-tempo",{});
if(Number.isFinite(savedTempo.bpm))$("bpm").value=clamp(savedTempo.bpm,30,400);
if(Number.isFinite(savedTempo.rate))$("speed").value=clamp(savedTempo.rate,40,150);
$("speedLabel").textContent=$("speed").value+"%";$("anSpeed").value=clamp(Number(load("mania-lab-crop-speed",+$("speed").value))||100,25,200);
setChart(makeChart());syncLibraryView();renderPatterns();updateInspector();$("useAudio").disabled=true;syncMetroUI();




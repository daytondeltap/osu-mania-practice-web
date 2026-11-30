import {defaults,keyModes,parseOsu,beatAt} from "./upstream.js?v=31";
import {PracticePlayer,PlaybackClock,createScrollMap,JUDGE_COLORS} from "./player-core.js?v=31";
import {StageRenderer,paintPreview,laneColor} from "./stage-renderer.js?v=31";
import {layoutStage,desiredStageWidth} from "./playfield-layout.js?v=31";
import {patterns,generate,analyze,isolate,unzip} from "./engine.js?v=31";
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
 $("game").classList.toggle("minimal-hud",!!settings.minimalHud);
 $("gameBody").dataset.align=settings.stageAlignment||"center";
}

const keyLabel=k=>k?.replace(/^Gamepad(\d+)$/,"PAD $1").replace(/^Key/,"").replace("Space","SPACE").replace("Semicolon",";").replace("Comma",",").replace("Period",".")||"—";
function keysFor(k){return settings.keybinds?.keyModes?.[k-1]||keyModes[k-1]}
function toast(s){$("toast").textContent=s;$("toast").classList.remove("hidden");clearTimeout(toastTimeout);toastTimeout=setTimeout(()=>$("toast").classList.add("hidden"),3300)}
function readConfig(){let bpm=clamp(+$("bpm").value||160,50,400),keys=+$("keys").value,bars=+$("bars").value,division=+$("division").value;return {bpm,keys,bars,division}}
function makeChart(id=selected){const c=readConfig();return generate(id,c.bpm,c.keys,c.bars,c.division)}
function showPage(p){page=p;for(const el of document.querySelectorAll(".page"))el.classList.toggle("hidden",el.id!==p);for(const el of document.querySelectorAll("nav button"))el.classList.toggle("active",el.dataset.page===p);if(p==="analyzer")requestAnimationFrame(drawAnalysis);if(p==="progress")renderHistory()}
document.querySelectorAll("[data-page]").forEach(b=>b.onclick=()=>showPage(b.dataset.page));document.querySelectorAll("[data-group]").forEach(b=>b.onclick=()=>{group=b.dataset.group;document.querySelectorAll("[data-group]").forEach(x=>x.classList.toggle("selected",x===b));showPage("library");renderPatterns()});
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
function setChart(c,isImport=false){chart=c;segments=analyze(c);range=[Math.max(0,c.notes[0].t-300),c.duration];activeSegment=-1;$("sideTitle").textContent=c.title;$("sideInfo").textContent=c.artist+" · "+c.keys+"K";$("chartTitle").textContent=c.title;$("chartMeta").textContent=c.artist+" · "+c.version+" · "+c.keys+"K · "+c.notes.length+" notes";$("diffWrap").classList.toggle("hidden",!isImport||imported.length<2);$("lane").max=c.keys;$("lane").value=clamp(+$("lane").value,1,c.keys);syncRange();renderSegments();if(page==="analyzer")requestAnimationFrame(drawAnalysis)}
function syncRange(){$("start").value=(range[0]/1000).toFixed(2);$("end").value=(range[1]/1000).toFixed(2);$("start").max=$("end").max=(chart.duration/1000).toFixed(2)}
function renderSegments(){$("segments").innerHTML=segments.map((s,i)=>'<button class="segment '+(i===activeSegment?"active":"")+'" data-i="'+i+'"><b>'+fmt(s.start)+' – '+fmt(s.end)+' · '+s.nps.toFixed(1)+' NPS</b><span>'+s.tags.map(name).join(" · ")+'</span></button>').join("");for(const b of $("segments").children)b.onclick=()=>{activeSegment=+b.dataset.i;let s=segments[activeSegment];range=[s.start,s.end];syncRange();renderSegments();drawAnalysis()}}
function drawAnalysis(){if(!chart||page!=="analyzer")return;const {ctx,w,h}=canvasContext($("timeline")),dur=chart.duration,max=Math.max(1,...segments.map(s=>s.nps));ctx.fillStyle="#141820";ctx.fillRect(0,0,w,h);const bw=w/dur;for(const s of segments){const bx=s.start*bw,ww=Math.max(3,(s.end-s.start)*bw),hh=20+100*s.nps/max;ctx.fillStyle=s.tags.includes("long-notes")?"#b28cce":s.tags.includes("jacks")||s.tags.includes("chordjacks")?"#e1a276":"#6e9fda";ctx.fillRect(bx,h-23-hh,Math.max(1,ww-2),hh)}ctx.fillStyle="#7db5ff35";ctx.fillRect(range[0]*bw,0,(range[1]-range[0])*bw,h);ctx.strokeStyle="#a4ccff";ctx.strokeRect(range[0]*bw,1,(range[1]-range[0])*bw,h-2);ctx.fillStyle="#c2cddb";ctx.font="11px system-ui";for(let i=0;i<=5;i++){const x=i*w/5;ctx.fillText(fmt(dur*i/5),clamp(x,3,w-30),h-5)}$("timelineInfo").textContent=segments.length+" sections · peak "+max.toFixed(1)+" NPS";const n=isolate(chart,...range,$("isolate").value,+$("lane").value-1);preview($("preview"),{...chart,notes:n},range[0],Math.min(range[1],range[0]+7000))}
let drag=null;function timelineTime(e){let r=$("timeline").getBoundingClientRect();return clamp((e.clientX-r.left)/r.width,0,1)*chart.duration}
$("timeline").onpointerdown=e=>{drag=timelineTime(e);$("timeline").setPointerCapture(e.pointerId)};$("timeline").onpointermove=e=>{if(drag===null)return;let t=timelineTime(e);range=[Math.min(drag,t),Math.max(drag,t)];syncRange();drawAnalysis()};$("timeline").onpointerup=e=>{if(drag===null)return;let t=timelineTime(e);if(Math.abs(t-drag)<150){let s=segments.find(x=>x.start<=t&&x.end>=t);range=s?[s.start,s.end]:[t,Math.min(chart.duration,t+4000)]}drag=null;syncRange();drawAnalysis()};for(const id of ["start","end","isolate","lane"])$(id).onchange=()=>{range=[clamp(+$("start").value*1000,0,chart.duration),clamp(+$("end").value*1000,0,chart.duration)];if(range[1]<=range[0])range[1]=Math.min(chart.duration,range[0]+1000);syncRange();drawAnalysis()};
$("search").oninput=renderPatterns;for(const id of ["keys","bpm","bars","division"])$(id).onchange=()=>{renderPatterns();updateInspector();if(!archive&&!imported.length)setChart(makeChart())};$("speed").oninput=()=>{$("speedLabel").textContent=$("speed").value+"%";$("anSpeed").value=$("speed").value};$("inspect").onclick=()=>{clearAudio();setChart(makeChart());showPage("analyzer")};$("quickPlay").onclick=()=>launchPattern(selected);function launchPattern(id,watch=false){clearAudio();setChart(makeChart(id));$("anSpeed").value=$("speed").value;startGame({mode:"all",loop:!watch,rate:+$("speed").value/100,adaptive:!watch&&$("adaptive").checked,metro:$("metro").checked,audio:false,watch})}
$("watchPattern").onclick=()=>launchPattern(selected,true);
function clearAudio(){if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=null;archive=null;imported=[];$("useAudio").checked=false;$("useAudio").disabled=true}
$("import").onclick=()=>$("file").click();$("file").onchange=async()=>{let f=$("file").files[0];if(!f)return;try{toast("Reading "+f.name+"…");clearAudio();if(f.name.toLowerCase().endsWith(".osu")){imported=[{chart:parseOsu(await f.text()),path:f.name}]}else{archive=await unzip(await f.arrayBuffer());for(const [path,read] of archive){if(path.toLowerCase().endsWith(".osu"))try{imported.push({chart:parseOsu(new TextDecoder().decode(await read())),path})}catch{}}}if(!imported.length)throw Error("No mania difficulties found.");$("difficulty").innerHTML=imported.map((i,n)=>'<option value="'+n+'">'+esc(i.chart.version||i.chart.title)+' · '+i.chart.keys+'K</option>').join("");await chooseDifficulty(0);showPage("analyzer");toast("Imported "+imported.length+" difficulty"+(imported.length===1?"":"ies"))}catch(e){toast(e.message);console.error(e)}finally{$("file").value=""}};
async function chooseDifficulty(i){if(audioUrl)URL.revokeObjectURL(audioUrl);audioUrl=null;const selected=imported[i];if(!selected)return;setChart(selected.chart,true);if(archive&&selected.chart.audio){const target=selected.chart.audio.toLowerCase();const pair=[...archive].find(([k])=>k.toLowerCase()===target||k.toLowerCase().endsWith("/"+target));if(pair)try{audioUrl=URL.createObjectURL(new Blob([await pair[1]()],{type:target.endsWith(".ogg")?"audio/ogg":target.endsWith(".wav")?"audio/wav":"audio/mpeg"}))}catch{}}$("useAudio").disabled=!audioUrl;if(!audioUrl)$("useAudio").checked=false}
$("difficulty").onchange=()=>chooseDifficulty(+$("difficulty").value);$("playSelected").onclick=()=>startGame({mode:$("isolate").value,loop:$("loop").checked,rate:clamp(+$("anSpeed").value||100,40,150)/100,adaptive:$("adaptive").checked,metro:$("metro").checked,audio:$("useAudio").checked&&!!audioUrl});
$("watchSelected").onclick=()=>startGame({mode:$("isolate").value,loop:false,rate:clamp(+$("anSpeed").value||100,40,150)/100,adaptive:false,metro:$("metro").checked,audio:$("useAudio").checked&&!!audioUrl,watch:true});
function writeSettings(){
 save("mania-lab-settings",settings);
 updateStageLayout();updateSettingsPreviewInfo();
 if(page==="library"){renderPatterns();updateInspector()}else drawAnalysis();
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
  $("settingsFields").innerHTML=section("Practice modifiers",'<label class="setting"><span>Constant scroll speed<small>Ignore scroll-velocity changes</small></span><input type="checkbox" id="constant" '+(settings.mods.constantSpeed?"checked":"")+'></label><label class="setting"><span>Mirror lanes</span><input type="checkbox" id="mirror" '+(settings.mods.mirror?"checked":"")+'></label><label class="setting"><span>OD override<small>-1 uses beatmap OD; 0–10 manually sets it</small></span><input id="odOverride" type="number" min="-1" max="10" step=".5" value="'+settings.mods.odOverride+'"></label>'+control("countIn","Count-in (seconds)",1,5,1)+control("audioOffset","Input timing offset (ms)",-200,200,1)+control("noteOffset","Visual note offset (px)",-70,70,1)+check("performanceMode","Performance mode","Minimize effects for lower latency"))+'<p class="muted">Changes to OD, count-in, mirror and constant speed apply to the next practice attempt.</p>';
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
let settingsPreview=null,settingsPreviewFrame=0;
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
 if(settingsTab!=="play")return;
 const k=game?.chart.keys||chart?.keys||4;
 if(!settingsPreview||settingsPreview.keys!==k||frame-settingsPreview.started>7300){
  const c=generate("mixed",132,k,4,4),notes=c.notes.slice(0,Math.min(c.notes.length,90)),player=new PracticePlayer(notes,k),renderer=new StageRenderer(k),scroll=createScrollMap(c,true);
  const events=notes.flatMap((n,i)=>[{t:n.t,lane:n.lane,down:true,id:"preview"+i},{t:n.end>n.t?n.end:n.t+18,lane:n.lane,down:false,id:"preview"+i}]).sort((a,b)=>a.t-b.t||Number(a.down)-Number(b.down));
  settingsPreview={keys:k,started:frame-850,player,renderer,scroll,range:[0,8000],rate:1,events,index:0,fps:60};
 }
 const p=settingsPreview,t=frame-p.started;
 while(p.index<p.events.length&&p.events[p.index].t<=t){const e=p.events[p.index++];if(e.down)p.player.press(e.lane,e.t,e.id);else p.player.release(e.lane,e.t,e.id)}
 p.player.advance(t);
 const {ctx,w,h}=canvasContext($("settingsStage")),scale=Math.min(.7,w/Math.max(1,desiredStageWidth(k,innerWidth,settings)));
 const previewStyle={...settings,hitPositionOffset:settings.hitPositionOffset*.5,laneSpacing:settings.laneSpacing*scale,noteBorder:settings.noteBorder*scale,showErrorBar:false,stageCombo:false,showJudgement:false,showFpsCounter:false};
 p.renderer.draw(ctx,w,h,p,previewStyle,t,frame,i=>keyLabel(keysFor(k)[i][0]));
}


function beep(freq=780,volume=settings.sfxVolume*.075,duration=.045){try{if(volume<=0)return;ctxAudio ||= new AudioContext();if(ctxAudio.state==="suspended")ctxAudio.resume().catch(()=>{});const osc=ctxAudio.createOscillator(),gain=ctxAudio.createGain(),now=ctxAudio.currentTime;osc.type="sine";osc.frequency.setValueAtTime(freq,now);gain.gain.setValueAtTime(Math.max(.001,volume),now);gain.gain.exponentialRampToValueAtTime(.001,now+duration);osc.connect(gain);gain.connect(ctxAudio.destination);osc.start(now);osc.stop(now+duration+.005)}catch{}}
const labels=["MISS","50","100","200","300","320"];
function startGame(config){
 const n=isolate(chart,...range,config.mode,+$("lane").value-1);
 if(!n.length){toast("No notes in this selection.");return}
 if(game)exit();
 let source=n.map(x=>({...x}));
 game={config,source,chart,range:[...range],attempt:1,streak:0,rate:config.rate,audio:config.audio&&audioUrl?new Audio(audioUrl):null};
 if(game.audio){game.audio.volume=settings.musicVolume;game.audio.preload="auto"}
 $("game").classList.remove("hidden");$("game").classList.toggle("minimal-hud",settings.minimalHud);
 document.body.classList.add("game-active");document.querySelector("main").inert=true;document.querySelector("header").inert=true;
 $("game").focus({preventScroll:true});
 $("gameTitle").textContent=chart.title;$("gameSub").textContent=chart.keys+"K · "+fmt(range[0])+"–"+fmt(range[1])+" · "+(config.watch?"Watch":config.mode==="all"?"Full pattern":config.mode+" isolation");
 resetAttempt();if(config.metro)beep();cancelAnimationFrame(raf);raf=requestAnimationFrame(tick);
}
function resetAttempt(){
 if(!game)return;clearTimeout(game.loopTimer);
 game.renderer=new StageRenderer(game.chart.keys);
 game.attemptSource=game.source.map(x=>({...x,lane:settings.mods.mirror?game.chart.keys-1-x.lane:x.lane}));
 game.player=new PracticePlayer(game.attemptSource,game.chart.keys,{rate:game.rate,od:settings.mods.odOverride>=0?settings.mods.odOverride:game.chart.od,onJudgement:j=>{
  if(!game)return;
  game.renderer.judgment(j,performance.now());game.hudDirty=true;
 }});
 game.scroll=createScrollMap(game.chart,settings.mods.constantSpeed);
 game.clock=new PlaybackClock(game.range[0]-(settings.countIn||2)*1000*game.rate,game.rate,performance.now());
 game.finished=false;game.nextBeat=game.range[0];game.audioStarted=false;game.audioReady=false;game.lastFrame=0;game.fps=60;game.hudDirty=true;game.lastHud=0;game.lastKps=0;game.gamepadSources=new Set();game.autoIndex=0;
 game.autoEvents=game.attemptSource.flatMap((n,i)=>[{t:n.t,lane:n.lane,down:true,id:"auto"+i},{t:n.end>n.t?n.end:n.t+Math.min(30,12*game.rate),lane:n.lane,down:false,id:"auto"+i}]).sort((a,b)=>a.t-b.t||Number(a.down)-Number(b.down));
 if(game.audio){try{game.audio.pause();game.audio.playbackRate=game.rate;game.audio.currentTime=Math.max(0,game.clock.start/1000)}catch{}}
 updateStageLayout();
 $("game").classList.toggle("minimal-hud",!!settings.minimalHud);
 $("gameOverlay").classList.add("hidden");$("gamePause").textContent="Pause";$("gameRate").textContent=Math.round(game.rate*100)+"%";$("attempt").textContent=game.attempt;$("gameMode").textContent=game.config.watch?"WATCH":game.config.audio?"MUSIC":"SILENT DRILL";
 updateHud();
}
function eventTime(ev){
 const p=performance.now(),stamp=ev?.timeStamp;
 return Number.isFinite(stamp)&&Math.abs(stamp-p)<250?stamp:p;
}
function now(frame=performance.now()){return game.clock.time(frame)}
function gameTime(ev){return now(eventTime(ev))-(Number(settings.audioOffset)||0)*game.rate}
function press(lane,source,ev){
 if(!game||game.finished||game.clock.paused||game.config.watch)return;
 const t=gameTime(ev);
 if(game.player.press(lane,t,source)){
  if(settings.keySounds)beep(290+lane*41,settings.sfxVolume*.07,.025);
  game.hudDirty=true;
 }
}
function release(lane,source,ev){
 if(!game||game.finished||game.config.watch)return;
 const tokens=game.player.sources[lane];
 if(game.clock.paused){tokens?.delete(source);return}
 if(game.player.release(lane,gameTime(ev),source))game.hudDirty=true;
}
function updateHud(){
 const s=game.player.score;
 $("acc").textContent=s.accuracy.toFixed(2)+"%";$("combo").textContent=s.combo+"×";$("scoreValue").textContent=Math.min(1000000,Math.round(s.score)).toLocaleString("en-US");
 $("judgements").innerHTML=labels.map((label,i)=>'<div><span><i style="background:'+JUDGE_COLORS[i]+'"></i>'+label+'</span><b>'+s.counts[i]+'</b></div>').reverse().join("");
 $("laneStats").innerHTML=s.lanes.map((l,i)=>'<div><span>'+esc(keyLabel(keysFor(game.chart.keys)[i][0]))+'</span><b>'+(l.count?Math.round(l.weight/(l.count*305)*100)+"%":"—")+'</b></div>').join("");
 $("timingMean").textContent=s.errors.length?(s.mean>=0?"+":"")+s.mean.toFixed(1)+" ms":"—";
 $("timingUr").textContent=s.errors.length>1?s.unstableRate.toFixed(1):"—";$("judgedCount").textContent=s.count+" / "+s.totalPossible;
 game.hudDirty=false;game.lastHud=performance.now();
}
function updateGamepad(frame){
 if(!navigator.getGamepads||game.config.watch)return;
 const pad=Array.from(navigator.getGamepads()).find(x=>x?.connected);
 const active=new Set();const binds=keysFor(game.chart.keys);
 if(pad)for(let i=0;i<game.chart.keys;i++)for(const code of binds[i]){
  const m=/^(?:Gamepad|🎮Btn)(\d+)$/.exec(code||"");if(!m)continue;
  const id="pad"+m[1];if(pad.buttons[+m[1]]?.pressed){active.add(i+":"+id);if(!game.gamepadSources.has(i+":"+id))press(i,id,{timeStamp:frame})}
 }
 for(const token of game.gamepadSources)if(!active.has(token)){const [lane,id]=token.split(":");release(+lane,id,{timeStamp:frame})}
 game.gamepadSources=active;
}
function tick(frame=performance.now()){
 if(!game)return;
 let delta=game.lastFrame?frame-game.lastFrame:1000/60;
 if(Number.isFinite(delta)&&delta>0&&delta<300)game.fps=.9*game.fps+.1*1000/delta;
 game.lastFrame=frame;let t=now(frame);
 if(!game.clock.paused&&!game.finished){
  if(game.audio&&!game.audioStarted&&t>=0){
   const g=game;game.audioStarted=true;const attempt=g.attempt;
   try{game.audio.currentTime=Math.max(0,t/1000);game.audio.play().then(()=>{if(game===g&&g.attempt===attempt)game.audioReady=true}).catch(()=>{if(game===g)toast("Music unavailable; continuing silently.")})}catch{}
  }
  if(game.audioReady&&!game.audio.paused&&!game.audio.seeking&&game.audio.readyState>=2)game.clock.correct(game.audio.currentTime*1000,frame);
  t=now(frame);
  if(game.config.metro&&t>=game.nextBeat){
   if(t-game.nextBeat<180*game.rate)beep();
   while(game.nextBeat<=t)game.nextBeat+=Math.max(100,beatAt(game.chart,game.nextBeat));
  }
  if(game.config.watch){
   while(game.autoIndex<game.autoEvents.length&&game.autoEvents[game.autoIndex].t<=t){
    const ev=game.autoEvents[game.autoIndex++];if(ev.down)game.player.press(ev.lane,ev.t,ev.id);else game.player.release(ev.lane,ev.t,ev.id);
   }
  }else updateGamepad(frame);
  game.player.advance(t-(game.config.watch?0:(Number(settings.audioOffset)||0)*game.rate));
  if(t>game.range[1]+Math.max(100,game.player.windows[0]*1.6+Math.abs(settings.audioOffset||0)*game.rate))finishAttempt();
 }
 if(!game)return;
 if(game.hudDirty&&frame-game.lastHud>32)updateHud();
 if(!game.lastKps||frame-game.lastKps>100){$("gameKps").textContent=game.player.kps(t)+" KPS";game.lastKps=frame;}
 const {ctx,w,h}=canvasContext($("gameCanvas"));
 game.renderer.draw(ctx,w,h,game,settings,t,frame,i=>keyLabel(keysFor(game.chart.keys)[i][0]));
 $("gameProgress").style.width=(clamp((t-game.range[0])/(game.range[1]-game.range[0]),0,1)*100)+"%";
 $("gameTime").textContent=fmt(clamp(t,game.range[0],game.range[1])-game.range[0])+" / "+fmt(game.range[1]-game.range[0]);
 if(game)raf=requestAnimationFrame(tick);
}
function finishAttempt(){
 if(game.finished)return;game.finished=true;game.clock.pause(performance.now());game.audio?.pause();game.player.finish(game.range[1]);updateHud();
 const s=game.player.score,acc=s.accuracy,rate=game.rate;
 if(!game.config.watch){
  history.unshift({title:game.chart.title,pattern:game.chart.pattern||segments.find(s=>s.start<=game.range[0]&&s.end>=game.range[0])?.tags[0]||"mixed",acc,rate,miss:s.counts[0],avg:s.mean,ur:s.unstableRate,score:Math.round(s.score),count:s.count,date:Date.now()});
  history=history.slice(0,200);save("mania-lab-history",history);
 }
 let hint="";
 if(game.config.adaptive&&!game.config.watch){
  game.streak=acc>=97?game.streak+1:0;
  if(game.streak>=3){game.rate=Math.min(1.5,game.rate+.05);game.streak=0}
  else if(acc<90)game.rate=Math.max(.4,game.rate-.05);
  if(game.rate!==rate)hint=" · Next rate "+Math.round(game.rate*100)+"%";
 }
 $("overlayTitle").textContent=game.config.watch?"Preview complete":acc.toFixed(2)+"%";
 $("overlayText").textContent=s.counts[0]+" missed · "+s.maxCombo+" max combo"+hint+(game.config.loop?" · Next attempt in 2s":"");
 $("resultMetrics").innerHTML='<div><span>Score</span><strong>'+Math.round(s.score).toLocaleString("en-US")+'</strong></div><div><span>Timing mean</span><strong>'+(s.errors.length?s.mean.toFixed(1)+" ms":"—")+'</strong></div><div><span>Unstable rate</span><strong>'+(s.errors.length>1?s.unstableRate.toFixed(1):"—")+'</strong></div>';
 $("resultMetrics").classList.remove("hidden");$("overlayResume").textContent="Next attempt";$("gameOverlay").classList.remove("hidden");
 if(game.config.loop){const g=game;game.loopTimer=setTimeout(()=>{if(game===g&&game.finished){game.attempt++;resetAttempt()}},2000)}
}
function pauseGame(){
 if(!game||game.finished)return;
 if(game.clock.paused){
  game.clock.resume(performance.now());game.player.suspendInputs();game.gamepadSources.clear();
  if(game.audioStarted&&game.audio){try{game.audio.currentTime=Math.max(0,now()/1000);game.audio.play().catch(()=>{})}catch{}}
  $("gameOverlay").classList.add("hidden");$("gamePause").textContent="Pause";
 }else{
  game.clock.pause(performance.now());game.audio?.pause();game.player.suspendInputs();game.gamepadSources.clear();
  $("resultMetrics").classList.add("hidden");$("overlayTitle").textContent="Paused";$("overlayText").textContent="Resume when you're ready."; $("overlayResume").textContent="Resume";$("gameOverlay").classList.remove("hidden");$("gamePause").textContent="Resume";
 }
}
function retry(){if(!game)return;clearTimeout(game.loopTimer);game.attempt++;resetAttempt()}
function exit(){if(!game)return;clearTimeout(game.loopTimer);game.audio?.pause();if(game.fullscreen&&document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});game=null;cancelAnimationFrame(raf);pointers.clear();$("game").classList.add("hidden");$("gameOverlay").classList.add("hidden");
 document.body.classList.remove("game-active");document.querySelector("main").inert=false;document.querySelector("header").inert=false;
 if(page==="progress")renderHistory();}
$("gamePause").onclick=pauseGame;$("gameRetry").onclick=retry;$("gameClose").onclick=exit;
$("overlayResume").onclick=()=>game?.finished?retry():pauseGame();$("overlayRetry").onclick=retry;$("overlayExit").onclick=exit;
$("gameFullscreen").onclick=()=>{if(document.fullscreenElement)document.exitFullscreen?.().catch(()=>{});else if(game){game.fullscreen=true;document.documentElement.requestFullscreen?.().catch(()=>{})}};
$("gameSettings").onclick=()=>{if(game&&!game.finished&&!game.clock.paused)pauseGame();if(game?.finished)clearTimeout(game.loopTimer);openSettings("play")};
$("overlaySettings").onclick=()=>{if(game?.finished)clearTimeout(game.loopTimer);openSettings("play")};
document.addEventListener("keydown",e=>{
 if(!game||$("settingsDialog").open)return;
 if(e.code==="Escape"){e.preventDefault();if(game.finished)exit();else pauseGame();return}
 if(e.code==="F2"){e.preventDefault();retry();return}
 if(e.code==="F3"||e.code==="F4"){e.preventDefault();settings.scrollSpeed=clamp(settings.scrollSpeed+(e.code==="F4"?1:-1),5,40);save("mania-lab-settings",settings);toast("Scroll speed "+settings.scrollSpeed);return}
 const lane=keysFor(game.chart.keys).findIndex(k=>k.includes(e.code));if(lane>=0){e.preventDefault();if(!e.repeat)press(lane,e.code,e)}
});
document.addEventListener("keyup",e=>{if(!game)return;let lane=keysFor(game.chart.keys).findIndex(k=>k.includes(e.code));if(lane>=0){e.preventDefault();release(lane,e.code,e)}});
window.addEventListener("blur",()=>{if(game&&!game.clock.paused&&!game.finished)pauseGame()});
document.addEventListener("visibilitychange",()=>{if(document.hidden&&game&&!game.clock.paused&&!game.finished)pauseGame()});
const pointers=new Map();
$("gameCanvas").onpointerdown=e=>{
 if(!game)return;const r=e.currentTarget.getBoundingClientRect(),k=game.chart.keys,
 lane=layoutStage(r.width,r.height,k,settings).laneAt(e.clientX-r.left);
 pointers.set(e.pointerId,lane);try{e.currentTarget.setPointerCapture(e.pointerId)}catch{}press(lane,"touch"+e.pointerId,e);
};
for(const event of ["pointerup","pointercancel","lostpointercapture"])$("gameCanvas").addEventListener(event,e=>{const lane=pointers.get(e.pointerId);if(lane!==undefined)release(lane,"touch"+e.pointerId,e);pointers.delete(e.pointerId)});

function renderHistory(){const avg=history.length?history.reduce((s,x)=>s+x.acc,0)/history.length:0;const by={};for(const x of history){(by[x.pattern]??=[]).push(x.acc)}const weakest=Object.entries(by).map(([k,a])=>[k,a.reduce((s,x)=>s+x,0)/a.length]).sort((a,b)=>a[1]-b[1])[0];$("stats").innerHTML='<div class="card stat"><span>Attempts</span><strong>'+history.length+'</strong></div><div class="card stat"><span>Mean accuracy</span><strong>'+avg.toFixed(2)+'%</strong></div><div class="card stat"><span>Focus area</span><strong>'+esc(weakest?name(weakest[0]):"—")+'</strong></div>';$("history").innerHTML=history.length?history.map(h=>'<div class="historyRow"><div><b>'+esc(h.title)+'</b><br><span>'+Math.round(h.rate*100)+'% speed · '+h.miss+' misses · '+(h.avg||0).toFixed(1)+' ms mean</span></div><strong>'+h.acc.toFixed(2)+'%</strong></div>').join(""):'<p class="muted">Complete a practice attempt to start tracking progress.</p>'}
$("clearHistory").onclick=()=>{if(confirm("Clear all local practice history?")){history=[];save("mania-lab-history",history);renderHistory()}};
window.addEventListener("resize",()=>{updateStageLayout();updateSettingsPreviewInfo();if(page==="library"){renderPatterns();updateInspector()}else drawAnalysis()});
setChart(makeChart());syncLibraryView();renderPatterns();updateInspector();$("useAudio").disabled=true;




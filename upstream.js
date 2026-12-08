/* Adapted from HecticKiwi/Web-Osu-Mania, MIT, Danny Duong (2024).
   Original revision 6735b28ff131586493d7c407b586f9e862c0e096.
   Browser-local, canonical chart timestamps; one object per long note. */
export const keyModes = [[["Space",null]],[["KeyF",null],["KeyJ",null]],[["KeyF",null],["Space",null],["KeyJ",null]],[["KeyD",null],["KeyF",null],["KeyJ",null],["KeyK",null]],[["KeyD",null],["KeyF",null],["Space",null],["KeyJ",null],["KeyK",null]],[["KeyS",null],["KeyD",null],["KeyF",null],["KeyJ",null],["KeyK",null],["KeyL",null]],[["KeyS",null],["KeyD",null],["KeyF",null],["Space",null],["KeyJ",null],["KeyK",null],["KeyL",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["Space",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyV",null],["KeyN",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyV",null],["Space",null],["KeyN",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyC",null],["KeyV",null],["KeyN",null],["KeyM",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyC",null],["KeyV",null],["Space",null],["KeyN",null],["KeyM",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyX",null],["KeyC",null],["KeyV",null],["KeyN",null],["KeyM",null],["Comma",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyX",null],["KeyC",null],["KeyV",null],["Space",null],["KeyN",null],["KeyM",null],["Comma",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyZ",null],["KeyX",null],["KeyC",null],["KeyV",null],["KeyN",null],["KeyM",null],["Comma",null],["Period",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyZ",null],["KeyX",null],["KeyC",null],["KeyV",null],["Space",null],["KeyN",null],["KeyM",null],["Comma",null],["Period",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]],[["KeyA",null],["KeyS",null],["KeyD",null],["KeyF",null],["KeyG",null],["KeyZ",null],["KeyX",null],["KeyC",null],["KeyV",null],["KeyN",null],["KeyM",null],["Comma",null],["Period",null],["KeyH",null],["KeyJ",null],["KeyK",null],["KeyL",null],["Semicolon",null]]];
export const defaults = {stageAlignment:"center",autoLaneWidth:true,laneWidthAdjustment:0,barHeightScale:1,noteBorder:1.5,receptorOpacity:1,stageOpacity:.82,showStageSides:true,stageHudPosition:.66,laneWidth:76, colorTheme:"classic", receptorLighting:true, reducedMotion:false, showJudgement:true, showKeyLabels:true, stageCombo:true, minimalHud:false, keySounds:false, performanceMode:false,restartOnMiss:false, countIn:2,scrollSpeed:20, audioOffset:0, noteOffset:0, upscroll:false, style:"bars", noteScale:.9, hitPositionOffset:130, showErrorBar:true, show300g:true, showFpsCounter:false, musicVolume:1, sfxVolume:.4, mods:{playbackRate:1,mirror:false,constantSpeed:false,noFail:true,odOverride:-1}, keybinds:{keyModes}, laneSpacing:0};
export function parseOsu(text) {
  const sections = {};
  let part = "";
  for (const line of text.replace(/^\uFEFF/,"").split(/\r?\n/)) {
    const s=line.trim(); if (!s || s.startsWith("//")) continue;
    if (s.startsWith("[") && s.endsWith("]")) {part=s.slice(1,-1); sections[part]=[];}
    else if (part) sections[part].push(s);
  }
  const fields = name => Object.fromEntries((sections[name]||[]).filter(x=>x.includes(":")).map(x=>[x.slice(0,x.indexOf(":")).trim(),x.slice(x.indexOf(":")+1).trim()]));
  const general=fields("General"),metadata=fields("Metadata"),difficulty=fields("Difficulty");
  if (+general.Mode!==3) throw Error("Only mania (Mode 3) charts are supported.");
  const keys=Math.round(+difficulty.CircleSize); if (keys<1||keys>18||!Number.isFinite(keys)) throw Error("Invalid key count.");
  const notes=(sections.HitObjects||[]).map(line=>{
    const p=line.split(","),x=+p[0],t=+p[2],type=+p[3], hold=!!(type&128);
    return {lane:Math.max(0,Math.min(keys-1,Math.floor(x*keys/512))),t,end:hold?+p[5]?.split(":")[0]:t};
  }).filter(n=>Number.isFinite(n.t)&&Number.isFinite(n.end)&&Number.isFinite(n.lane)&&n.end>=n.t).sort((a,b)=>a.t-b.t||a.lane-b.lane);
  if (!notes.length) throw Error("No valid mania notes.");
  const timing=(sections.TimingPoints||[]).map(l=>{const p=l.split(",").map(Number);return {t:p[0],beatLength:p[1],meter:p[2]||4,uninherited:p[6]===1,sv:p[6]===1?1:100/-p[1]};}).filter(p=>Number.isFinite(p.t)&&Number.isFinite(p.beatLength)&&p.beatLength!==0).sort((a,b)=>a.t-b.t);
  return {title:metadata.TitleUnicode||metadata.Title||"Untitled",artist:metadata.ArtistUnicode||metadata.Artist||"Unknown",version:metadata.Version||"",creator:metadata.Creator||"",audio:general.AudioFilename||"",keys,od:Number.isFinite(+difficulty.OverallDifficulty)?+difficulty.OverallDifficulty:5,notes,timing,duration:notes.reduce((max,n)=>Math.max(max,n.end),0)+500};
}
export function beatAt(chart,t) {let b=500;for(const p of chart.timing){if(p.t>t)break;if(p.uninherited&&p.beatLength>0)b=p.beatLength;}return b;}
export function scrollAt(chart,t){let sv=1;for(const p of chart.timing){if(p.t>t)break;sv=p.uninherited?1:p.sv;}return Math.max(.05,Math.min(10,sv));}



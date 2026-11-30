/**
 * Numeric layout conventions adapted from Web-Osu-Mania (MIT, Danny Duong):
 * constants.ts, systems/ui.ts, sprites/tap and sprites/hold. The visual
 * primitives and compositor in ManiaLab are independently drawn.
 */
export const LOGICAL_WIDTH=854;
export const LOGICAL_HEIGHT=480;
export const MAX_TIME_RANGE=11485;
export const LANE_WIDTHS=[56,56,56,56,50,47,42,40,38,35,31,30,29,27,24,22,21,20];
const bound=(n,min,max)=>Math.min(max,Math.max(min,n));
const num=(n,f)=>Number.isFinite(n)?n:f;
// The same angular convention for the first nine modes as the upstream key
// layout; for extended modes alternate directions symmetrically.
const directions=[
 [180],[270,90],[270,180,90],[270,180,0,90],
 [270,315,180,45,90],[270,45,180,0,45,90],
 [270,315,0,180,0,45,90],[270,315,225,180,0,135,45,90],
 [270,315,225,0,180,0,135,45,90]
];
export function arrowAngle(lane,keys,upscroll=false){
 const d=directions[keys-1]?.[lane]??[270,315,225,180,0,135,45,90][lane%8];
 return (upscroll?-d+180:d)*Math.PI/180;
}
export function desiredStageWidth(keys,viewport,settings={}){
 const k=bound(Math.round(keys),1,18),width=num(viewport,1280);
 const logical=LANE_WIDTHS[k-1]+num(settings.laneWidthAdjustment,0);
 const col=settings.autoLaneWidth!==false?bound(logical,12,110)*Math.max(width,1528)/LOGICAL_WIDTH:bound(num(settings.laneWidth,76),24,160);
 return col*k+num(settings.laneSpacing,0)*(k-1);
}
export function layoutStage(w,h,keys,s={}){
 const k=bound(Math.round(keys),1,18),spacing=bound(num(s.laneSpacing,0),0,Math.max(0,w/k-4));
 const laneWidth=Math.max(1,(w-spacing*(k-1))/k),stride=laneWidth+spacing;
 const dir=s.upscroll?1:-1;
 // Deck depth comes from hitPositionOffset (screen pixels), not note size.
 const deck=bound(num(s.hitPositionOffset,130),Math.min(28,h*.35),Math.max(1,h*.44));
 const hit=dir===-1?h-deck:deck,playHeight=h-deck;
 const scale=bound(num(s.noteScale,.9),.35,1.25);
 const barHeight=laneWidth*.4*bound(num(s.barHeightScale,1),.4,1.6);
 const style=s.style||"bars",noteWidth=style==="bars"?laneWidth:laneWidth*scale;
 const noteHeight=style==="bars"?barHeight:noteWidth;
 const holdWidth=style==="bars"?laneWidth:style==="circles"?noteWidth:noteWidth*.6;
 const goalRadius=style==="bars"?Math.min(laneWidth*.36,deck*.27,27):noteWidth/2;
 const goalY=style==="bars"?hit-dir*Math.min(40,deck*.4):hit;
 return {w,h,keys:k,spacing,laneWidth,stride,dir,deck,hit,playHeight,style,noteWidth,noteHeight,holdWidth,goalRadius,goalY,
  laneAt:x=>bound(Math.floor(x/stride),0,k-1),
  // A bar's leading edge (rather than centre) reaches the goal at chart time.
  noteCenter:y=>style==="bars"?y+dir*noteHeight/2:y,
  // The chosen scroll speed is a visual speed per real-time millisecond.
  // Practice tempo changes chart time; inverse scaling expands/compacts
  // note spacing at slower/faster song rates without changing travel speed.
  pixelsPerChartMs:rate=>playHeight/(MAX_TIME_RANGE/bound(num(s.scrollSpeed,20),5,40))/Math.max(.1,num(rate,1))
 };
}

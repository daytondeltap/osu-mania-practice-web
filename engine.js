export const patterns = [
["streams","Streams","Accuracy","Continuous single-note flow","0 1 2 3 1 0 3 2"],
["jumpstreams","Jumpstreams","Chords","Singles mixed with jumps","02 1 3 12 0 2 13 1"],
["handstreams","Handstreams","Chords","Three-note chords mixed with streams","012 3 1 023 2 013 0 2"],
["chordstreams","Chordstreams","Chords","Continuous changing chords","01 23 02 13 03 12"],
["jacks","Jacks","Speed","Repeated taps on the same lane","0 0 0 0 2 2 2 2"],
["chordjacks","Chordjacks","Speed","Repeated chord strikes","01 01 01 23 23 23 02 02"],
["anchors","Anchors","Control","One repeating lane with changing partners","01 02 03 01 03 02"],
["mini-jacks","Mini jacks","Speed","Short doubles within a flow","0 0 1 2 2 3 1 1"],
["trills","Trills","Speed","Alternate two lanes rapidly","0 1 0 1 0 1 0 1"],
["split-trills","Split trills","Speed","Alternation across both hands","0 2 0 2 1 3 1 3"],
["rolls","Rolls","Reading","Sweeping all four fingers","0 1 2 3 0 1 2 3"],
["reverse-rolls","Reverse rolls","Reading","Sweeping in reverse","3 2 1 0 3 2 1 0"],
["stairs","Stairs","Reading","Ascending and descending runs","0 1 2 3 2 1 0 1"],
["zigzags","Zigzags","Reading","Alternating directional changes","0 3 1 2 0 3 2 1"],
["bursts","Bursts","Speed","Fast groups separated by gaps","0 1 2 3 - - 3 2 1 0 - -"],
["jump-trills","Jump trills","Chords","Alternating pairs of chords","01 23 01 23 01 23"],
["split-jumps","Split jumps","Chords","Two-hand jumps","02 13 03 12 02 13"],
["one-hand-jumps","One-hand jumps","Chords","Two fingers on a single hand","01 01 23 23 01 23"],
["chord-rolls","Chord rolls","Chords","Chords move across adjacent lanes","01 12 23 12 01 12"],
["quadjacks","Quadjacks","Speed","All lanes struck in repeated chords","0123 0123 0123 - 0123 0123"],
["jump-brackets","Jump brackets","Control","Repeated chords around single notes","02 1 02 3 13 0 13 2"],
["hand-jacks","Handjacks","Speed","Repeated three-note chords","012 012 123 123 023 023"],
["long-notes","Long notes","Long notes","Hold and release timing","0h - - 2h - - 1h - - 3h - -"],
["ln-inversion","LN inversion","Long notes","Alternate holds and taps","0h 2 3 1 3h 0 1 2"],
["ln-jacks","LN jacks","Long notes","Repeat taps while holding another lane","0h 2 2 2 3h 1 1 1"],
["ln-chords","LN chords","Long notes","Hold multiple lanes at once","0h2h - 1 3 1h3h - 0 2"],
["ln-releases","LN releases","Long notes","Staggered hold releases","0h 1h 2h 3h - - - -"],
["ln-streams","LN streams","Long notes","Alternating sustained notes","0h 2 1h 3 2h 0 3h 1"],
["polyrhythm","Syncopation","Rhythm","Uneven note spacing","0 - 2 1 - 3 0 2 - 1"],
["gallops","Gallops","Rhythm","Repeating short-long rhythm","0 1 - 2 3 - 1 0 - 3 2 -"],
["crosshands","Hand alternation","Control","Alternating left and right hands","0 2 1 3 0 3 1 2"],
["dense","Dense chords","Chords","Dense alternating multi-key chords","012 123 013 023 0123 12"],
["sv","Scroll velocity","Reading","Variable-speed reading","0 1 2 3 0 2 1 3"],
["mixed","Mixed technical","Control","Changing patterns and rhythms","0 02 02 1 3h 0 2 2 01 23 012 3 - 1"]
].map(([id,name,group,desc,seq])=>({id,name,group,desc,seq}));
export function generate(id,bpm=160,keys=4,bars=8,division=4){
 const p=patterns.find(x=>x.id===id)||patterns[0],step=60000/bpm/division,seq=p.seq.split(" "),notes=[],start=1000,holdUntil=Array(keys).fill(-Infinity);
 for(let i=0;i<bars*4*division;i++){const token=seq[i%seq.length],t=start+i*step;if(token==="-")continue;const used=new Set();
 for(const m of token.matchAll(/([0-3])(h?)/g)){const lane=keys<=4?Math.round(+m[1]*(keys-1)/3):(id==="quadjacks"?Math.round(+m[1]*(keys-1)/3):(+m[1]+Math.floor(i/seq.length))%keys);if(used.has(lane))continue;used.add(lane);
 if(holdUntil[lane]>t)continue;
 const end=t+(m[2]?step*(id==="ln-releases"?4+ +m[1]:2.6):0);
 notes.push({lane,t,end});holdUntil[lane]=end;}
 }
 const duration=start+bars*4*60000/bpm+500,timing=[{t:start,beatLength:60000/bpm,meter:4,uninherited:true,sv:1}];
 if(id==="sv")for(let t=start,i=0;t<duration;t+=60000/bpm*2,i++)timing.push({t,beatLength:-100,uninherited:false,sv:[.55,1.5,1,2,.75][i%5]});
 return {title:p.name,artist:"Practice drills",version:bpm+" BPM · "+keys+"K",keys,od:5,notes,timing,duration,pattern:id};
}
export function analyze(chart){
 const notes=chart.notes, rows=[];for(const n of notes){const prev=rows.at(-1);if(prev&&n.t-prev.t<=3){prev.lanes.push(n.lane);prev.notes.push(n);}else rows.push({t:n.t,lanes:[n.lane],notes:[n]});}
 const chunks=[],step=4000;let cursor=0;
 for(let start=Math.floor(notes[0].t/step)*step;start<chart.duration;start+=step){
 while(cursor<rows.length&&rows[cursor].t<start)cursor++;
 let end=cursor;while(end<rows.length&&rows[end].t<start+step)end++;
 const r=rows.slice(cursor,end);if(!r.length)continue;
 const n=r.flatMap(x=>x.notes),ratio=x=>x/Math.max(1,r.length),pairs=r.slice(1).map((x,i)=>[r[i],x]),frac=f=>pairs.filter(([a,b])=>f(a,b)).length/Math.max(1,pairs.length),chords=ratio(r.filter(x=>x.lanes.length>1).length),triples=ratio(r.filter(x=>x.lanes.length>=3).length),holds=n.filter(x=>x.end>x.t).length/Math.max(1,n.length);
 const shared=frac((a,b)=>a.lanes.some(x=>b.lanes.includes(x))),same=frac((a,b)=>a.lanes.join()===b.lanes.join()),single=chords<.25,changes=frac((a,b)=>a.lanes.length===1&&b.lanes.length===1&&Math.abs(a.lanes[0]-b.lanes[0])===1);
 const tags=[];const add=(id,v)=>{if(v)tags.push(id)};
 add("long-notes",holds>.12);add("ln-streams",holds>.12&&single);add("ln-chords",holds>.12&&chords>.3);add("ln-jacks",holds>.12&&shared>.3);add("ln-inversion",holds>.12&&holds<.7);add("ln-releases",holds>.3&&new Set(n.filter(x=>x.end>x.t).map(x=>x.end)).size>2);
 add("jacks",single&&shared>.35);add("mini-jacks",single&&shared>.12&&shared<.6);add("chordjacks",chords>.25&&same>.20);add("anchors",chords>.3&&shared>.55&&same<.7);add("chordstreams",chords>.75);add("jumpstreams",chords>.18&&chords<.8&&triples<.25);add("handstreams",triples>.12&&chords<.9);add("dense",triples>.55);add("streams",single&&r.length>5&&shared<.45);add("rolls",single&&changes>.65);add("stairs",single&&changes>.45);add("reverse-rolls",single&&frac((a,b)=>a.lanes.length===1&&b.lanes.length===1&&b.lanes[0]-a.lanes[0]===-1)>.62);add("zigzags",single&&r.length>5&&r.slice(2).filter((x,i)=>(r[i+1].lanes[0]-r[i].lanes[0])*(x.lanes[0]-r[i+1].lanes[0])<0).length/Math.max(1,r.length-2)>.65);
 const alternating=r.slice(2).filter((x,i)=>x.lanes.join()===r[i].lanes.join()&&x.lanes.join()!==r[i+1].lanes.join()).length/Math.max(1,r.length-2);
 add("trills",single&&alternating>.5);add("jump-trills",chords>.6&&alternating>.5);add("crosshands",single&&frac((a,b)=>(a.lanes[0]<chart.keys/2)!==(b.lanes[0]<chart.keys/2))>.75);
 add("split-trills",tags.includes("trills")&&tags.includes("crosshands"));add("quadjacks",ratio(r.filter(x=>x.lanes.length===chart.keys).length)>.4&&same>.2);add("hand-jacks",triples>.5&&same>.2);
 const jumps=r.filter(x=>x.lanes.length===2);add("split-jumps",jumps.length>=4&&jumps.filter(x=>x.lanes[0]<chart.keys/2&&x.lanes[1]>=chart.keys/2).length/jumps.length>.7);add("one-hand-jumps",jumps.length>=4&&jumps.filter(x=>(x.lanes[0]<chart.keys/2)===(x.lanes[1]<chart.keys/2)).length/jumps.length>.7);
 add("chord-rolls",chords>.5&&shared>.6&&same<.2);add("jump-brackets",chords>.2&&chords<.7&&alternating>.35);
 const deltas=pairs.map(([a,b])=>b.t-a.t),min=Math.min(...deltas),max=Math.max(...deltas);
 add("bursts",r.length>6&&max>min*3.2);add("gallops",r.length>6&&max>min*1.6&&max<min*3.1);add("polyrhythm",r.length>6&&max>min*1.5);
 add("sv",chart.timing.some(p=>p.t>=start&&p.t<start+step&&!p.uninherited&&Math.abs(p.sv-1)>.05));
 if(!tags.length)tags.push("mixed");
 chunks.push({start:Math.max(0,r[0].t-100),end:Math.min(chart.duration,Math.max(...n.map(x=>x.end))+150),tags,nps:n.length/Math.max(.5,(r.at(-1).t-r[0].t)/1000),count:n.length});
 }return chunks;
}
export function isolate(chart,start,end,mode,focusLane=0){const mid=chart.keys/2;return chart.notes.filter(n=>n.t>=start&&n.end<=end).filter(n=>mode==="left"?n.lane<Math.floor(mid):mode==="right"?n.lane>=Math.ceil(mid):mode==="lane"?n.lane===focusLane:mode==="holds"?n.end>n.t:mode==="taps"?n.end===n.t:true);}
export async function unzip(buffer){
 const v=new DataView(buffer),u=new Uint8Array(buffer),files=new Map();let e=-1;
 for(let p=u.length-22;p>=Math.max(0,u.length-65557);p--)if(v.getUint32(p,true)===0x06054b50){e=p;break;}
 if(e<0)throw Error("Invalid OSZ archive.");
 let off=v.getUint32(e+16,true),count=v.getUint16(e+10,true);if(count>15000)throw Error("Archive too large.");
 for(let i=0;i<count;i++){if(v.getUint32(off,true)!==0x02014b50)throw Error("Invalid ZIP entry.");
 const method=v.getUint16(off+10,true),size=v.getUint32(off+20,true),out=v.getUint32(off+24,true),nl=v.getUint16(off+28,true),extra=v.getUint16(off+30,true),comment=v.getUint16(off+32,true),local=v.getUint32(off+42,true),name=new TextDecoder().decode(u.slice(off+46,off+46+nl));
 if(!name.endsWith("/")&&out<=150*1024*1024){const pos=local+30+v.getUint16(local+26,true)+v.getUint16(local+28,true);files.set(name,async()=>{const data=u.slice(pos,pos+size);if(method===0)return data;if(method!==8)throw Error("Unsupported ZIP compression.");const stream=new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"));return new Uint8Array(await new Response(stream).arrayBuffer());});}
 off+=46+nl+extra+comment;
 }return files;
}




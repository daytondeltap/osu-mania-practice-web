import test from "node:test";
import assert from "node:assert/strict";
import {configurePracticeAudio,playPracticeAudio,PlaybackClock,PracticePlayer} from "../player-core.js";
import {BeatGrid} from "../metronome.js";
test("preview, start, retry and resume apply the selected rate and preserve pitch",async()=>{
 const media={defaultPlaybackRate:1,playbackRate:1,preservesPitch:false,currentTime:0,play(){this.started={rate:this.playbackRate,time:this.currentTime};return Promise.resolve()}};
 for(const rate of [.25,.5,.75,1,1.5,2]){
  configurePracticeAudio(media,rate);assert.equal(media.defaultPlaybackRate,rate);assert.equal(media.playbackRate,rate);assert.equal(media.preservesPitch,true);
  await playPracticeAudio(media,rate,12345);assert.deepEqual(media.started,{rate,time:12.345});
  await playPracticeAudio(media,rate,15789);assert.deepEqual(media.started,{rate,time:15.789});
 }
});
test("source audio and note times stay in sync at every selected speed",()=>{
 for(const rate of [.25,.5,.75,1,1.5,2]){
  const clock=new PlaybackClock(2000,rate,0),p=new PracticePlayer([{t:3000,end:3000,lane:0}],4,{rate});
  // One second of source audio takes 1000/rate real milliseconds.
  const wall=1000/rate;
  assert.equal(clock.time(wall),3000);
  p.press(0,clock.time(wall));assert.equal(p.score.accuracy,100);
  assert.equal(p.score.counts[5],1);
  const grid=new BeatGrid({timing:[{t:0,beatLength:500,uninherited:true,meter:4}]},{mode:"chart"},rate);
  assert.equal(grid.bpmAt(3000),120*rate);
 }
});
test("audio drift threshold is rate-aware, including slow practice",()=>{
 const clock=new PlaybackClock(0,.25,0);
 const before=clock.time(100);
 clock.correct(before+10,100); // 40ms real-time drift at .25x
 assert.ok(clock.time(100)>before);
});

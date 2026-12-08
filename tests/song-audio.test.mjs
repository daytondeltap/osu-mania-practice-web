import test from 'node:test';
import assert from 'node:assert/strict';
import {PracticeSong} from '../song-audio.js';

function fakeContext() {
 const ctx = {
  currentTime: 0, destination: {}, nodes: [],
  resume: async () => {},
  decodeAudioData: async () => ({duration: 60}),
  createGain: () => ({gain: {}, connect() {}, disconnect() {}}),
  createBufferSource() {
   const node = {
    rate: 1, connect() {}, disconnect() {},
    playbackRate: {setValueAtTime(rate) { node.rate = rate; }},
    start(at, offset) { node.startedAt = at; node.offset = offset; },
    stop() { node.stopped = true; },
   };
   this.nodes.push(node);
   return node;
  },
 };
 return ctx;
}

test('decoded playback starts at the crop timestamp and progresses at the requested rate', async () => {
 for (const rate of [.25, .5, 1, 1.5, 2]) {
  const ctx = fakeContext();
  const song = new PracticeSong(ctx, {play() {throw new Error('Unexpected media fallback');}}, async () => new ArrayBuffer(1));
  ctx.currentTime = 5;
  await song.playAt(rate, 20000, .8);
  assert.equal(ctx.nodes[0].rate, rate);
  assert.equal(ctx.nodes[0].offset, 20);
  ctx.currentTime = 9;
  assert.equal(song.currentTime, 20 + 4 * rate);
  assert.equal(song.decodedPlaying, true);
  song.pause();
  ctx.currentTime = 10;
  assert.equal(song.currentTime, 20 + 4 * rate);
  assert.equal(ctx.nodes[0].stopped, true);
 }
});

test('live speed changes preserve position and retry reuses the decoded buffer', async () => {
 const ctx = fakeContext();
 let reads = 0;
 const song = new PracticeSong(ctx, {}, async () => {reads++; return new ArrayBuffer(1);});
 await song.playAt(.5, 10000, 1);
 ctx.currentTime = 2;
 song.setRate(1.5);
 assert.equal(song.currentTime, 11);
 assert.equal(ctx.nodes[0].rate, 1.5);
 ctx.currentTime = 4;
 assert.equal(song.currentTime, 14);
 await song.playAt(.5, 10000, 1);
 assert.equal(ctx.nodes[1].offset, 10);
 assert.equal(reads, 1);
});

test('stopping a pending decode prevents obsolete audio from starting', async () => {
 const ctx = fakeContext();
 let resolve;
 const song = new PracticeSong(ctx, {}, () => new Promise(r => {resolve = r;}));
 const playing = song.playAt(.5, 0, 1);
 await Promise.resolve();
 song.pause();
 resolve(new ArrayBuffer(1));
 await playing;
 assert.equal(ctx.nodes.length, 0);
});

test('unsupported decoding falls back to media at the selected source time and tempo', async () => {
 const ctx = fakeContext();
 ctx.decodeAudioData = async () => {throw new Error('Unsupported codec');};
 const media = {paused: true, play() {this.paused = false;}, pause() {this.paused = true;}};
 const song = new PracticeSong(ctx, media, async () => new ArrayBuffer(1));
 await song.playAt(.5, 22000, .3);
 assert.equal(song.usingMedia, true);
 assert.equal(media.currentTime, 22);
 assert.equal(media.playbackRate, .5);
 assert.equal(media.volume, .3);
 assert.equal(song.paused, false);
});

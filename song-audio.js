import {configurePracticeAudio, playPracticeAudio} from "./player-core.js?v=46";

// Position is expressed in original song seconds. AudioContext time is in
// real seconds, so multiplying elapsed time by the source rate is sufficient.
export class PracticeSong {
 constructor(context, media, readAudio) {
  this.context = context;
  this.media = media;
  this.readAudio = readAudio;
  this.rate = 1;
  this.offset = 0;
  this.generation = 0;
  this.usingMedia = false;
 }
 prepare() {
  if (!this.decoded) {
   this.decoded = this.context
    ? Promise.resolve().then(this.readAudio).then(bytes => this.context.decodeAudioData(bytes)).catch(() => null)
    : Promise.resolve(null);
  }
  return this.decoded;
 }
 get playbackRate() { return this.usingMedia ? this.media.playbackRate : this.rate; }
 get paused() { return this.usingMedia ? this.media.paused : !this.source; }
 get ended() { return this.usingMedia ? this.media.ended : !!this.buffer && this.currentTime >= this.buffer.duration; }
 get decodedPlaying() { return !!this.source && !this.ended; }
 get currentTime() {
  if (this.usingMedia) return this.media.currentTime;
  if (!this.source) return this.offset;
  return Math.min(this.buffer.duration, this.offset + (this.context.currentTime - this.anchor) * this.rate);
 }
 setRate(rate) {
  const position = this.currentTime;
  this.rate = Math.max(.25, Math.min(2, Number.isFinite(rate) ? rate : 1));
  if (this.usingMedia) configurePracticeAudio(this.media, this.rate);
  if (this.source) {
   this.offset = position;
   this.anchor = this.context.currentTime;
   this.source.playbackRate.setValueAtTime(this.rate, this.anchor);
  }
 }
 pause() {
  this.generation++;
  this.offset = this.currentTime;
  if (this.source) {
   this.source.stop();
   this.source.disconnect();
   this.gain.disconnect();
   this.source = null;
  }
  if (this.usingMedia) this.media.pause();
 }
 async playAt(rate, chartTime, volume) {
  this.pause();
  this.setRate(rate);
  const request = this.generation;
  this.offset = Math.max(0, chartTime / 1000);
  const resume = this.context?.resume().then(() => true, () => false);
  const [buffer, running] = await Promise.all([this.prepare(), resume]);
  if (request !== this.generation) return;

  if (!buffer || !running) {
   this.usingMedia = true;
   this.media.volume = volume;
   return playPracticeAudio(this.media, this.rate, chartTime);
  }

  this.usingMedia = false;
  this.buffer = buffer;
  this.offset = Math.min(this.offset, buffer.duration);
  this.gain = this.context.createGain();
  this.gain.gain.value = volume;
  this.gain.connect(this.context.destination);
  const source = this.context.createBufferSource();
  source.buffer = buffer;
  this.anchor = this.context.currentTime;
  source.playbackRate.setValueAtTime(this.rate, this.anchor);
  source.connect(this.gain);
  source.start(this.anchor, this.offset);
  this.source = source;
 }
}

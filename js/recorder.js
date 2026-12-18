// Video export: the climb plays by itself, with a little hand doing the tapping.
import { ClimbScene } from './climb.js';
import { musicBox } from './music.js';

export function recordingSupported() {
  return typeof MediaRecorder !== 'undefined' && !!HTMLCanvasElement.prototype.captureStream;
}
function pickMime() {
  const list = ['video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,mp4a', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
  return list.find(m => { try { return MediaRecorder.isTypeSupported(m); } catch { return false; } }) || '';
}

export async function recordCard(card, { width, height, container, onProgress, signal }) {
  const wrap = document.createElement('div'); wrap.style.cssText = 'width:100%;height:100%';
  const canvas = document.createElement('canvas'); canvas.style.cssText = 'width:100%;height:100%;display:block';
  wrap.appendChild(canvas); container.innerHTML = ''; container.appendChild(wrap);
  const scene = new ClimbScene(canvas, { sfx: k => musicBox.sfx(k), onStage: st => { if (st === 'climb') musicBox.play('wewish'); } });
  scene.fixedSize = [width, height]; scene.resize(); scene.maxDt = 0.1;
  scene.setCard(card);
  const tracks = [...canvas.captureStream(30).getVideoTracks()];
  const audio = musicBox.streamDestination();
  if (audio) tracks.push(...audio.getAudioTracks());
  const mime = pickMime();
  let rec;
  try { rec = new MediaRecorder(new MediaStream(tracks), mime ? { mimeType: mime, videoBitsPerSecond: 8_000_000 } : undefined); }
  catch (e) { rec = new MediaRecorder(new MediaStream(tracks)); }
  const chunks = [];
  rec.ondataavailable = e => { if (e.data && e.data.size) chunks.push(e.data); };
  const stopped = new Promise(r => { rec.onstop = r; });
  await new Promise(r => setTimeout(r, 300));
  try { rec.start(250); } catch (e) { scene.dispose(); throw e; }
  const s0 = scene.time, tail = 3, cap = 120;
  let doneAt = null, total = 70, cancelled = false;
  scene.autoplay();
  await new Promise(resolve => {
    const iv = setInterval(() => {
      const el = scene.time - s0;
      if (scene.done && doneAt == null) { doneAt = el; total = el + tail; }
      onProgress && onProgress(Math.min(1, el / total));
      if (signal && signal.aborted) cancelled = true;
      if ((doneAt != null && el >= total) || el >= cap || cancelled) { clearInterval(iv); resolve(); }
    }, 40);
  });
  rec.stop(); musicBox.stop();
  await stopped;
  scene.dispose();
  if (cancelled) return null;
  const type = (rec.mimeType || mime || 'video/webm').split(';')[0];
  return { blob: new Blob(chunks, { type }), ext: type.includes('mp4') ? 'mp4' : 'webm' };
}

// The card as your friend sees it: full screen, tap to climb.
import { ClimbScene } from './climb.js';
import { musicBox } from './music.js';

export function bindInput(scene, el) {
  const skip = e => e.target.closest && e.target.closest('button, a, input, textarea');
  el.addEventListener('pointerdown', e => {
    if (skip(e)) return;
    musicBox.ensure(); scene.pointerDown(e.clientX, e.clientY);
    try { el.setPointerCapture(e.pointerId); } catch { }
    e.preventDefault();
  });
  el.addEventListener('pointermove', e => { if (!skip(e)) scene.pointerMove(e.clientX, e.clientY); });
  el.addEventListener('pointerup', e => { if (!skip(e)) scene.pointerUp(e.clientX, e.clientY); });
  el.addEventListener('pointercancel', () => scene.pointerUp());
  el.style.touchAction = 'none';
}
export function makeScene(canvas, extra = {}) {
  return new ClimbScene(canvas, {
    sfx: k => musicBox.sfx(k),
    onStage: st => { if (st === 'climb') musicBox.play('wewish'); extra.onStage && extra.onStage(st); },
  });
}
export function soundButton(container) {
  const b = document.createElement('button'); b.className = 'snd'; b.title = 'Music on/off';
  let muted = false; const sync = () => { b.textContent = muted ? '🔇' : '🎵'; b.classList.toggle('off', muted); };
  b.addEventListener('pointerdown', e => e.stopPropagation());
  b.addEventListener('click', e => { e.stopPropagation(); muted = !muted; musicBox.ensure(); musicBox.setMuted(muted); sync(); });
  sync(); container.appendChild(b); return b;
}

export async function mountViewer(card) {
  const root = document.createElement('div');
  root.className = 'viewer';
  root.innerHTML = `<div class="gl"><canvas></canvas></div>
    <div class="bar"><button class="btn" data-act="replay">↺ Climb again</button><a class="btn primary" href="./">🧗 Make your own</a></div>`;
  document.body.appendChild(root);
  const bar = root.querySelector('.bar');
  const scene = makeScene(root.querySelector('canvas'), { onStage: st => bar.classList.toggle('show', st === 'top') });
  scene.setCard(card);
  bindInput(scene, root.querySelector('.gl'));
  soundButton(root);
  bar.addEventListener('click', e => { if (e.target.closest('[data-act=replay]')) { musicBox.stop(); scene.reset(); bar.classList.remove('show'); } });
  window.__scene = scene;
  return scene;
}
export function escapeHTML(s) { return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

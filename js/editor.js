// Card maker: one page. Left: set the route. Right: the real wall, climbable.
import { defaultCard, normalizeCard, encodeCard, TOPS, HATS, SKINS, MIN_NOTES, MAX_NOTES } from './data.js';
import { ROUTES } from './wall.js';
import { musicBox } from './music.js';
import { bindInput, makeScene, soundButton, escapeHTML } from './viewer.js';
import { recordCard, recordingSupported } from './recorder.js';

const DRAFT_KEY = 'climb-card-draft-v1';
const KOFI = 'https://ko-fi.com/shayenwishyouamagicday';
const IDEAS = ['Remember our first V3 together? 💪', 'Thanks for every spot and every catch', 'Coffee after session, always ☕', 'Next year: our first outdoor trip!', 'You always find the beta', 'Here\'s to more sends in 2027 🎉'];

export async function startEditor(app) {
  let card = loadDraft() || defaultCard();
  app.innerHTML = `
  <div class="cx">
    <header class="top">
      <div class="brand"><span class="logo">🧗</span><b>Top Out for Christmas</b><span class="sub">a Christmas card they get to climb</span></div>
      <button class="btn ghost small" data-act="new">↺ Start over</button>
    </header>
    <main class="cx-main">
      <aside class="panel" id="panel"></aside>
      <section class="stage"><div class="wall" id="wall"><canvas></canvas>
        <button class="btn small restart" data-act="restart">↺ Restart preview</button></div></section>
    </main>
  </div>`;
  const $ = s => app.querySelector(s);
  const scene = makeScene($('#wall canvas'));
  scene.setCard(card);
  bindInput(scene, $('#wall'));
  soundButton($('#wall'));
  window.__scene = scene;
  const restart = () => { musicBox.stop(); scene.reset(); };

  let tm = null;
  const changed = () => { save(); clearTimeout(tm); tm = setTimeout(() => scene.setCard(card), 150); };
  function save() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(card)); } catch { } }
  const swatches = (attr, obj, cur) => `<div class="swatches">${Object.entries(obj).map(([k, c]) => `<button class="sw ${k === cur ? 'on' : ''}" data-${attr}="${k}" style="--c:${c}" title="${k}"></button>`).join('')}</div>`;

  function render() {
    const P = $('#panel');
    P.innerHTML = `
      <section class="sec"><h3><i style="--c:#ff5fa2"></i>Who's it for?</h3>
        <div class="two">
          <label class="field"><span>To <em>*</em></span><input data-f="to" maxlength="24" placeholder="Their name" value="${attr(card.to)}"></label>
          <label class="field"><span>From</span><input data-f="from" maxlength="24" placeholder="Your name" value="${attr(card.from)}"></label>
        </div>
      </section>
      <section class="sec"><h3><i style="--c:#18a89b"></i>Their climber</h3>
        <h4>Top</h4>${swatches('top', TOPS, card.top)}
        <h4>Beanie</h4>${swatches('hat', HATS, card.hat)}
        <h4>Skin</h4>${swatches('skin', SKINS, card.skin)}
      </section>
      <section class="sec"><h3><i style="--c:#f6b931"></i>Name the routes <small>three colours, easy to hard</small></h3>
        ${ROUTES.map((R, i) => `<label class="field route-f"><span><b class="rt" style="--c:${R.col}">${R.grade}</b> ${R.id[0].toUpperCase() + R.id.slice(1)} route</span><input data-route="${i}" maxlength="28" value="${attr(card.routes[i])}"></label>`).join('')}
      </section>
      <section class="sec"><h3><i style="--c:#7a4fd6"></i>Notes on the holds <small>they pop out of ornaments on the way up</small></h3>
        <div class="notes">${card.notes.map((n, i) => `<div class="note-row"><span class="dot" style="--c:${['#e8433a', '#f6b931', '#3b7ae0', '#9bd14a', '#f26aa3', '#7a4fd6'][i]}"></span>
          <input data-note="${i}" maxlength="70" placeholder="${attr(IDEAS[i % IDEAS.length])}" value="${attr(n)}">
          ${card.notes.length > MIN_NOTES ? `<button class="x" data-rm="${i}" title="Remove">✕</button>` : ''}</div>`).join('')}</div>
        ${card.notes.length < MAX_NOTES ? '<button class="btn small" data-act="addnote">＋ Add a note</button>' : ''}
      </section>
      <section class="sec"><h3><i style="--c:#e8433a"></i>At the top <small>shows when they grab the star</small></h3>
        <label class="field"><span>Your Christmas message <em>*</em></span><textarea data-f="msg" rows="4" maxlength="260">${escapeHTML(card.msg)}</textarea></label>
      </section>
      <section class="sec send"><h3><i style="--c:#3b7ae0"></i>Send it</h3>
        <button class="btn primary wide" data-act="link">🔗 Copy share link</button>
        <div class="linkbox hidden" id="linkbox"><input readonly id="linkInput"><a class="btn small" id="linkOpen" target="_blank" rel="noopener">Open</a></div>
        <div class="vid-row"><div class="chips"><button class="chip on" data-asp="portrait">9:16</button><button class="chip" data-asp="landscape">16:9</button></div>
          <button class="btn" data-act="video">🎬 Export video</button></div>
        <p class="note">The video climbs the pink route by itself: the chalk bag, every note and the top out.</p>
        <a class="btn kofi wide" href="${KOFI}" target="_blank" rel="noopener">☕ Buy me a coffee</a>
      </section>`;
  }
  render();
  const P = $('#panel');
  P.addEventListener('input', e => {
    const d = e.target.dataset;
    if (d.f) card[d.f] = e.target.value; else if (d.note != null) card.notes[+d.note] = e.target.value; else if (d.route != null) card.routes[+d.route] = e.target.value; else return;
    changed();
  });
  P.addEventListener('click', e => {
    const b = e.target.closest('button'); if (!b) return; const d = b.dataset;
    if (d.top) { card.top = d.top; mark(b); changed(); }
    else if (d.hat) { card.hat = d.hat; mark(b); changed(); }
    else if (d.skin) { card.skin = d.skin; mark(b); changed(); }
    else if (d.rm != null) { card.notes.splice(+d.rm, 1); render(); changed(); }
    else if (d.act === 'addnote') { card.notes.push(''); render(); changed(); P.querySelector(`[data-note="${card.notes.length - 1}"]`)?.focus(); }
    else if (d.asp) mark(b);
    else if (d.act === 'link') shareLink();
    else if (d.act === 'video') exportVideo(P.querySelector('[data-asp].on')?.dataset.asp || 'portrait');
  });
  function mark(b) { b.parentElement.querySelectorAll('.on').forEach(x => x.classList.remove('on')); b.classList.add('on'); }
  app.addEventListener('click', e => {
    const a = e.target.closest('[data-act]')?.dataset.act;
    if (a === 'restart') restart();
    if (a === 'new') confirmNew();
  });

  function check() {
    if (!card.to.trim()) { toast('✏️ Write who the card is for first'); P.querySelector('[data-f=to]').focus(); return false; }
    if (!card.msg.trim()) { toast('✏️ Write your message for the top'); P.querySelector('[data-f=msg]').focus(); return false; }
    return true;
  }
  async function shareLink() {
    if (!check()) return;
    const url = location.origin + location.pathname + '#c=' + await encodeCard(normalizeCard(card));
    $('#linkbox').classList.remove('hidden'); $('#linkInput').value = url; $('#linkOpen').href = url;
    try { await navigator.clipboard.writeText(url); toast('🔗 Link copied — send it to ' + card.to + '!'); }
    catch { $('#linkInput').select(); toast('Select the link and copy it'); }
  }
  async function exportVideo(asp) {
    if (!check()) return;
    if (!recordingSupported()) { toast('This browser can\'t record video — try the latest Chrome, Edge or Safari'); return; }
    const [w, h] = { portrait: [720, 1280], landscape: [1280, 720] }[asp];
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal"><h2>🎬 Recording…</h2><p>Stay on this page until it finishes — the whole climb takes about a minute.</p>
      <div class="rec-stage" style="aspect-ratio:${w}/${h};width:${h > w ? 'min(100%,240px)' : '100%'}"></div>
      <div class="progress"><i></i></div><div class="actions"><button class="btn" data-m="close">Cancel</button></div></div>`;
    document.body.appendChild(bg);
    const ctrl = new AbortController();
    bg.addEventListener('click', e => { if (e.target.closest('[data-m=close]')) { ctrl.abort(); bg.remove(); } });
    musicBox.stop(); scene.pause();
    let res = null;
    try {
      res = await recordCard(normalizeCard(card), { width: w, height: h, container: bg.querySelector('.rec-stage'), signal: ctrl.signal, onProgress: p => { const i = bg.querySelector('.progress i'); if (i) i.style.width = (p * 100).toFixed(1) + '%'; } });
    } catch (err) {
      console.error(err); scene.resume();
      if (bg.isConnected) {
        bg.querySelector('h2').textContent = '😕 The video could not be recorded';
        bg.querySelector('p').textContent = 'Please try the latest Chrome, Edge or Safari on a computer, and keep this tab open while it records. (' + (err && err.message || err) + ')';
        bg.querySelector('.progress')?.remove(); bg.querySelector('.actions').innerHTML = '<button class="btn" data-m="close">Close</button>';
      }
      return;
    }
    scene.resume();
    if (!res || !bg.isConnected) return;
    const url = URL.createObjectURL(res.blob);
    const name = `Climbing card for ${card.to.replace(/[^\p{L}\p{N} _-]/gu, '')}.${res.ext}`;
    bg.querySelector('h2').textContent = '✅ Your video is downloading!';
    bg.querySelector('p').textContent = 'It was saved to your Downloads folder. If it didn\'t start, use the button below.' + (res.ext === 'mp4' ? '' : ' (This browser saves WebM — the latest Chrome or Safari saves MP4.)');
    bg.querySelector('.rec-stage').innerHTML = `<video src="${url}" controls playsinline autoplay loop muted></video>`;
    bg.querySelector('.progress')?.remove();
    bg.querySelector('.actions').innerHTML = `<button class="btn" data-m="close">Close</button><a class="btn primary" href="${url}" download="${attr(name)}">⬇ Download again</a>`;
    const a = document.createElement('a'); a.href = url; a.download = name; a.style.display = 'none';
    document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 1000);
  }
  function confirmNew() {
    const bg = document.createElement('div'); bg.className = 'modal-bg';
    bg.innerHTML = `<div class="modal"><h2>Start a new card?</h2><p>Your current card will be replaced.</p><div class="actions"><button class="btn" data-m="close">Keep editing</button><button class="btn primary" data-m="ok">Start over</button></div></div>`;
    document.body.appendChild(bg);
    bg.addEventListener('click', e => {
      const a = e.target.closest('[data-m]')?.dataset.m; if (!a) return; bg.remove();
      if (a === 'ok') { card = defaultCard(); save(); render(); scene.setCard(card); restart(); P.scrollTop = 0; P.querySelector('[data-f=to]').focus(); toast('✨ A fresh card — start with who it\'s for!'); }
    });
  }
}

function attr(s) { return String(s ?? '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
function loadDraft() { try { const s = JSON.parse(localStorage.getItem(DRAFT_KEY)); return s ? normalizeCard(s) : null; } catch { return null; } }
export function toast(msg) {
  document.querySelectorAll('.toast').forEach(t => t.remove());
  const t = document.createElement('div'); t.className = 'toast'; t.textContent = msg; document.body.appendChild(t);
  setTimeout(() => t.remove(), 2400);
}

import { decodeCard } from './data.js';
import { mountViewer } from './viewer.js';
import { startEditor } from './editor.js';

const hideBoot = () => { const b = document.getElementById('boot'); if (b) { b.classList.add('done'); setTimeout(() => b.remove(), 600); } };
async function fontsReady() {
  if (!document.fonts) return;
  await Promise.race([Promise.all(['800 40px Rubik', '600 20px Rubik', '30px "Permanent Marker"'].map(f => document.fonts.load(f).catch(() => { }))), new Promise(r => setTimeout(r, 2500))]);
}
async function boot() {
  await fontsReady();
  const m = location.hash.match(/#c=([\w-]+)/);
  if (m) {
    try { await mountViewer(await decodeCard(m[1])); }
    catch (e) { console.error(e); document.getElementById('app').innerHTML = '<div class="broken"><p>This card link looks incomplete.<br>Ask the sender to copy the link again.</p><a class="btn primary" href="./">Make a card</a></div>'; }
  } else await startEditor(document.getElementById('app'));
  hideBoot();
}
window.addEventListener('hashchange', () => location.reload());
boot();

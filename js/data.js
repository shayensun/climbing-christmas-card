// Card data for "Top Out for Christmas": who it's for, the climber's look, the route and the notes on the holds.

export const TOPS = { red: '#e8433a', teal: '#18a89b', purple: '#7a4fd6', yellow: '#f6b931', pink: '#f26aa3', navy: '#27407a' };
export const HATS = { red: '#e8433a', green: '#2c9a5a', white: '#f4f1ea', yellow: '#f6b931', blue: '#3b7ae0', pink: '#f26aa3' };
export const SKINS = { s1: '#f7d4bc', s2: '#e8b48f', s3: '#c4865e', s4: '#8d5a3b' };
export const GRADES = ['V0', 'V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9', 'V10'];
export const MIN_NOTES = 3, MAX_NOTES = 6;

export function defaultCard() {
  return {
    v: 1,
    to: '', from: '',
    top: 'red', hat: 'green', skin: 's1',
    routes: ['Jingle Crimps', 'Candy Cane Arête', 'Mistletoe Mantle'],
    notes: [
      'Remember our first V3 together? 💪',
      'Thanks for every spot and every catch',
      'Coffee after session, always ☕',
      'Next year: our first outdoor trip!',
    ],
    msg: 'Merry Christmas! You make every wall feel easier. Let\'s keep sending it together next year.',
  };
}

export function normalizeCard(c) {
  const d = defaultCard();
  if (!c || typeof c !== 'object') return d;
  const s = (v, n, def) => typeof v === 'string' ? v.slice(0, n) : def;
  const out = {
    v: 1,
    to: s(c.to, 24, ''), from: s(c.from, 24, ''),
    top: TOPS[c.top] ? c.top : d.top, hat: HATS[c.hat] ? c.hat : d.hat, skin: SKINS[c.skin] ? c.skin : d.skin,
    routes: [0, 1, 2].map(i => s(Array.isArray(c.routes) ? c.routes[i] : (i === 0 ? c.route : undefined), 28, d.routes[i]) || d.routes[i]),
    notes: Array.isArray(c.notes) ? c.notes.slice(0, MAX_NOTES).map(n => s(n, 70, '')) : d.notes,
    msg: s(c.msg, 260, d.msg),
  };
  while (out.notes.length < MIN_NOTES) out.notes.push('');
  return out;
}

function b64urlEncode(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64urlDecode(str) {
  str = str.replace(/-/g, '+').replace(/_/g, '/');
  while (str.length % 4) str += '=';
  const bin = atob(str); const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
async function streamBytes(bytes, stream) {
  const res = new Response(new Blob([bytes]).stream().pipeThrough(stream));
  return new Uint8Array(await res.arrayBuffer());
}

export async function encodeCard(card) {
  const json = new TextEncoder().encode(JSON.stringify(card));
  if (typeof CompressionStream !== 'undefined') {
    return 'z' + b64urlEncode(await streamBytes(json, new CompressionStream('deflate-raw')));
  }
  return 'j' + b64urlEncode(json);
}
export async function decodeCard(str) {
  const kind = str[0]; const bytes = b64urlDecode(str.slice(1));
  const raw = kind === 'z' ? await streamBytes(bytes, new DecompressionStream('deflate-raw')) : bytes;
  return normalizeCard(JSON.parse(new TextDecoder().decode(raw)));
}

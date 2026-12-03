// Share links: the whole preset travels inside the link (#p=…), compressed. No server involved.
// Format: "z" + base64url(deflate-raw(JSON)), or "j" + base64url(JSON) where CompressionStream is missing.
// Uploaded background files can't fit in a link, so they are left out (Export still includes them).
import { SCHEMA } from './state.js';

export async function presetToLink(preset, base) {
  const p = JSON.parse(JSON.stringify(preset));
  delete p.id;
  p.layers.forEach((l) => delete l.id);
  const droppedFile = p.bg.source === 'local';
  if (droppedFile) p.bg.source = 'none';
  delete p.bg.mediaId;
  delete p.bg.mediaName;
  delete p.bg.embedded;
  const code = await pack(JSON.stringify({ app: 'coffeeless', version: SCHEMA, preset: p }));
  return { url: `${base}#p=${code}`, droppedFile };
}

// Finds the code in a full link, a "#p=…" fragment or the bare code. null if there is none.
export function shareCodeFrom(text) {
  const t = (text || '').trim();
  const m = /[#?&]p=([A-Za-z0-9_-]+)/.exec(t) || /^([zj][A-Za-z0-9_-]{8,})$/.exec(t);
  return m ? m[1] : null;
}

// Returns the export-style object ({ app, version, preset }); pass it to importPreset().
export async function presetFromCode(code) {
  try {
    return JSON.parse(await unpack(code));
  } catch (e) {
    throw new Error(e.userMessage ? e.message : 'The link is incomplete or damaged');
  }
}

async function pack(text) {
  const bytes = new TextEncoder().encode(text);
  if (typeof CompressionStream !== 'function') return 'j' + toB64url(bytes);
  const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream('deflate-raw'));
  return 'z' + toB64url(new Uint8Array(await new Response(stream).arrayBuffer()));
}

async function unpack(code) {
  const bytes = fromB64url(code.slice(1));
  if (code[0] === 'j') return new TextDecoder().decode(bytes);
  if (code[0] !== 'z') throw new Error('unknown format');
  if (typeof DecompressionStream !== 'function')
    throw Object.assign(new Error('This browser is too old to open share links'), { userMessage: true });
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Response(stream).text();
}

function toB64url(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromB64url(s) {
  const b = atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

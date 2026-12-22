import { supabase } from './supabase.js';

const toHex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const toBase64Url = (bytes) =>
  btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function sha256Hex(text) {
  return toHex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

function check({ data, error }) {
  if (error) throw error;
  return data;
}

// --- API-Tokens -------------------------------------------------------------

export async function listTokens() {
  return check(await supabase
    .from('api_tokens')
    .select('id, name, created_at, last_used_at')
    .order('created_at', { ascending: false }));
}

/** Erzeugt einen Token; nur der Hash wird gespeichert. Klartext wird einmalig zurückgegeben. */
export async function createToken(name) {
  const token = 'sbt_' + toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
  check(await supabase.from('api_tokens').insert({ name, token_hash: await sha256Hex(token) }));
  return token;
}

export async function deleteToken(id) {
  check(await supabase.from('api_tokens').delete().eq('id', id));
}

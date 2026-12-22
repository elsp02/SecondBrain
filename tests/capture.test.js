import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCaptureHandler, hashToken, extractContent, extractToken } from '../api/_lib/capture.js';

const TOKEN = 'sbt_testtoken123';

function fakeDb({ failInsert = false } = {}) {
  const calls = { inserts: [], updates: [] };
  const db = {
    calls,
    from(table) {
      const q = { table, filters: {} };
      q.select = () => q;
      q.eq = (col, val) => { q.filters[col] = val; return q; };
      q.maybeSingle = async () => {
        const ok = table === 'api_tokens' && q.filters.token_hash === hashToken(TOKEN);
        return { data: ok ? { id: 't1', user_id: 'u1' } : null, error: null };
      };
      q.insert = (row) => { calls.inserts.push({ table, row }); return q; };
      q.single = async () => failInsert
        ? { data: null, error: { message: 'boom' } }
        : { data: { id: 'n1' }, error: null };
      q.update = (row) => {
        calls.updates.push({ table, row });
        return { eq: async () => ({ error: null }) };
      };
      return q;
    },
  };
  return db;
}

function fakeRes() {
  const res = { statusCode: 0, headers: {}, body: undefined };
  res.status = (c) => { res.statusCode = c; return res; };
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.json = (b) => { res.body = b; return res; };
  res.send = (b) => { res.body = b; return res; };
  return res;
}

async function call(db, { method = 'POST', auth = `Bearer ${TOKEN}`, body = { content: 'Hallo Welt' }, query = {} } = {}) {
  const res = fakeRes();
  await createCaptureHandler(db)({ method, headers: auth ? { authorization: auth } : {}, body, query }, res);
  return res;
}

test('201 und Notiz im Posteingang bei gültigem Token', async () => {
  const db = fakeDb();
  const res = await call(db);
  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body, { ok: true, id: 'n1', message: 'Notiz gespeichert.' });
  assert.deepEqual(db.calls.inserts[0], { table: 'notes', row: { user_id: 'u1', content: 'Hallo Welt', source: 'siri' } });
  assert.equal(db.calls.updates[0].table, 'api_tokens');
});

test('401 ohne oder mit falschem Token', async () => {
  assert.equal((await call(fakeDb(), { auth: null })).statusCode, 401);
  assert.equal((await call(fakeDb(), { auth: 'Bearer falsch' })).statusCode, 401);
  assert.equal((await call(fakeDb(), { auth: TOKEN })).statusCode, 201); // ohne „Bearer“ toleriert
});

test('400 bei leerem Inhalt, 413 bei zu langem', async () => {
  assert.equal((await call(fakeDb(), { body: { content: '   ' } })).statusCode, 400);
  assert.equal((await call(fakeDb(), { body: { content: 'x'.repeat(20001) } })).statusCode, 413);
});

test('405 bei GET, 500 ohne Konfiguration, 500 bei DB-Fehler', async () => {
  assert.equal((await call(fakeDb(), { method: 'GET' })).statusCode, 405);
  assert.equal((await call(null)).statusCode, 500);
  assert.equal((await call(fakeDb({ failInsert: true }))).statusCode, 500);
});

test('format=text liefert nur die Nachricht', async () => {
  const res = await call(fakeDb(), { query: { format: 'text' } });
  assert.equal(res.body, 'Notiz gespeichert.');
  assert.match(res.headers['content-type'], /text\/plain/);
});

test('extractContent akzeptiert JSON, text-Feld und Plain Text', () => {
  assert.equal(extractContent({ content: ' a ' }), 'a');
  assert.equal(extractContent({ text: 'b' }), 'b');
  assert.equal(extractContent('{"content":"c"}'), 'c');
  assert.equal(extractContent('nur Text'), 'nur Text');
  assert.equal(extractContent(undefined), '');
});

test('Browser-Hash (WebCrypto) == Server-Hash', async () => {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(TOKEN));
  const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  assert.equal(hex, hashToken(TOKEN));
});

test('extractToken toleriert Formatfehler', () => {
  for (const h of [`Bearer ${TOKEN}`, `bearer  ${TOKEN} `, TOKEN, `Bearer: ${TOKEN}`, `Bearer „${TOKEN}“`, `"${TOKEN}"`, `Bearer ${TOKEN}\n`,
    `Bearer${TOKEN}`, `Baerer ${TOKEN}`, `Baerer${TOKEN}`, `Bearer\u00A0${TOKEN}`, `Bearer \u200B${TOKEN}`]) {
    assert.equal(extractToken(h), TOKEN, h);
  }
  assert.equal(extractToken(''), null);
  assert.equal(extractToken('Bearer '), null);
  assert.equal(extractToken(undefined), null);
});

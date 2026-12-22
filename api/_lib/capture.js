import { createHash } from 'node:crypto';

export const MAX_CONTENT_LENGTH = 20000;
export const TOKEN_PREFIX = 'sbt_';

export function hashToken(token) {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

/**
 * Liest den Token aus dem Authorization-Header. Tolerant gegenüber Eingabefehlern
 * im Kurzbefehl: „Bearer“ optional (auch ohne Leerzeichen oder vertippt),
 * Anführungszeichen und Leerraum werden entfernt.
 */
export function extractToken(header) {
  if (typeof header !== 'string') return null;
  let token = header
    .replace(/[\s\u200B-\u200D\uFEFF]+/g, '')
    .replace(/^["'„“”]+|["'„“”]+$/g, '');
  // Unsere Tokens beginnen immer mit „sbt_“: alles davor (Bearer, Tippfehler) ignorieren.
  const start = token.indexOf(TOKEN_PREFIX);
  if (start > 0) token = token.slice(start);
  else if (start < 0) token = token.replace(/^bearer:?/i, '');
  token = token.replace(/["'„“”]+$/g, '');
  return token || null;
}

/** Extrahiert den Notiztext aus JSON ({content} oder {text}) oder Plain-Text-Body. */
export function extractContent(body) {
  if (body == null) return '';
  if (typeof body === 'string') {
    const s = body.trim();
    if (s.startsWith('{')) {
      try { return extractContent(JSON.parse(s)); } catch { /* als Text behandeln */ }
    }
    return s;
  }
  if (Buffer.isBuffer(body)) return extractContent(body.toString('utf8'));
  if (typeof body === 'object') {
    const v = body.content ?? body.text ?? '';
    return typeof v === 'string' ? v.trim() : String(v).trim();
  }
  return '';
}

/**
 * Erzeugt den Request-Handler. `db` ist ein Supabase-Client mit Service-Role-Key.
 * Antwort: JSON {ok, message, id?} oder mit ?format=text nur die Nachricht als Text
 * (praktisch für „Text sprechen“ im Kurzbefehl).
 */
export function createCaptureHandler(db) {
  return async function handler(req, res) {
    const asText = (req.query?.format ?? '') === 'text';
    const reply = (status, payload) => {
      res.status(status);
      if (asText) {
        res.setHeader('Content-Type', 'text/plain; charset=utf-8');
        return res.send(payload.message);
      }
      return res.json(payload);
    };

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return reply(405, { ok: false, message: 'Nur POST ist erlaubt.' });
    }
    if (!db) return reply(500, { ok: false, message: 'Server ist nicht konfiguriert.' });

    const rawToken = extractToken(req.headers?.authorization);
    if (!rawToken) return reply(401, { ok: false, message: 'Nicht autorisiert: kein Token gesendet.' });

    const { data: token, error: tokenError } = await db
      .from('api_tokens')
      .select('id, user_id')
      .eq('token_hash', hashToken(rawToken))
      .maybeSingle();
    if (tokenError) {
      console.error('token lookup failed', tokenError);
      return reply(500, { ok: false, message: 'Serverfehler. Bitte später erneut versuchen.' });
    }
    if (!token) {
      // Echo nur dessen, was der Client selbst gesendet hat – hilft bei der Einrichtung des Kurzbefehls.
      const hint = `${rawToken.length} Zeichen, beginnt mit ${rawToken.slice(0, 8)}, endet mit ${rawToken.slice(-3)}`;
      return reply(401, { ok: false, message: `Nicht autorisiert: Token unbekannt (${hint}).` });
    }

    const content = extractContent(req.body);
    if (!content) return reply(400, { ok: false, message: 'Die Notiz ist leer.' });
    if (content.length > MAX_CONTENT_LENGTH) {
      return reply(413, { ok: false, message: 'Die Notiz ist zu lang.' });
    }

    const { data: note, error: insertError } = await db
      .from('notes')
      .insert({ user_id: token.user_id, content, source: 'siri' })
      .select('id')
      .single();
    if (insertError) {
      console.error('note insert failed', insertError);
      return reply(500, { ok: false, message: 'Die Notiz konnte nicht gespeichert werden.' });
    }

    const { error: touchError } = await db
      .from('api_tokens')
      .update({ last_used_at: new Date().toISOString() })
      .eq('id', token.id);
    if (touchError) console.warn('last_used_at update failed', touchError);

    return reply(201, { ok: true, id: note.id, message: 'Notiz gespeichert.' });
  };
}

import { supabase } from './supabase.js';
import { listTokens, createToken, deleteToken } from './data.js';

const $ = (sel) => document.querySelector(sel);
const loginView = $('#login');
const appView = $('#app');

function show(session) {
  loginView.hidden = !!session;
  appView.hidden = !session;
  if (session) {
    $('#user-email').textContent = session.user.email;
    renderTokens();
  }
}

// --- Login ------------------------------------------------------------------
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.currentTarget;
  $('#login-error').textContent = '';
  form.querySelector('button').disabled = true;
  const { error } = await supabase.auth.signInWithPassword({
    email: form.email.value.trim(),
    password: form.password.value,
  });
  form.querySelector('button').disabled = false;
  if (error) $('#login-error').textContent = 'Anmeldung fehlgeschlagen.';
});

$('#logout').addEventListener('click', () => supabase.auth.signOut());

// --- Tokens -----------------------------------------------------------------
const fmt = (iso) => (iso ? new Date(iso).toLocaleString('de-DE') : '–');

async function renderTokens() {
  const list = $('#token-list');
  try {
    const tokens = await listTokens();
    list.replaceChildren(...tokens.map((t) => {
      const li = document.createElement('li');
      li.textContent = `${t.name} · erstellt ${fmt(t.created_at)} · zuletzt genutzt ${fmt(t.last_used_at)} `;
      const btn = document.createElement('button');
      btn.textContent = 'Widerrufen';
      btn.addEventListener('click', async () => {
        if (!confirm(`Token „${t.name}“ widerrufen? Kurzbefehle damit funktionieren dann nicht mehr.`)) return;
        await deleteToken(t.id);
        renderTokens();
      });
      li.append(btn);
      return li;
    }));
    if (!tokens.length) list.innerHTML = '<li>Noch keine Tokens.</li>';
  } catch (err) {
    list.innerHTML = '<li>Tokens konnten nicht geladen werden.</li>';
    console.error(err);
  }
}

$('#token-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = e.currentTarget.name.value.trim() || 'iPhone Kurzbefehl';
  try {
    const token = await createToken(name);
    $('#new-token').hidden = false;
    $('#new-token-value').value = token;
    $('#capture-url').textContent = `${location.origin}/api/capture?format=text`;
    e.currentTarget.reset();
    renderTokens();
  } catch (err) {
    alert('Token konnte nicht erstellt werden.');
    console.error(err);
  }
});

$('#copy-token').addEventListener('click', async () => {
  await navigator.clipboard.writeText($('#new-token-value').value);
  $('#copy-token').textContent = 'Kopiert ✓';
});

// --- Start ------------------------------------------------------------------
supabase.auth.onAuthStateChange((_event, session) => show(session));

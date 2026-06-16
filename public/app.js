// Logique de l'interface : chargement de l'etat, sauvegarde, demarrage/arret,
// tableau live, flux SSE et notifications navigateur.

const $ = (id) => document.getElementById(id);
const api = (url, opts) =>
  fetch(url, { headers: { 'Content-Type': 'application/json' }, ...opts }).then((r) =>
    r.json().then((j) => ({ ok: r.ok, body: j }))
  );

let state = null;

function setMsg(text, kind = '') {
  const el = $('msg');
  el.textContent = text || '';
  el.className = 'msg ' + kind;
  if (text) setTimeout(() => { if (el.textContent === text) el.textContent = ''; }, 6000);
}

function euro(p) {
  return p == null ? 'N.C.' : p.toFixed(2) + ' €';
}
function fmtTime(iso) {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('fr-FR', { hour12: false });
}

// ---- Rendu ----------------------------------------------------------------

function renderPresets(presets, current) {
  const sel = $('cityKey');
  sel.innerHTML = '';
  for (const [key, p] of Object.entries(presets)) {
    const o = document.createElement('option');
    o.value = key;
    o.textContent = p.label;
    sel.appendChild(o);
  }
  const custom = document.createElement('option');
  custom.value = 'custom';
  custom.textContent = 'Zone personnalisée…';
  sel.appendChild(custom);
  sel.value = current;
  toggleCustom();
}

function toggleCustom() {
  $('customBoundsWrap').classList.toggle('hidden', $('cityKey').value !== 'custom');
}

function fillForm(s, caps, minInterval) {
  $('keywords').value = (s.keywords || []).join(', ');
  $('interval').value = s.intervalMinutes;
  $('interval').min = minInterval;
  $('maxPrice').value = s.maxPrice ?? '';
  $('email').value = s.email || '';
  $('minHint').textContent = `Minimum imposé : ${minInterval} min (respect du site).`;
  $('emailCap').textContent = caps.email
    ? 'SMTP configuré ✓'
    : 'SMTP non configuré : remplissez .env pour recevoir les emails.';
  if (s.cityKey === 'custom' && Array.isArray(s.bounds)) {
    $('bWest').value = s.bounds[0];
    $('bNorth').value = s.bounds[1];
    $('bEast').value = s.bounds[2];
    $('bSouth').value = s.bounds[3];
  }
}

function renderStatus(st) {
  const on = st.running;
  $('statusDot').className = 'dot ' + (on ? 'on' : 'off');
  $('statusText').textContent = on
    ? `Surveillance active · vérif. toutes les ${st.intervalMinutes} min`
    : 'Surveillance arrêtée';
  $('btnStart').disabled = on;
  $('btnStop').disabled = !on;

  const err = st.lastError ? `<div class="stat"><div class="k">Dernière erreur</div><div class="v" style="font-size:13px;color:#dc2626">${escapeHtml(st.lastError)}</div></div>` : '';
  $('stats').innerHTML = `
    <div class="stat"><div class="k">État</div><div class="v">${on ? '🟢 Active' : '⚪ Arrêtée'}</div></div>
    <div class="stat"><div class="k">Dernière vérification</div><div class="v" style="font-size:14px">${fmtTime(st.lastCheck)}</div></div>
    <div class="stat"><div class="k">Logements (zone)</div><div class="v">${st.lastResultCount ?? 0}</div></div>
    <div class="stat"><div class="k">Notifs envoyées</div><div class="v">${st.notificationsSent ?? 0}</div></div>
    ${err}
  `;
}

function renderListings(data) {
  const body = $('listingsBody');
  const rows = (data.history && data.history.length ? data.history : data.current) || [];
  $('countBadge').textContent = data.current ? data.current.length : rows.length;
  if (!rows.length) {
    body.innerHTML = '<tr class="empty"><td colspan="7">Aucun logement détecté pour le moment.</td></tr>';
    return;
  }
  body.innerHTML = rows
    .map((l) => {
      const isAgain = l.event === 'disponible-a-nouveau';
      const tag = l.event
        ? `<span class="tag ${isAgain ? 'again' : 'new'}">${isAgain ? 'à nouveau' : 'nouveau'}</span>`
        : (l.available ? '<span class="tag new">dispo</span>' : '<span class="tag again">indispo</span>');
      return `<tr>
        <td>${fmtTime(l.detectedAt || l.firstSeen)}</td>
        <td>${escapeHtml(l.title)}</td>
        <td>${escapeHtml([l.city, l.residence].filter(Boolean).join(' · '))}</td>
        <td>${euro(l.price)}</td>
        <td>${l.area != null ? l.area + ' m²' : '—'}</td>
        <td>${tag}</td>
        <td><a class="row-link" href="${l.url}" target="_blank" rel="noopener">Voir →</a></td>
      </tr>`;
    })
    .join('');
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

// ---- Collecte du formulaire ----------------------------------------------

function collectSettings() {
  const cityKey = $('cityKey').value;
  const payload = {
    cityKey,
    keywords: $('keywords').value,
    intervalMinutes: $('interval').value,
    maxPrice: $('maxPrice').value === '' ? null : $('maxPrice').value,
    email: $('email').value,
  };
  if (cityKey === 'custom') {
    payload.bounds = [
      parseFloat($('bWest').value),
      parseFloat($('bNorth').value),
      parseFloat($('bEast').value),
      parseFloat($('bSouth').value),
    ];
    payload.cityLabel = 'Zone personnalisée';
  }
  return payload;
}

async function save() {
  const { ok, body } = await api('/api/settings', {
    method: 'POST',
    body: JSON.stringify(collectSettings()),
  });
  if (ok) setMsg('Paramètres enregistrés ✓', 'ok');
  else setMsg((body.errors || ['Erreur']).join(' '), 'err');
  return ok;
}

// ---- Actions --------------------------------------------------------------

$('cityKey').addEventListener('change', toggleCustom);
$('btnSave').addEventListener('click', save);

$('btnStart').addEventListener('click', async () => {
  const { ok, body } = await api('/api/start', {
    method: 'POST',
    body: JSON.stringify(collectSettings()),
  });
  if (ok) { setMsg('Surveillance démarrée ✓', 'ok'); renderStatus(body.status); }
  else setMsg((body.errors || ['Erreur']).join(' '), 'err');
});

$('btnStop').addEventListener('click', async () => {
  const { body } = await api('/api/stop', { method: 'POST' });
  setMsg('Surveillance arrêtée.', 'ok');
  renderStatus(body.status);
});

$('btnCheck').addEventListener('click', async () => {
  setMsg('Vérification en cours…');
  await save();
  const { body } = await api('/api/check-now', { method: 'POST' });
  renderStatus(body.status);
  await loadListings();
  setMsg('Vérification effectuée ✓', 'ok');
});

$('btnTestEmail').addEventListener('click', async () => {
  setMsg('Envoi d\'un email de test…');
  const { ok, body } = await api('/api/test-email', {
    method: 'POST',
    body: JSON.stringify({ email: $('email').value }),
  });
  setMsg(ok ? body.message + ' ✓' : 'Échec : ' + body.error, ok ? 'ok' : 'err');
});

$('btnNotif').addEventListener('click', async () => {
  if (!('Notification' in window)) return setMsg('Notifications non supportées.', 'err');
  const perm = await Notification.requestPermission();
  setMsg(perm === 'granted' ? 'Notifications navigateur activées ✓' : 'Notifications refusées.', perm === 'granted' ? 'ok' : 'err');
});

// ---- Chargement initial + temps reel -------------------------------------

async function loadState() {
  const { body } = await api('/api/state');
  state = body;
  renderPresets(body.presets, body.settings.cityKey);
  fillForm(body.settings, body.capabilities, body.minIntervalMinutes);
  renderStatus(body.status);
}

async function loadListings() {
  const { body } = await api('/api/listings');
  renderListings(body);
}

function browserNotify(items) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const first = items[0];
  const title = items.length === 1 ? '🏠 Logement CROUS détecté' : `🏠 ${items.length} logements CROUS détectés`;
  const n = new Notification(title, {
    body: `${first.title}\n${first.city || ''} · ${euro(first.price)}`,
    tag: 'crous-' + first.id,
  });
  n.onclick = () => { window.open(first.url, '_blank'); n.close(); };
}

function connectSSE() {
  const es = new EventSource('/api/events');
  es.addEventListener('status', (e) => renderStatus(JSON.parse(e.data)));
  es.addEventListener('detections', (e) => {
    const items = JSON.parse(e.data);
    browserNotify(items);
    setMsg(`🔔 ${items.length} nouveau(x) logement(s) détecté(s) !`, 'ok');
    loadListings();
  });
  es.onerror = () => { /* reconnexion auto par le navigateur */ };
}

(async function init() {
  await loadState();
  await loadListings();
  connectSSE();
})();

// DUL · espace projet : accès, navigation, pages
import { firebaseConfig, useStorage } from '../firebase-config.js';

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const low = e => String(e || '').trim().toLowerCase();
const PAGES = ['tableau', 'plan', 'avancement', 'documents', 'equipe', 'reglages', 'aide'];
const LBL = { proposee: 'proposée', validee: 'validée', scannee: 'scannée', 'a-reprendre': 'à reprendre' };
const DUL = window.DUL = { user: null, db: null };
let fb = null, E = null, MEMBRES = [], DOCS = [], FEED = [];

function toast(t) { const el = $('toast'); el.textContent = t; el.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => el.hidden = true, 3200); }
function when(t) {
  if (!t) return '';
  const d = new Date(t), s = (Date.now() - t) / 1000;
  if (s < 60) return 'à l\u2019instant';
  if (s < 3600) return `il y a ${Math.floor(s / 60)} min`;
  if (s < 86400 && d.getDate() === new Date().getDate()) return `aujourd\u2019hui ${d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}
const initials = n => String(n || '?').split(/[\s.@_-]+/).filter(Boolean).slice(0, 2).map(x => x[0].toUpperCase()).join('');
const isAdmin = () => DUL.user?.role === 'admin';

// =================== ACCÈS ===================
function gate(which) {
  $('gate').hidden = false; $('shell').hidden = true;
  for (const id of ['g-wait', 'g-setup', 'g-login', 'g-verify', 'g-pending', 'g-init']) $(id).hidden = id !== which;
  if (which === 'g-login') $('lMail').focus();
}
const ERR = {
  'auth/invalid-credential': 'Adresse ou mot de passe incorrect.', 'auth/wrong-password': 'Adresse ou mot de passe incorrect.', 'auth/user-not-found': 'Aucun compte avec cette adresse : utilisez « créer mon mot de passe ».',
  'auth/email-already-in-use': 'Un compte existe déjà avec cette adresse : connectez-vous ou réinitialisez le mot de passe.', 'auth/weak-password': 'Mot de passe trop court (8 caractères au moins).',
  'auth/invalid-email': 'Adresse e-mail invalide.', 'auth/popup-closed-by-user': 'Fenêtre Google fermée avant la fin.', 'auth/popup-blocked': 'Le navigateur a bloqué la fenêtre Google : autorisez les fenêtres pour ce site.',
  'auth/unauthorized-domain': 'Ce domaine n\u2019est pas autorisé dans Firebase (Authentication › Paramètres › Domaines autorisés).', 'auth/too-many-requests': 'Trop de tentatives : réessayez dans quelques minutes.',
  'auth/network-request-failed': 'Pas de connexion réseau.', 'auth/operation-not-allowed': 'Ce mode de connexion n\u2019est pas activé dans Firebase.'
};
const errTxt = e => ERR[e?.code] || 'Erreur : ' + (e?.code || e?.message || e);

let signup = false;
function bindGate() {
  $('bSwap').onclick = () => {
    signup = !signup; $('fNom').hidden = !signup; $('bLogin').textContent = signup ? 'Créer mon mot de passe' : 'Se connecter';
    $('bSwap').textContent = signup ? 'J\u2019ai déjà un mot de passe' : 'Première connexion : créer mon mot de passe';
    $('lPass').autocomplete = signup ? 'new-password' : 'current-password'; $('lMsg').textContent = '';
  };
  $('g-login').onsubmit = async e => {
    e.preventDefault(); const m = $('lMsg'); m.className = 'msg'; m.textContent = ''; $('bLogin').disabled = true;
    try { if (signup) await fb.signup($('lMail').value, $('lPass').value, $('lNom').value.trim()); else await fb.login($('lMail').value, $('lPass').value); }
    catch (er) { m.textContent = errTxt(er); }
    $('bLogin').disabled = false;
  };
  $('bGoogle').onclick = async () => { $('lMsg').textContent = ''; try { await fb.google(); } catch (er) { $('lMsg').className = 'msg'; $('lMsg').textContent = errTxt(er); } };
  $('bReset').onclick = async () => {
    const m = $('lMsg'), a = $('lMail').value; if (!a) { m.className = 'msg'; m.textContent = 'Saisissez d\u2019abord votre adresse e-mail.'; $('lMail').focus(); return; }
    try { await fb.reset(a); m.className = 'msg ok'; m.textContent = 'Si un compte existe, un lien de réinitialisation vient d\u2019être envoyé.'; } catch (er) { m.className = 'msg'; m.textContent = errTxt(er); }
  };
  $('bResend').onclick = async () => { try { await fb.resend(); $('vMsg').className = 'msg ok'; $('vMsg').textContent = 'Lien renvoyé.'; } catch (er) { $('vMsg').className = 'msg'; $('vMsg').textContent = errTxt(er); } };
  $('bVerified').onclick = async () => { const u = await fb.reload(); if (u.emailVerified) check(u); else { $('vMsg').className = 'msg'; $('vMsg').textContent = 'Adresse pas encore confirmée.'; } };
  $('bRetry').onclick = () => check(fb.auth.currentUser);
  $('bInit').onclick = async () => {
    $('bInit').disabled = true;
    try { await fb.bootstrap(fb.auth.currentUser); check(fb.auth.currentUser); }
    catch (er) { $('iMsg').textContent = 'Impossible : un administrateur existe peut-être déjà, ou les règles Firestore ne sont pas publiées. (' + (er.code || er.message) + ')'; $('bInit').disabled = false; }
  };
  document.addEventListener('click', async e => { if (e.target.closest('[data-out]')) { await fb.logout(); location.hash = ''; location.reload(); } });
}

async function check(u) {
  if (!u) { gate('g-login'); return; }
  if (fb.needsVerify(u)) { $('vMail').textContent = u.email; gate('g-verify'); return; }
  gate('g-wait');
  let m = null; try { m = await fb.member(u.email); } catch (e) { }
  if (m) { enter(u, m); return; }
  let init = true; try { init = await fb.initialised(); } catch (e) { }
  if (!init) { $('iMail').textContent = u.email; gate('g-init'); }
  else { $('pMail').textContent = u.email; gate('g-pending'); }
}

// =================== APPLICATION ===================
let entered = false;
async function enter(u, m) {
  DUL.user = { email: low(u.email), nom: m.nom || u.displayName || u.email.split('@')[0], role: m.role || 'membre' };
  if (entered) return; entered = true;
  $('gate').hidden = true; $('shell').hidden = false;
  $('meAv').textContent = initials(DUL.user.nom); $('meNom').textContent = DUL.user.nom; $('meRole').textContent = isAdmin() ? 'Administrateur' : 'Membre';
  $('aNom').value = DUL.user.nom; $('aMail').value = DUL.user.email;
  $('teamAdd').hidden = !isAdmin(); $('plansPick').hidden = !isAdmin();
  $('dFileWrap').hidden = !useStorage; $('dUrl').required = !useStorage;
  DUL.db = fb.db;
  DUL.plans = id => fb.plan(id);
  DUL.log = (type, txt, plan) => fb.add('journal', { t: Date.now(), type, txt, plan: plan || null, par: DUL.user.nom, parEmail: DUL.user.email }).catch(() => { });
  DUL.show = show;
  DUL.onData = () => { clearTimeout(DUL.onData.t); DUL.onData.t = setTimeout(renderData, 120); };
  bindShell();
  fb.watch('membres', l => { if (l) { MEMBRES = l; renderTeam(); } });
  fb.watch('documents', l => { if (l) { DOCS = l; renderDocs(); } }, { order: 'le' });
  fb.watch('journal', l => { if (l) { FEED = l; renderFeed(); } }, { order: 't', limit: 25 });
  await loadEngine();
  route();
  const r = parse(), first = r.pg === 'plan' && r.arg ? r.arg : (localStorage.getItem('dullast') || 'EXT');
  const ok = await E.boot(first);
  plansState(ok);
  if (ok && parse().pg === 'plan') { fitted = true; showPlan(parse().arg); requestAnimationFrame(() => E.resize()); }
  renderData();
}
function loadEngine() {
  return new Promise((ok, ko) => { const s = document.createElement('script'); s.src = 'js/engine.js'; s.onload = () => { E = window.DULENGINE; ok(); }; s.onerror = ko; document.body.appendChild(s); });
}

// ---------- navigation ----------
const parse = () => { const [pg, ...a] = location.hash.replace(/^#\/?/, '').split('/'); return { pg: PAGES.includes(pg) ? pg : 'tableau', arg: a.join('/') }; };
let fitted = false;
function show(pg, fromEngine) {
  for (const p of PAGES) $('pg-' + p).hidden = p !== pg;
  for (const a of document.querySelectorAll('.nav a')) { if (a.dataset.pg === pg) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); }
  $('nav').classList.remove('open'); $('burger').setAttribute('aria-expanded', 'false');
  $('main').scrollTop = 0;
  document.title = ({ tableau: 'Tableau de bord', plan: 'Plan de scan', avancement: 'Avancement', documents: 'Documents', equipe: 'Équipe', reglages: 'Réglages', aide: 'Aide' }[pg]) + ' · DUL';
  if (pg === 'plan' && E && E.ready()) requestAnimationFrame(() => { E.resize(); if (!fitted) { fitted = true; E.fit(); } });
  if (pg !== 'plan' || fromEngine) renderData();
}
function showPlan(arg) {
  if (!E || !E.ready()) return;
  const id = arg && (arg === 'EXT' || E.IDX.some(l => l.id === arg)) ? arg : (localStorage.getItem('dullast') || 'EXT');
  if (!arg) history.replaceState(null, '', '#/plan/' + id);
  if (id !== E.plan) E.setPlan(id).then(() => { fitted = true; });
}
function route() {
  const r = parse(); show(r.pg);
  if (r.pg === 'plan') showPlan(r.arg);
}
function bindShell() {
  addEventListener('hashchange', route);
  addEventListener('popstate', route);
  $('burger').onclick = () => { const o = $('nav').classList.toggle('open'); $('burger').setAttribute('aria-expanded', o); };
  $('meBtn').onclick = e => { e.stopPropagation(); const h = !$('meMenu').hidden; $('meMenu').hidden = h; $('meBtn').setAttribute('aria-expanded', !h); };
  document.addEventListener('click', e => { if (!e.target.closest('.me')) { $('meMenu').hidden = true; $('meBtn').setAttribute('aria-expanded', 'false'); } if (!e.target.closest('.nav,#burger')) $('nav').classList.remove('open'); });
  $('hello').textContent = 'Bonjour ' + DUL.user.nom.split(' ')[0];
  $('today').textContent = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) + ' · relevé Trimble X9 du lycée Dumont d\u2019Urville-Laplace';

  // avancement
  for (const id of ['fB', 'fS', 'fC']) $(id).onchange = renderAvancement;
  $('aTab').addEventListener('change', e => { const id = e.target.dataset.ck; if (id) E.toggleDone(id, e.target.checked); });

  // documents
  $('docForm').onsubmit = async e => {
    e.preventDefault(); const f = $('dFile').files[0], url = $('dUrl').value.trim(), m = $('docMsg');
    if (!f && !url) { m.textContent = 'Indiquez un lien' + (useStorage ? ' ou choisissez un fichier.' : '.'); return; }
    const d = { titre: $('dTitre').value.trim(), cat: $('dCat').value, url, par: DUL.user.nom, parEmail: DUL.user.email, le: Date.now() };
    try {
      if (f) { m.textContent = 'Envoi…'; const up = await fb.upload(f, p => m.textContent = `Envoi… ${Math.round(p * 100)} %`); d.url = up.url; d.path = up.path; d.taille = f.size; d.nomFichier = f.name; }
      await fb.add('documents', d); DUL.log('doc', `Document ajouté : ${d.titre}`);
      $('docForm').reset(); m.textContent = ''; toast('Document ajouté');
    } catch (er) { m.textContent = 'Échec : ' + (er.code || er.message); }
  };
  $('dF').onchange = renderDocs;
  $('docList').onclick = async e => {
    const b = e.target.closest('[data-deldoc]'); if (!b) return; const d = DOCS.find(x => x.id === b.dataset.deldoc); if (!d) return;
    if (!confirm(`Retirer « ${d.titre} » de la liste des documents ?`)) return;
    try { await fb.del('documents/' + d.id); if (d.path) fb.removeFile(d.path); toast('Document retiré'); } catch (er) { toast('Action refusée'); }
  };

  // équipe
  $('teamForm').onsubmit = async e => {
    e.preventDefault(); const em = low($('tMail').value);
    try { await fb.set('membres/' + em, { email: em, nom: $('tNom').value.trim() || em.split('@')[0], role: $('tRole').value, ajoutePar: DUL.user.email, le: Date.now() }); DUL.log('equipe', `${em} ajouté à l\u2019équipe`); $('teamForm').reset(); toast('Membre ajouté'); }
    catch (er) { toast('Ajout refusé : réservé aux administrateurs'); }
  };
  $('teamTab').addEventListener('change', async e => { const em = e.target.dataset.role; if (!em) return; try { await fb.set('membres/' + em, { role: e.target.value }, true); toast('Rôle modifié'); } catch (er) { toast('Modification refusée'); renderTeam(); } });
  $('teamTab').addEventListener('click', async e => {
    const b = e.target.closest('[data-rm]'); if (!b) return; const em = b.dataset.rm;
    if (!confirm(`Retirer ${em} de l\u2019équipe ? Cette personne ne pourra plus ouvrir l\u2019espace projet.`)) return;
    try { await fb.del('membres/' + em); DUL.log('equipe', `${em} retiré de l\u2019équipe`); toast('Membre retiré'); } catch (er) { toast('Action refusée'); }
  });

  // compte
  $('accForm').onsubmit = async e => {
    e.preventDefault(); const n = $('aNom').value.trim(); if (!n) return;
    try { await fb.rename(n); await fb.set('membres/' + DUL.user.email, { nom: n }, true); DUL.user.nom = n; $('meNom').textContent = n; $('meAv').textContent = initials(n); $('accMsg').textContent = 'Nom enregistré.'; } catch (er) { $('accMsg').textContent = 'Échec : ' + (er.code || er.message); }
  };
  $('aReset').onclick = async () => {
    const pw = fb.auth.currentUser.providerData.some(p => p.providerId === 'password');
    if (!pw) { $('accMsg').textContent = 'Vous vous connectez avec Google : le mot de passe se gère dans votre compte Google.'; return; }
    await fb.reset(DUL.user.email); $('accMsg').textContent = 'Lien de changement de mot de passe envoyé à ' + DUL.user.email + '.';
  };

  // import des plans
  $('plansFile').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; const m = $('plansMsg'), pr = $('plansProg');
    try {
      const b = JSON.parse(await f.text());
      if (!b.index || !b.site || !b.niveaux) throw new Error('fichier inattendu');
      pr.hidden = false; m.textContent = 'Import…';
      await fb.importPlans(b, (n, t) => { pr.firstElementChild.style.width = (n / t * 100) + '%'; m.textContent = `Import… ${n} / ${t}`; });
      m.textContent = `${Object.keys(b.niveaux).length} niveaux et le plan masse importés.`; DUL.log('plans', 'Plans du lycée importés');
      const ok = await E.boot(localStorage.getItem('dullast') || 'EXT'); plansState(ok); renderData();
    } catch (er) { m.textContent = 'Échec de l\u2019import : ' + (er.code || er.message); }
    pr.hidden = true; e.target.value = '';
  };
}
function plansState(ok) {
  $('noPlans').hidden = ok;
  $('noPlansTxt').innerHTML = isAdmin() ? 'Importez le fichier <code>plans_DUL.json</code> dans <a href="#/reglages">Réglages</a>.' : 'Un administrateur doit les importer.';
  $('plansState').textContent = ok ? `Plans en place : plan masse et ${E.IDX.length} niveaux.` : 'Aucun plan importé pour l\u2019instant.';
}

// =================== PAGES ===================
function renderData() {
  if (!E || !E.ready()) return;
  const st = [...E.stations.values()];
  const redo = st.filter(s => s.statut === 'a-reprendre').length;
  $('navTodo').hidden = !redo; $('navTodo').textContent = redo;
  if (E.plan) try { localStorage.setItem('dullast', E.plan); } catch (e) { }
  $('resume').hidden = !E.plan; $('resume').href = '#/plan/' + E.plan; $('resume').textContent = 'Reprendre : ' + E.planName(E.plan);
  if (!$('pg-tableau').hidden) renderDash(st);
  if (!$('pg-avancement').hidden) renderAvancement();
}
function renderDash(st) {
  const done = st.filter(s => s.statut === 'scannee').length, tot = st.length, pct = tot ? done / tot * 100 : 0;
  $('dDone').textContent = tot ? `${done} / ${tot}` : '0'; $('dBar').style.width = pct + '%';
  const S = E.S, left = st.filter(s => s.statut !== 'scannee').reduce((a, s) => a + E.tScan(s.plan === 'EXT') + (+S.tSet || 0), 0);
  $('dLeft').textContent = left ? (left >= 60 ? `${Math.floor(left / 60)} h ${String(Math.round(left % 60)).padStart(2, '0')}` : Math.round(left) + ' min') : '–';
  $('dLeftTxt').textContent = `scan + mise en station, ${st.length - done} station(s)`;
  const plans = new Set(st.map(s => s.plan)); $('dPlans').textContent = `${plans.size} / ${E.IDX.length + 1}`; $('dPlansTxt').textContent = 'extérieurs et niveaux';
  $('dRedo').textContent = st.filter(s => s.statut === 'a-reprendre').length;
  const rows = [['EXT', 'Extérieurs', 'Plan masse', st.filter(s => s.plan === 'EXT')]];
  for (const b of [...new Set(E.IDX.map(l => l.b))]) rows.push([b, 'Bât. ' + b, E.BMETA[b] + ' · ' + E.IDX.filter(l => l.b === b).length + ' niveaux', st.filter(s => s.plan !== 'EXT' && s.plan[0] === b)]);
  $('dBat').innerHTML = `<thead><tr><th></th><th>Zone</th><th>Avancement</th><th class="num">Stations</th><th></th></tr></thead><tbody>` + rows.map(([k, n, d, l]) => {
    const dn = l.filter(s => s.statut === 'scannee').length, p = l.length ? dn / l.length * 100 : 0, go = k === 'EXT' ? 'EXT' : (E.IDX.filter(x => x.b === k).sort((a, c) => Math.abs(a.n) - Math.abs(c.n))[0] || {}).id;
    return `<tr><td><span class="lt">${k === 'EXT' ? '⌂' : esc(k)}</span></td><td><b>${esc(n)}</b><br><small style="color:var(--mut)">${esc(d)}</small></td><td style="width:30%"><div class="bar"><i style="width:${p}%"></i></div></td><td class="num">${dn} / ${l.length}</td><td class="num"><a class="btn ghost" href="#/plan/${esc(go)}">Ouvrir</a></td></tr>`;
  }).join('') + '</tbody>';
  renderFeed();
}
function renderFeed() {
  const el = $('dFeed'); if (!el) return;
  el.innerHTML = FEED.length ? FEED.slice(0, 12).map(f => `<li><span class="dot ${esc(f.type)}"></span><span>${esc(f.txt)}<br><small>${esc(f.par || '')}</small></span><small>${when(f.t)}</small></li>`).join('') : '<li class="empty">Rien pour l\u2019instant. Les stations cochées, documents ajoutés et changements d\u2019équipe s\u2019afficheront ici.</li>';
}
function renderAvancement() {
  if (!E || !E.ready()) return;
  const all = [...E.stations.values()];
  const fill = (id, vals, lab) => { const el = $(id), v = el.value; el.innerHTML = `<option value="">${lab}</option>` + vals.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join(''); el.value = v; };
  fill('fB', [['EXT', 'Extérieurs'], ...[...new Set(E.IDX.map(l => l.b))].map(b => [b, 'Bât. ' + b + ' · ' + E.BMETA[b]])], 'Tous');
  fill('fC', [...new Set(all.map(s => s.campagne).filter(Boolean))].sort().map(c => [c, c]), 'Toutes');
  const fb_ = $('fB').value, fs = $('fS').value, fc = $('fC').value;
  const l = all.filter(s => (!fb_ || (fb_ === 'EXT' ? s.plan === 'EXT' : s.plan !== 'EXT' && s.plan[0] === fb_)) && (!fs || (fs === 'todo' ? s.statut !== 'scannee' : s.statut === fs)) && (!fc || s.campagne === fc))
    .sort((a, b) => a.plan === b.plan ? (a.ordre || 0) - (b.ordre || 0) || String(a.nom).localeCompare(String(b.nom), 'fr', { numeric: true }) : a.plan === 'EXT' ? -1 : b.plan === 'EXT' ? 1 : a.plan.localeCompare(b.plan));
  $('fCount').textContent = `${l.filter(s => s.statut === 'scannee').length} scannée(s) sur ${l.length} affichée(s)`;
  $('aTab').innerHTML = `<thead><tr><th>Fait</th><th>Station</th><th>Plan</th><th>Statut</th><th>Campagne</th><th>Note</th><th>Scannée</th></tr></thead><tbody>` + (l.length ? l.slice(0, 1500).map(s => `<tr><td><input type="checkbox" class="ckb" data-ck="${esc(s.id)}" ${s.statut === 'scannee' ? 'checked' : ''} aria-label="Station ${esc(s.nom)} scannée"></td><td><b>${esc(s.nom)}</b></td><td><a href="#/plan/${esc(s.plan)}">${esc(E.planName(s.plan))}</a></td><td><span class="pill ${esc(s.statut)}">${esc(LBL[s.statut] || s.statut)}</span></td><td>${esc(s.campagne || '')}</td><td style="max-width:260px">${esc(s.note || '')}</td><td><small>${s.faitLe ? when(s.faitLe) + (s.faitPar ? ' · ' + esc(s.faitPar) : '') : ''}</small></td></tr>`).join('') : '<tr><td colspan="7" class="empty" style="padding:18px">Aucune station pour ce filtre. Placez des stations depuis le Plan de scan.</td></tr>') + '</tbody>';
}
const ICAT = { 'Plans': 'i-map', 'Nuages de points': 'i-map', 'Fiches et méthodes': 'i-doc', 'Maquettes': 'i-doc', 'Rendus': 'i-doc', 'Administratif': 'i-doc' };
function renderDocs() {
  const sel = $('dF'), v = sel.value, cats = [...new Set(DOCS.map(d => d.cat))].sort();
  sel.innerHTML = '<option value="">Toutes</option>' + cats.map(c => `<option>${esc(c)}</option>`).join(''); sel.value = v;
  const l = DOCS.filter(d => !v || d.cat === v);
  $('docList').innerHTML = l.length ? l.map(d => {
    const mine = isAdmin() || d.parEmail === DUL.user.email, safe = /^https?:\/\//i.test(d.url || '') ? d.url : '#';
    return `<div class="doc"><span class="ic"><svg><use href="#${d.path ? 'i-doc' : 'i-link'}"/></svg></span><div><a href="${esc(safe)}" target="_blank" rel="noopener">${esc(d.titre)}</a><small>${esc(d.cat)} · ajouté par ${esc(d.par)} · ${when(d.le)}${d.taille ? ' · ' + (d.taille / 1048576).toFixed(1) + ' Mo' : ''}</small></div>${mine ? `<button class="btn ghost" data-deldoc="${esc(d.id)}">Retirer</button>` : '<span></span>'}</div>`;
  }).join('') : '<p class="empty">Aucun document. Ajoutez par exemple la fiche bonnes pratiques Trimble ou le lien du dossier des nuages de points.</p>';
}
function renderTeam() {
  const ad = isAdmin();
  $('teamTab').innerHTML = `<thead><tr><th></th><th>Nom</th><th>Adresse</th><th>Rôle</th><th>Ajouté</th><th></th></tr></thead><tbody>` + MEMBRES.sort((a, b) => (a.nom || a.id).localeCompare(b.nom || b.id, 'fr')).map(m => {
    const me = m.id === DUL.user.email;
    return `<tr><td><span class="av">${esc(initials(m.nom || m.id))}</span></td><td><b>${esc(m.nom || '')}</b>${me ? ' <small style="color:var(--mut)">(vous)</small>' : ''}</td><td>${esc(m.id)}</td><td>${ad && !me ? `<select data-role="${esc(m.id)}"><option value="membre"${m.role !== 'admin' ? ' selected' : ''}>Membre</option><option value="admin"${m.role === 'admin' ? ' selected' : ''}>Administrateur</option></select>` : `<span class="pill ${m.role === 'admin' ? 'admin' : ''}">${m.role === 'admin' ? 'Administrateur' : 'Membre'}</span>`}</td><td><small>${when(m.le)}</small></td><td class="num">${ad && !me ? `<button class="btn ghost" data-rm="${esc(m.id)}">Retirer</button>` : ''}</td></tr>`;
  }).join('') + '</tbody>';
}

// =================== DÉMARRAGE ===================
(async () => {
  if (!firebaseConfig.apiKey || !firebaseConfig.projectId) { gate('g-setup'); return; }
  try { const mod = await import('./fb.js'); fb = mod.init(firebaseConfig, useStorage); }
  catch (e) { gate('g-setup'); $('g-setup').querySelector('p').textContent = 'Firebase n\u2019a pas pu être chargé : vérifiez la connexion réseau. (' + (e.message || e) + ')'; return; }
  bindGate();
  fb.onUser(u => check(u));
})();

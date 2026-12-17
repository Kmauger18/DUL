// Couche Firebase : authentification, Firestore, Storage (optionnel)
const V = '10.12.2', U = n => `https://www.gstatic.com/firebasejs/${V}/firebase-${n}.js`;
const [A, Au, F, St] = await Promise.all([import(U('app')), import(U('auth')), import(U('firestore')), import(U('storage'))]);

export function init(config, useStorage) {
  const app = A.initializeApp(config);
  const auth = Au.getAuth(app);
  auth.languageCode = 'fr';
  let fs;
  try {
    fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true, localCache: F.persistentLocalCache({ tabManager: F.persistentMultipleTabManager() }) });
  } catch (e) {
    fs = F.initializeFirestore(app, { ignoreUndefinedProperties: true });
  }
  const storage = useStorage ? St.getStorage(app) : null;
  return new Fb(auth, fs, storage);
}

const low = e => String(e || '').trim().toLowerCase();

class Fb {
  constructor(auth, fs, storage) { this.auth = auth; this.fs = fs; this.storage = storage; }

  // ---------- comptes ----------
  onUser(cb) { return Au.onAuthStateChanged(this.auth, cb); }
  login(email, pass) { return Au.signInWithEmailAndPassword(this.auth, low(email), pass); }
  async signup(email, pass, nom) {
    const c = await Au.createUserWithEmailAndPassword(this.auth, low(email), pass);
    if (nom) await Au.updateProfile(c.user, { displayName: nom });
    await Au.sendEmailVerification(c.user);
    return c;
  }
  resend() { return Au.sendEmailVerification(this.auth.currentUser); }
  reset(email) { return Au.sendPasswordResetEmail(this.auth, low(email)); }
  async reload() { await Au.reload(this.auth.currentUser); await this.auth.currentUser.getIdToken(true); return this.auth.currentUser; }
  logout() { return Au.signOut(this.auth); }
  rename(nom) { return Au.updateProfile(this.auth.currentUser, { displayName: nom }); }
  needsVerify(u) { return !u.emailVerified; }

  // ---------- accès ----------
  async member(email) {
    // jeton rafraîchi : l'adresse confirmée et les droits doivent être à jour pour les règles
    try { await this.auth.currentUser?.getIdToken(true); } catch (e) { }
    const r = F.doc(this.fs, 'membres', low(email));
    try { const s = await F.getDocFromServer(r); return s.exists() ? s.data() : null; }
    catch (e) { if (e.code === 'unavailable') { const s = await F.getDoc(r); return s.exists() ? s.data() : null; } throw e; }
  }
  async initialised() { const s = await F.getDoc(F.doc(this.fs, 'meta', 'init')); return s.exists(); }
  async bootstrap(u) {
    // Premier compte du projet : devient administrateur (une seule fois, contrôlé par les règles)
    const e = low(u.email), b = F.writeBatch(this.fs);
    b.set(F.doc(this.fs, 'meta', 'init'), { par: e, le: Date.now() });
    b.set(F.doc(this.fs, 'membres', e), { email: e, nom: u.displayName || e.split('@')[0], role: 'admin', ajoutePar: e, le: Date.now() });
    await b.commit();
  }

  // ---------- données ----------
  // Interface identique à celle du moteur de planification (collection/doc + onSnapshot)
  get db() {
    const fs = this.fs;
    const snap = qs => ({ size: qs.size, metadata: { fromCache: qs.metadata.fromCache }, docs: qs.docs.map(d => ({ id: d.id, data: () => d.data() })) });
    return {
      collection: name => ({ onSnapshot: (cb, err) => F.onSnapshot(F.collection(fs, name), qs => cb(snap(qs)), err) }),
      doc: path => {
        const r = F.doc(fs, path);
        return {
          set: o => F.setDoc(r, o),
          delete: () => F.deleteDoc(r),
          onSnapshot: (cb, err) => F.onSnapshot(r, s => cb({ exists: s.exists(), data: () => s.data() }), err)
        };
      }
    };
  }
  watch(name, cb, opt = {}) {
    let q = F.collection(this.fs, name);
    if (opt.order) q = F.query(q, F.orderBy(opt.order, opt.dir || 'desc'), ...(opt.limit ? [F.limit(opt.limit)] : []));
    return F.onSnapshot(q, qs => cb(qs.docs.map(d => Object.assign({ id: d.id }, d.data()))), e => cb(null, e));
  }
  set(path, o, merge) { return F.setDoc(F.doc(this.fs, path), o, merge ? { merge: true } : undefined); }
  del(path) { return F.deleteDoc(F.doc(this.fs, path)); }
  add(name, o) { return F.addDoc(F.collection(this.fs, name), o); }

  // ---------- plans du lycée (géométrie DWG, privée) ----------
  async plan(id) {
    const r = F.doc(this.fs, 'plans', id);
    let s;
    try { s = await F.getDoc(r); } catch (e) { s = await F.getDocFromCache(r); }
    if (!s.exists()) throw new Error('plan ' + id);
    const d = s.data();
    if (!d.parts) return JSON.parse(d.json);
    const parts = await Promise.all(Array.from({ length: d.parts }, (_, i) => F.getDoc(F.doc(this.fs, 'plans', id + '~' + i))));
    return JSON.parse(parts.map(p => p.data().json).join(''));
  }
  async importPlans(bundle, onProgress) {
    const items = [['index', bundle.index], ['site', bundle.site], ...Object.entries(bundle.niveaux)];
    const MAX = 900000; let n = 0;
    for (const [id, v] of items) {
      const j = JSON.stringify(v);
      if (j.length <= MAX) await F.setDoc(F.doc(this.fs, 'plans', id), { json: j, maj: Date.now() });
      else {
        const k = Math.ceil(j.length / MAX);
        for (let i = 0; i < k; i++) await F.setDoc(F.doc(this.fs, 'plans', id + '~' + i), { json: j.slice(i * MAX, (i + 1) * MAX) });
        await F.setDoc(F.doc(this.fs, 'plans', id), { parts: k, maj: Date.now() });
      }
      onProgress && onProgress(++n, items.length);
    }
  }

  // ---------- fichiers (Blaze uniquement) ----------
  upload(file, onProgress) {
    if (!this.storage) return Promise.reject(new Error('storage'));
    const path = `projet/${Date.now()}_${file.name.replace(/[^\w.\-]+/g, '_')}`;
    const t = St.uploadBytesResumable(St.ref(this.storage, path), file, { contentType: file.type || undefined });
    return new Promise((ok, ko) => t.on('state_changed', s => onProgress && onProgress(s.bytesTransferred / s.totalBytes), ko,
      async () => ok({ path, url: await St.getDownloadURL(t.snapshot.ref) })));
  }
  removeFile(path) { return this.storage && path ? St.deleteObject(St.ref(this.storage, path)).catch(() => {}) : Promise.resolve(); }
}

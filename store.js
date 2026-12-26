// Storage for the app. Same small interface for both modes:
//   doc(path).set(data) / .delete() / .onSnapshot(next, error), collection(path).onSnapshot(next, error)
import {firebaseConfig} from './config.js';

const $ = id => document.getElementById(id);
export const trial = !firebaseConfig.apiKey;

function deviceStore() {
  const KEY = 'fm-data', subs = new Set();
  const all = () => JSON.parse(localStorage.getItem(KEY) || '{}');
  const save = d => { localStorage.setItem(KEY, JSON.stringify(d)); subs.forEach(f => f()); };
  addEventListener('storage', e => { if (e.key === KEY) subs.forEach(f => f()); });
  const snap = (path, d) => ({id: path.split('/').pop(), exists: path in d, data: () => d[path], metadata: {fromCache: false}});
  const listen = f => { subs.add(f); queueMicrotask(f); return () => subs.delete(f); };
  return {
    doc: path => ({
      set: async v => { const d = all(); d[path] = v; save(d); },
      delete: async () => { const d = all(); delete d[path]; save(d); },
      onSnapshot: next => listen(() => next(snap(path, all())))
    }),
    collection: name => ({
      onSnapshot: next => listen(() => { const d = all(); next({docs: Object.keys(d).filter(k => k.startsWith(name + '/')).map(k => snap(k, d)), metadata: {fromCache: false}}); })
    })
  };
}

async function cloudStore() {
  const fb = await import('./firebase.js');
  const app = fb.initializeApp(firebaseConfig), auth = fb.getAuth(app);
  const fs = fb.initializeFirestore(app, {localCache: fb.persistentLocalCache({tabManager: fb.persistentMultipleTabManager()})});
  const ROOT = 'family/main/';
  // A write is kept on the phone and sent later when offline, so don't make the person wait for the server.
  const soon = p => Promise.race([p, new Promise(r => setTimeout(r, navigator.onLine ? 4000 : 0))]);
  const fix = e => ({code: e.code === 'permission-denied' ? 'invalid_argument' : e.code, message: e.message});
  const wrap = s => ({id: s.id, exists: s.exists(), data: () => s.data(), metadata: {fromCache: s.metadata.fromCache}});
  const refuse = error => e => {
    if (e.code === 'permission-denied') { $('gate').hidden = false; $('gmsg').textContent = `${auth.currentUser?.email || 'This account'} is not on the family list. Use another Google account, or add this one to the Firestore rules.`; $('gbtn').textContent = 'Use another account'; }
    error?.(fix(e));
  };
  await new Promise(done => {
    fb.onAuthStateChanged(auth, user => { $('gate').hidden = !!user; $('out').hidden = $('me').hidden = !user; if (user) { $('outname').textContent = $('acctname').textContent = user.email; done(); } });
  });
  return {
    doc: path => {
      const ref = fb.doc(fs, ROOT + path);
      return {
        set: v => soon(fb.setDoc(ref, v)).catch(e => { throw fix(e); }),
        delete: () => soon(fb.deleteDoc(ref)).catch(e => { throw fix(e); }),
        onSnapshot: (next, error) => fb.onSnapshot(ref, {includeMetadataChanges: true}, s => next(wrap(s)), refuse(error))
      };
    },
    collection: name => ({
      onSnapshot: (next, error) => fb.onSnapshot(fb.collection(fs, ROOT + name), {includeMetadataChanges: true}, s => next({docs: s.docs.map(wrap), metadata: {fromCache: s.metadata.fromCache}}), refuse(error))
    })
  };
}

export function openStore() {
  if (trial) return Promise.resolve(deviceStore());
  // Bind the buttons before anything loads. The popup must open straight from the tap.
  import('./firebase.js').then(fb => {
    const auth = () => fb.getAuth();
    $('gbtn').disabled = false;
    $('gbtn').onclick = async () => {
      $('gmsg').textContent = '';
      const p = new fb.GoogleAuthProvider(); p.setCustomParameters({prompt: 'select_account'});
      try { await fb.signInWithPopup(auth(), p); location.reload(); }
      catch (e) { if (!/popup-closed|cancelled/.test(e.code)) $('gmsg').textContent = e.code === 'auth/unauthorized-domain' ? 'Add this web address under Authentication, Settings, Authorized domains in Firebase.' : 'Sign-in did not work. Try again. (' + e.code + ')'; }
    };
    $('outbtn').onclick = $('acctout').onclick = async () => { await fb.signOut(auth()); location.reload(); };
  });
  return cloudStore();
}

/**
 * Dual-Mode Auth & User Persistence Layer (100% Static / GitHub Pages Compatible)
 * - Mode Cloud (Firebase Auth + Cloud Firestore) lorsque `firebase-config.js` est configuré
 * - Mode Secours Local (Web Crypto PBKDF2-SHA256 + localStorage) sinon
 */

import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';

const VAULT_KEY = 'strumtab_accounts_vault_v2';
const SESSION_KEY = 'strumtab_active_session_v2';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 120000;

// ==================== FIREBASE CLOUD CLIENT ====================
let fbPromise = null;

async function getFirebase() {
  if (!isFirebaseConfigured()) return null;
  if (!fbPromise) {
    fbPromise = (async () => {
      const [appMod, authMod, fsMod] = await Promise.all([
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js'),
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js'),
        import('https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js'),
      ]);
      const app = appMod.getApps().length ? appMod.getApp() : appMod.initializeApp(firebaseConfig);
      const auth = authMod.getAuth(app);
      const db = fsMod.getFirestore(app);
      return { app, auth, db, authMod, fsMod };
    })();
  }
  return fbPromise;
}

function mapFirebaseError(err) {
  const code = err?.code || '';
  if (code === 'auth/email-already-in-use') return 'Cette adresse e-mail est déjà utilisée.';
  if (code === 'auth/invalid-email') return 'Adresse e-mail invalide.';
  if (code === 'auth/weak-password') return 'Mot de passe trop faible (minimum 8 caractères).';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'E-mail ou mot de passe incorrect.';
  }
  if (code === 'auth/popup-closed-by-user') return 'Fenêtre de connexion Google fermée.';
  if (code === 'auth/popup-blocked') return 'La fenêtre Google a été bloquée par le navigateur. Autorisez les pop-ups pour ce site.';
  if (code === 'auth/operation-not-allowed') return 'Activez le fournisseur « Google » dans Firebase Console (Authentication → Sign-in method).';
  if (code === 'auth/unauthorized-domain') return 'Ajoutez ce domaine dans Firebase Console (Authentication → Paramètres → Domaines autorisés).';
  if (code === 'auth/too-many-requests') return 'Trop de tentatives. Réessayez dans quelques minutes.';
  return err?.message || 'Erreur Firebase.';
}

async function waitForFirebaseUser(auth, authMod) {
  if (auth.currentUser) return auth.currentUser;
  return new Promise((resolve) => {
    const unsub = authMod.onAuthStateChanged(auth, (user) => {
      unsub();
      resolve(user || null);
    });
  });
}

async function readFirebaseUserDoc(fb, fbUser) {
  const { db, fsMod } = fb;
  const ref = fsMod.doc(db, 'users', fbUser.uid);
  const snap = await fsMod.getDoc(ref);
  if (snap.exists()) {
    const data = snap.data();
    return {
      user: {
        id: fbUser.uid,
        username: data.username || fbUser.displayName || fbUser.email.split('@')[0],
        email: fbUser.email,
        theme: data.theme === 'light' ? 'light' : 'dark',
      },
      favorites: Array.isArray(data.favorites) ? data.favorites : [],
    };
  }
  const initial = {
    username: fbUser.displayName || fbUser.email.split('@')[0],
    email: fbUser.email,
    theme: 'dark',
    favorites: [],
    createdAt: Date.now(),
  };
  await fsMod.setDoc(ref, initial);
  return {
    user: { id: fbUser.uid, username: initial.username, email: initial.email, theme: initial.theme },
    favorites: [],
  };
}

// ==================== LOCAL WEB CRYPTO FALLBACK ====================
function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return arr;
}

function constantTimeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function randomHex(byteCount = 16) {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

async function hashPassword(password, saltHex = null) {
  const salt = saltHex || randomHex(16);
  const enc = new TextEncoder();
  if (window.crypto?.subtle) {
    const keyMaterial = await crypto.subtle.importKey('raw', enc.encode(password), { name: 'PBKDF2' }, false, ['deriveBits']);
    const derivedBits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt: fromHex(salt), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
      keyMaterial,
      256
    );
    return { salt, hash: toHex(new Uint8Array(derivedBits)), algo: 'PBKDF2-SHA256' };
  }
  let h = 2166136261;
  const input = `${salt}:${password}`;
  for (let round = 0; round < 5000; round++) {
    for (let i = 0; i < input.length; i++) {
      h ^= input.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
  }
  return { salt, hash: (h >>> 0).toString(16).padStart(8, '0'), algo: 'FNV-fallback' };
}

function loadVault() {
  try {
    const parsed = JSON.parse(localStorage.getItem(VAULT_KEY) || '{"users":[]}');
    return Array.isArray(parsed?.users) ? parsed : { users: [] };
  } catch {
    return { users: [] };
  }
}

function saveVault(vault) {
  localStorage.setItem(VAULT_KEY, JSON.stringify(vault));
}

function sanitizeUser(record) {
  if (!record) return null;
  return {
    id: record.id,
    username: record.username,
    email: record.email,
    theme: record.theme === 'light' ? 'light' : 'dark',
    createdAt: record.createdAt,
  };
}

function writeSession(userId) {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({ token: randomHex(24), userId, expiresAt: Date.now() + SESSION_TTL_MS })
  );
}

function readSession() {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!s?.userId || !s?.expiresAt || s.expiresAt < Date.now()) {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

function getAuthenticatedRecord() {
  const session = readSession();
  if (!session) return { vault: loadVault(), record: null };
  const vault = loadVault();
  return { vault, record: vault.users.find((u) => u.id === session.userId) || null };
}

function sanitizeSongForStorage(song) {
  return {
    id: String(song.id).slice(0, 120),
    title: String(song.title).slice(0, 200),
    artist: String(song.artist || 'Artiste').slice(0, 200),
    source: String(song.source || 'API').slice(0, 80),
    sources: Array.isArray(song.sources) ? song.sources.slice(0, 8) : [song.source || 'API'],
    sourceType: song.sourceType === 'classic' ? 'classic' : 'api',
    genre: song.genre ? String(song.genre).slice(0, 80) : '',
    capo: Number(song.capo) || 0,
    bpm: Number(song.bpm) || 96,
    patternId: String(song.patternId || 'island-pop').slice(0, 50),
    key: String(song.key || '—').slice(0, 16),
    chords: Array.isArray(song.chords) ? song.chords.slice(0, 40) : [],
    progression: Array.isArray(song.progression) ? song.progression.slice(0, 16) : [],
    lines: Array.isArray(song.lines) ? song.lines.slice(0, 160) : [],
    favoritedAt: Date.now(),
  };
}

// ==================== PUBLIC UNIFIED AUTH API ====================
export async function fetchSession() {
  const fb = await getFirebase();
  if (fb) {
    const fbUser = await waitForFirebaseUser(fb.auth, fb.authMod);
    if (!fbUser) return { user: null, favorites: [] };
    return readFirebaseUserDoc(fb, fbUser);
  }

  const { record } = getAuthenticatedRecord();
  if (!record) return { user: null, favorites: [] };
  return {
    user: sanitizeUser(record),
    favorites: Array.isArray(record.favorites) ? record.favorites : [],
  };
}

export async function registerAccount({ username, email, password, theme = 'dark' }) {
  const cleanUsername = String(username || '').trim();
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanTheme = theme === 'light' ? 'light' : 'dark';

  if (!/^[a-zA-Z0-9À-ÿ_-]{3,24}$/.test(cleanUsername)) {
    throw new Error('Le nom d’utilisateur doit contenir entre 3 et 24 caractères (lettres, chiffres, _ ou -).');
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(cleanEmail)) {
    throw new Error('Adresse e-mail invalide.');
  }
  if (typeof password !== 'string' || password.length < 8) {
    throw new Error('Le mot de passe doit contenir au moins 8 caractères.');
  }
  if (!/[a-zA-Z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('Le mot de passe doit contenir au moins une lettre et un chiffre.');
  }

  const fb = await getFirebase();
  if (fb) {
    try {
      const cred = await fb.authMod.createUserWithEmailAndPassword(fb.auth, cleanEmail, password);
      await fb.authMod.updateProfile(cred.user, { displayName: cleanUsername });
      const ref = fb.fsMod.doc(fb.db, 'users', cred.user.uid);
      await fb.fsMod.setDoc(ref, {
        username: cleanUsername,
        email: cleanEmail,
        theme: cleanTheme,
        favorites: [],
        createdAt: Date.now(),
      });
      return {
        user: { id: cred.user.uid, username: cleanUsername, email: cleanEmail, theme: cleanTheme },
        favorites: [],
      };
    } catch (err) {
      throw new Error(mapFirebaseError(err));
    }
  }

  const vault = loadVault();
  const duplicate = vault.users.find(
    (u) => u.email.toLowerCase() === cleanEmail || u.username.toLowerCase() === cleanUsername.toLowerCase()
  );
  if (duplicate) {
    throw new Error(duplicate.email.toLowerCase() === cleanEmail ? 'Cette adresse e-mail est déjà utilisée.' : 'Ce nom d’utilisateur est déjà pris.');
  }

  const { salt, hash, algo } = await hashPassword(password);
  const record = {
    id: `usr_${randomHex(8)}`,
    username: cleanUsername,
    email: cleanEmail,
    passwordSalt: salt,
    passwordHash: hash,
    hashAlgo: algo,
    theme: cleanTheme,
    favorites: [],
    createdAt: Date.now(),
  };
  vault.users.push(record);
  saveVault(vault);
  writeSession(record.id);
  return { user: sanitizeUser(record), favorites: [] };
}

export async function loginAccount({ identifier, password }) {
  const idClean = String(identifier || '').trim();
  if (!idClean || typeof password !== 'string' || !password) {
    throw new Error('Veuillez renseigner votre identifiant et votre mot de passe.');
  }

  const fb = await getFirebase();
  if (fb) {
    try {
      const cred = await fb.authMod.signInWithEmailAndPassword(fb.auth, idClean, password);
      return readFirebaseUserDoc(fb, cred.user);
    } catch (err) {
      throw new Error(mapFirebaseError(err));
    }
  }

  const vault = loadVault();
  const record = vault.users.find(
    (u) => u.email.toLowerCase() === idClean.toLowerCase() || u.username.toLowerCase() === idClean.toLowerCase()
  );
  if (!record) throw new Error('Identifiant ou mot de passe incorrect.');

  const { hash } = await hashPassword(password, record.passwordSalt);
  if (!constantTimeEqualHex(hash, record.passwordHash)) {
    throw new Error('Identifiant ou mot de passe incorrect.');
  }
  writeSession(record.id);
  return {
    user: sanitizeUser(record),
    favorites: Array.isArray(record.favorites) ? record.favorites : [],
  };
}

export async function loginWithGoogle() {
  const fb = await getFirebase();
  if (!fb) {
    throw new Error('Firebase n’est pas configuré dans firebase-config.js.');
  }
  try {
    const provider = new fb.authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await fb.authMod.signInWithPopup(fb.auth, provider);
    return readFirebaseUserDoc(fb, cred.user);
  } catch (err) {
    throw new Error(mapFirebaseError(err));
  }
}

export async function logoutAccount() {
  const fb = await getFirebase();
  if (fb) {
    await fb.authMod.signOut(fb.auth);
    return { ok: true };
  }
  localStorage.removeItem(SESSION_KEY);
  return { ok: true };
}

export async function saveUserTheme(theme) {
  const valid = theme === 'light' ? 'light' : 'dark';
  const fb = await getFirebase();
  if (fb && fb.auth.currentUser) {
    const ref = fb.fsMod.doc(fb.db, 'users', fb.auth.currentUser.uid);
    await fb.fsMod.setDoc(ref, { theme: valid, updatedAt: Date.now() }, { merge: true });
    return { user: { id: fb.auth.currentUser.uid, theme: valid } };
  }

  const { vault, record } = getAuthenticatedRecord();
  if (!record) return { user: null };
  record.theme = valid;
  saveVault(vault);
  return { user: sanitizeUser(record) };
}

export async function addServerFavorite(song) {
  const safeSong = sanitizeSongForStorage(song);
  const fb = await getFirebase();
  if (fb) {
    const fbUser = fb.auth.currentUser;
    if (!fbUser) throw new Error('Connexion requise.');
    const { favorites } = await readFirebaseUserDoc(fb, fbUser);
    const updated = [safeSong, ...favorites.filter((f) => f.id !== safeSong.id)];
    const ref = fb.fsMod.doc(fb.db, 'users', fbUser.uid);
    await fb.fsMod.setDoc(ref, { favorites: updated, updatedAt: Date.now() }, { merge: true });
    return { favorites: updated };
  }

  const { vault, record } = getAuthenticatedRecord();
  if (!record) throw new Error('Connexion requise.');
  record.favorites = [safeSong, ...(record.favorites || []).filter((f) => f.id !== safeSong.id)];
  saveVault(vault);
  return { favorites: record.favorites };
}

export async function deleteServerFavorite(songId) {
  const fb = await getFirebase();
  if (fb) {
    const fbUser = fb.auth.currentUser;
    if (!fbUser) throw new Error('Connexion requise.');
    const { favorites } = await readFirebaseUserDoc(fb, fbUser);
    const updated = favorites.filter((f) => f.id !== String(songId));
    const ref = fb.fsMod.doc(fb.db, 'users', fbUser.uid);
    await fb.fsMod.setDoc(ref, { favorites: updated, updatedAt: Date.now() }, { merge: true });
    return { favorites: updated };
  }

  const { vault, record } = getAuthenticatedRecord();
  if (!record) throw new Error('Connexion requise.');
  record.favorites = (record.favorites || []).filter((f) => f.id !== String(songId));
  saveVault(vault);
  return { favorites: record.favorites };
}

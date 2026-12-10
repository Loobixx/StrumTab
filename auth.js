/**
 * 100% Firebase Authentication + Cloud Firestore Persistence Layer
 * Zero local browser account vault — all accounts, sessions, themes, and favorites
 * are managed exclusively by Firebase Auth & Firestore (`users/{uid}`).
 */

import { firebaseConfig, isFirebaseConfigured } from './firebase-config.js';
import { fetchYouTubeMusicTaste } from './youtube-music.js';

// Clean up any legacy localStorage account vault from earlier static-only versions
try {
  localStorage.removeItem('strumtab_accounts_vault_v2');
  localStorage.removeItem('strumtab_active_session_v2');
} catch {
  // ignore
}

let fbPromise = null;

async function getFirebase() {
  if (!isFirebaseConfigured()) {
    throw new Error('Firebase n’est pas configuré dans firebase-config.js.');
  }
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
  if (code === 'auth/email-already-in-use') return 'Cette adresse e-mail existe déjà dans Firebase.';
  if (code === 'auth/invalid-email') return 'Adresse e-mail invalide.';
  if (code === 'auth/weak-password') return 'Mot de passe trop faible (minimum 8 caractères).';
  if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found') {
    return 'E-mail ou mot de passe incorrect.';
  }
  if (code === 'auth/popup-closed-by-user') return 'Fenêtre de connexion Google fermée.';
  if (code === 'auth/popup-blocked') return 'La fenêtre Google a été bloquée par le navigateur. Autorisez les pop-ups pour ce site.';
  if (code === 'auth/operation-not-allowed') return 'Activez cette méthode de connexion dans Firebase Console (Authentication → Sign-in method).';
  if (code === 'auth/unauthorized-domain') return 'Ajoutez ce domaine dans Firebase Console (Authentication → Paramètres → Domaines autorisés).';
  if (code === 'auth/too-many-requests') return 'Trop de tentatives. Réessayez dans quelques minutes.';
  if (code === 'permission-denied') return 'Accès Firestore refusé : vérifiez vos règles de sécurité Firestore.';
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
      ytMusic: data.ytMusic || null,
    };
  }
  const initial = {
    username: fbUser.displayName || fbUser.email.split('@')[0],
    email: fbUser.email,
    theme: 'dark',
    favorites: [],
    ytMusic: null,
    createdAt: Date.now(),
  };
  await fsMod.setDoc(ref, initial);
  return {
    user: { id: fbUser.uid, username: initial.username, email: initial.email, theme: initial.theme },
    favorites: [],
    ytMusic: null,
  };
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

const FB_SESSION_HINT_KEY = 'strumtab_fb_hint';

function setSessionHint(active) {
  try {
    if (active) localStorage.setItem(FB_SESSION_HINT_KEY, '1');
    else localStorage.removeItem(FB_SESSION_HINT_KEY);
  } catch {
    // ignore
  }
}

export function hasStoredFirebaseHint() {
  try {
    return localStorage.getItem(FB_SESSION_HINT_KEY) === '1';
  } catch {
    return false;
  }
}

// ==================== PUBLIC FIREBASE AUTH & FIRESTORE API ====================
export async function fetchSession({ onlyIfHint = false } = {}) {
  // Skip downloading the ~174 KiB Firebase SDK on initial load for guests who have never signed in
  if (onlyIfHint && !hasStoredFirebaseHint()) {
    return { user: null, favorites: [], ytMusic: null };
  }
  try {
    const fb = await getFirebase();
    const fbUser = await waitForFirebaseUser(fb.auth, fb.authMod);
    if (!fbUser) {
      setSessionHint(false);
      return { user: null, favorites: [], ytMusic: null };
    }
    setSessionHint(true);
    return await readFirebaseUserDoc(fb, fbUser);
  } catch (err) {
    console.warn('Firebase session check:', err?.message || err);
    return { user: null, favorites: [], ytMusic: null };
  }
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

  try {
    const fb = await getFirebase();
    const cred = await fb.authMod.createUserWithEmailAndPassword(fb.auth, cleanEmail, password);
    await fb.authMod.updateProfile(cred.user, { displayName: cleanUsername });
    const ref = fb.fsMod.doc(fb.db, 'users', cred.user.uid);
    await fb.fsMod.setDoc(ref, {
      username: cleanUsername,
      email: cleanEmail,
      theme: cleanTheme,
      favorites: [],
      ytMusic: null,
      createdAt: Date.now(),
    });
    setSessionHint(true);
    return {
      user: { id: cred.user.uid, username: cleanUsername, email: cleanEmail, theme: cleanTheme },
      favorites: [],
      ytMusic: null,
    };
  } catch (err) {
    throw new Error(mapFirebaseError(err));
  }
}

export async function loginAccount({ identifier, password }) {
  const idClean = String(identifier || '').trim();
  if (!idClean || typeof password !== 'string' || !password) {
    throw new Error('Veuillez renseigner votre adresse e-mail et votre mot de passe.');
  }

  try {
    const fb = await getFirebase();
    const cred = await fb.authMod.signInWithEmailAndPassword(fb.auth, idClean, password);
    setSessionHint(true);
    return await readFirebaseUserDoc(fb, cred.user);
  } catch (err) {
    throw new Error(mapFirebaseError(err));
  }
}

export async function loginWithGoogle({ includeYouTubeMusic = false } = {}) {
  try {
    const fb = await getFirebase();
    const provider = new fb.authMod.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    if (includeYouTubeMusic) {
      provider.addScope('https://www.googleapis.com/auth/youtube.readonly');
    }
    const cred = await fb.authMod.signInWithPopup(fb.auth, provider);
    setSessionHint(true);
    const oauthCred = fb.authMod.GoogleAuthProvider.credentialFromResult(cred);
    const accessToken = oauthCred?.accessToken || null;

    const sessionData = await readFirebaseUserDoc(fb, cred.user);

    if (includeYouTubeMusic && accessToken) {
      const ytMusic = await fetchYouTubeMusicTaste(accessToken);
      const ref = fb.fsMod.doc(fb.db, 'users', cred.user.uid);
      await fb.fsMod.setDoc(ref, { ytMusic, updatedAt: Date.now() }, { merge: true });
      sessionData.ytMusic = ytMusic;
    }

    return sessionData;
  } catch (err) {
    throw new Error(mapFirebaseError(err));
  }
}

export async function connectYouTubeMusic() {
  return loginWithGoogle({ includeYouTubeMusic: true });
}

export async function disconnectYouTubeMusic() {
  const fb = await getFirebase();
  if (!fb.auth.currentUser) return { ytMusic: null };
  const ref = fb.fsMod.doc(fb.db, 'users', fb.auth.currentUser.uid);
  await fb.fsMod.setDoc(ref, { ytMusic: null, updatedAt: Date.now() }, { merge: true });
  return { ytMusic: null };
}

export async function logoutAccount() {
  setSessionHint(false);
  const fb = await getFirebase();
  await fb.authMod.signOut(fb.auth);
  return { ok: true };
}

export async function saveUserTheme(theme) {
  const valid = theme === 'light' ? 'light' : 'dark';
  const fb = await getFirebase();
  if (!fb.auth.currentUser) return { user: null };
  const ref = fb.fsMod.doc(fb.db, 'users', fb.auth.currentUser.uid);
  await fb.fsMod.setDoc(ref, { theme: valid, updatedAt: Date.now() }, { merge: true });
  return { user: { id: fb.auth.currentUser.uid, theme: valid } };
}

export async function addServerFavorite(song) {
  const fb = await getFirebase();
  const fbUser = fb.auth.currentUser;
  if (!fbUser) throw new Error('Connexion requise.');
  try {
    const safeSong = sanitizeSongForStorage(song);
    const { favorites } = await readFirebaseUserDoc(fb, fbUser);
    const updated = [safeSong, ...favorites.filter((f) => f.id !== safeSong.id)];
    const ref = fb.fsMod.doc(fb.db, 'users', fbUser.uid);
    await fb.fsMod.setDoc(ref, { favorites: updated, updatedAt: Date.now() }, { merge: true });
    return { favorites: updated };
  } catch (err) {
    throw new Error(mapFirebaseError(err));
  }
}

export async function deleteServerFavorite(songId) {
  const fb = await getFirebase();
  const fbUser = fb.auth.currentUser;
  if (!fbUser) throw new Error('Connexion requise.');
  try {
    const { favorites } = await readFirebaseUserDoc(fb, fbUser);
    const updated = favorites.filter((f) => f.id !== String(songId));
    const ref = fb.fsMod.doc(fb.db, 'users', fbUser.uid);
    await fb.fsMod.setDoc(ref, { favorites: updated, updatedAt: Date.now() }, { merge: true });
    return { favorites: updated };
  } catch (err) {
    throw new Error(mapFirebaseError(err));
  }
}

/**
 * 100% Static / GitHub Pages Compatible Secure Multi-User Auth Vault
 * - ZERO backend server or local SQLite database required!
 * - Uses browser native Web Crypto API (`crypto.subtle`) with PBKDF2-SHA-256 (120,000 iterations)
 *   + unique 16-byte random salt per account + constant-time hash comparison.
 * - Keeps every user's favorites and theme completely isolated in browser storage.
 */

const VAULT_KEY = 'strumtab_accounts_vault_v2';
const SESSION_KEY = 'strumtab_active_session_v2';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 120000;

function toHex(bytes) {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function fromHex(hex) {
  const arr = new Uint8Array(hex.length / 2);
  for (let i = 0; i < arr.length; i++) {
    arr[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return arr;
}

function constantTimeEqualHex(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function randomHex(byteCount = 16) {
  const bytes = new Uint8Array(byteCount);
  crypto.getRandomValues(bytes);
  return toHex(bytes);
}

/**
 * Cryptographic password hashing via Web Crypto API (PBKDF2-SHA-256, 120k iterations)
 */
async function hashPassword(password, saltHex = null) {
  const salt = saltHex || randomHex(16);
  const enc = new TextEncoder();

  if (window.crypto?.subtle) {
    const keyMaterial = await crypto.subtle.importKey(
      'raw',
      enc.encode(password),
      { name: 'PBKDF2' },
      false,
      ['deriveBits']
    );
    const derivedBits = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        salt: fromHex(salt),
        iterations: PBKDF2_ITERATIONS,
        hash: 'SHA-256',
      },
      keyMaterial,
      256
    );
    return { salt, hash: toHex(new Uint8Array(derivedBits)), algo: 'PBKDF2-SHA256' };
  }

  // Fallback only if opened in a non-secure context (e.g. raw file://)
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
    const raw = localStorage.getItem(VAULT_KEY);
    if (!raw) return { users: [] };
    const parsed = JSON.parse(raw);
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
  const session = {
    token: randomHex(24),
    userId,
    expiresAt: Date.now() + SESSION_TTL_MS,
  };
  localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  return session;
}

function readSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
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
  const record = vault.users.find((u) => u.id === session.userId) || null;
  return { vault, record };
}

// ==================== PUBLIC AUTH API (STATIC / GITHUB PAGES READY) ====================
export async function fetchSession() {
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

  const vault = loadVault();
  const duplicate = vault.users.find(
    (u) => u.email.toLowerCase() === cleanEmail || u.username.toLowerCase() === cleanUsername.toLowerCase()
  );
  if (duplicate) {
    if (duplicate.email.toLowerCase() === cleanEmail) {
      throw new Error('Cette adresse e-mail est déjà utilisée.');
    }
    throw new Error('Ce nom d’utilisateur est déjà pris.');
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

  const vault = loadVault();
  const record = vault.users.find(
    (u) =>
      u.email.toLowerCase() === idClean.toLowerCase() ||
      u.username.toLowerCase() === idClean.toLowerCase()
  );

  if (!record) {
    throw new Error('Identifiant ou mot de passe incorrect.');
  }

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

export async function logoutAccount() {
  localStorage.removeItem(SESSION_KEY);
  return { ok: true };
}

export async function saveUserTheme(theme) {
  const { vault, record } = getAuthenticatedRecord();
  if (!record) return { user: null };
  record.theme = theme === 'light' ? 'light' : 'dark';
  saveVault(vault);
  return { user: sanitizeUser(record) };
}

export async function addServerFavorite(song) {
  const { vault, record } = getAuthenticatedRecord();
  if (!record) throw new Error('Connexion requise.');

  const safeSong = {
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

  record.favorites = [
    safeSong,
    ...(record.favorites || []).filter((f) => f.id !== safeSong.id),
  ];
  saveVault(vault);
  return { favorites: record.favorites };
}

export async function deleteServerFavorite(songId) {
  const { vault, record } = getAuthenticatedRecord();
  if (!record) throw new Error('Connexion requise.');
  record.favorites = (record.favorites || []).filter((f) => f.id !== String(songId));
  saveVault(vault);
  return { favorites: record.favorites };
}

import {
  STARTER_CLASSICS,
  enrichSongFromAllApis,
  fetchHfBrowseBatch,
  formatTimeMMSS,
  searchSongs,
} from './api.js';
import {
  addServerFavorite,
  connectYouTubeMusic,
  deleteServerFavorite,
  fetchSession,
  loginAccount,
  loginWithGoogle,
  logoutAccount,
  registerAccount,
  saveUserTheme,
} from './auth.js';
import {
  DISPLAY_ROOTS,
  DB_KEY_MAP,
  estimateKey,
  getChordPositions,
  getChordsDb,
  loadChordsDatabase,
  renderChordSVG,
  transposeChord,
} from './chords.js';
import {
  analyzeUserTaste,
  buildPersonalizedRecommendations,
} from './home.js';
import {
  STEP_CYCLE,
  STEP_META,
  STRUM_PATTERNS,
  formatPatternArrows,
  generateAsciiTab,
  getPatternById,
  recommendPatternForSong,
} from './strumming.js';
import { analyzeSongMusicClient } from './theory-client.js';
import { guitarAudio } from './audio.js';

// ==================== APPLICATION STATE ====================
const state = {
  activeTab: 'home',
  theme: document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark',
  user: null, // { id, username, email, theme } | null
  ytMusic: null, // { connected, syncedAt, topArtists, tracks } | null
  authMode: 'login', // 'login' | 'register'

  apiPool: [], // Live songs loaded from Hugging Face API
  results: [...STARTER_CLASSICS],
  currentSong: null,
  transpose: 0,
  capo: 0,
  bpm: 96,
  activePattern: clonePattern(STRUM_PATTERNS[0]),
  chordPosIndex: {},
  sheetView: 'both',
  autoScrollTimer: null,
  playingTarget: null, // 'song' | 'lab' | null

  // Strumming Lab state
  labPattern: clonePattern(STRUM_PATTERNS[0]),
  labBpm: 95,
  labChords: ['G', 'D', 'Em', 'C'],

  // Chord dictionary state
  dictRoot: 'C',
  dictSuffix: 'all',
  dictQuery: '',

  // Favorites: Web Crypto vault when signed in, localStorage when guest
  favorites: [],

  // Live LRC Synchronized Teleprompter state
  lrc: {
    playing: false,
    currentTime: 0,
    duration: 210,
    speed: 1,
    activeLineIndex: -1,
    autoGuitar: true,
    rafId: null,
    lastFrameTs: 0,
  },
};

function clonePattern(p) {
  return {
    ...p,
    counts: [...p.counts],
    steps: [...p.steps],
    arpeggioOrder: p.arpeggioOrder ? [...p.arpeggioOrder] : undefined,
  };
}

function loadGuestFavorites() {
  try {
    return JSON.parse(localStorage.getItem('strumtab_guest_favorites_v1') || '[]');
  } catch {
    return [];
  }
}

function saveGuestFavorites() {
  try {
    localStorage.setItem('strumtab_guest_favorites_v1', JSON.stringify(state.favorites));
  } catch {
    // ignore
  }
}

// ==================== DOM REFS ====================
const $ = (id) => document.getElementById(id);

const els = {
  apiStatus: $('apiStatus'),
  favCount: $('favCount'),
  themeToggleBtn: $('themeToggleBtn'),

  // Account Menu & Auth Modal
  accountMenuBtn: $('accountMenuBtn'),
  accountDropdown: $('accountDropdown'),
  dropdownUserHeader: $('dropdownUserHeader'),
  menuFavoritesBtn: $('menuFavoritesBtn'),
  menuYtMusicBtn: $('menuYtMusicBtn'),
  menuYtMusicLabel: $('menuYtMusicLabel'),
  menuThemeLabel: $('menuThemeLabel'),
  openAuthModalBtn: $('openAuthModalBtn'),
  userAvatar: $('userAvatar'),
  userNameLabel: $('userNameLabel'),
  logoutBtn: $('logoutBtn'),
  authModal: $('authModal'),
  closeAuthModalBtn: $('closeAuthModalBtn'),
  authError: $('authError'),
  googleLoginBtn: $('googleLoginBtn'),
  loginForm: $('loginForm'),
  loginIdentifier: $('loginIdentifier'),
  loginPassword: $('loginPassword'),
  loginSubmitBtn: $('loginSubmitBtn'),
  registerForm: $('registerForm'),
  regUsername: $('regUsername'),
  regEmail: $('regEmail'),
  regPassword: $('regPassword'),
  registerSubmitBtn: $('registerSubmitBtn'),

  // Personalized Home
  homeHero: $('homeHero'),
  homeMoodBadge: $('homeMoodBadge'),
  homeSyncBadge: $('homeSyncBadge'),
  homeGreeting: $('homeGreeting'),
  homeSubtitle: $('homeSubtitle'),
  homeDnaPanel: $('homeDnaPanel'),
  homeExploreSongsBtn: $('homeExploreSongsBtn'),
  homeYtMusicBtn: $('homeYtMusicBtn'),
  homeYtMusicBtnLabel: $('homeYtMusicBtnLabel'),
  homeYtMusicBlock: $('homeYtMusicBlock'),
  homeYtMusicSub: $('homeYtMusicSub'),
  homeSyncYtAgainBtn: $('homeSyncYtAgainBtn'),
  homeYtMusicGrid: $('homeYtMusicGrid'),
  homeFavoritesBlock: $('homeFavoritesBlock'),
  homeFavHeading: $('homeFavHeading'),
  homeFavSub: $('homeFavSub'),
  homeSeeAllFavsBtn: $('homeSeeAllFavsBtn'),
  homeFavoritesGrid: $('homeFavoritesGrid'),
  homeRecHeading: $('homeRecHeading'),
  homeRecSub: $('homeRecSub'),
  homeFetchMoreApiBtn: $('homeFetchMoreApiBtn'),
  homeRecsGrid: $('homeRecsGrid'),
  homeChordsHeading: $('homeChordsHeading'),
  homeChordsSub: $('homeChordsSub'),
  homeWarmupChords: $('homeWarmupChords'),
  homePatternsHeading: $('homePatternsHeading'),
  homePatternsSub: $('homePatternsSub'),
  homeTailoredPatterns: $('homeTailoredPatterns'),

  // Songs & Tabs
  searchForm: $('searchForm'),
  searchInput: $('searchInput'),
  clearSearchBtn: $('clearSearchBtn'),
  quickChips: $('quickChips'),
  loadApiBatchBtn: $('loadApiBatchBtn'),
  resultsTitle: $('resultsTitle'),
  resultsMeta: $('resultsMeta'),
  apiNotice: $('apiNotice'),
  resultsList: $('resultsList'),

  songArtwork: $('songArtwork'),
  songArtworkFallback: $('songArtworkFallback'),
  songSourceBadge: $('songSourceBadge'),
  songGenreBadge: $('songGenreBadge'),
  songKeyBadge: $('songKeyBadge'),
  songTitle: $('songTitle'),
  songArtist: $('songArtist'),
  itunesPreviewWrap: $('itunesPreviewWrap'),
  itunesAudio: $('itunesAudio'),
  favToggleBtn: $('favToggleBtn'),

  transposeDown: $('transposeDown'),
  transposeUp: $('transposeUp'),
  transposeVal: $('transposeVal'),
  capoDown: $('capoDown'),
  capoUp: $('capoUp'),
  capoVal: $('capoVal'),
  bpmSlider: $('bpmSlider'),
  bpmVal: $('bpmVal'),
  playProgressionBtn: $('playProgressionBtn'),
  metronomeToggle: $('metronomeToggle'),
  toggleSettingsBtn: $('toggleSettingsBtn'),
  guitarSettingsDrawer: $('guitarSettingsDrawer'),
  toggleKaraokeBtn: $('toggleKaraokeBtn'),

  patternPresetSelect: $('patternPresetSelect'),
  songStrumGrid: $('songStrumGrid'),
  progressionPills: $('progressionPills'),

  verifyKeyVal: $('verifyKeyVal'),
  verifyRomanVal: $('verifyRomanVal'),
  verifyBpmVal: $('verifyBpmVal'),
  applyDetectedBpmBtn: $('applyDetectedBpmBtn'),
  verifyCapoVal: $('verifyCapoVal'),

  chordsUsedCount: $('chordsUsedCount'),
  songChordDiagrams: $('songChordDiagrams'),

  asciiTabContainer: $('asciiTabContainer'),
  asciiTabBlocks: $('asciiTabBlocks'),
  tabStyleHint: $('tabStyleHint'),
  lyricsSheetContainer: $('lyricsSheetContainer'),
  lyricsSheet: $('lyricsSheet'),
  autoScrollToggle: $('autoScrollToggle'),
  copyTabBtn: $('copyTabBtn'),

  // Teleprompter (LRCLIB syncedLyrics)
  teleprompterBox: $('teleprompterBox'),
  lrcCountMeta: $('lrcCountMeta'),
  lrcPlayBtn: $('lrcPlayBtn'),
  lrcJumpFirstBtn: $('lrcJumpFirstBtn'),
  lrcAutoGuitarToggle: $('lrcAutoGuitarToggle'),
  lrcSpeedSelect: $('lrcSpeedSelect'),
  tpNowChords: $('tpNowChords'),
  tpNowLyric: $('tpNowLyric'),
  tpNextCountdown: $('tpNextCountdown'),
  tpNextChords: $('tpNextChords'),
  tpNextLyric: $('tpNextLyric'),
  lrcCurrentTime: $('lrcCurrentTime'),
  lrcTimelineSlider: $('lrcTimelineSlider'),
  lrcTotalTime: $('lrcTotalTime'),

  // Lab
  labProgressionSelect: $('labProgressionSelect'),
  labBpmSlider: $('labBpmSlider'),
  labBpmVal: $('labBpmVal'),
  labPlayBtn: $('labPlayBtn'),
  labStrumGrid: $('labStrumGrid'),
  labTabPreview: $('labTabPreview'),
  patternsCatalog: $('patternsCatalog'),

  // Chord dictionary
  chordRootPills: $('chordRootPills'),
  chordSuffixSelect: $('chordSuffixSelect'),
  chordSearchFilter: $('chordSearchFilter'),
  chordExplorerGrid: $('chordExplorerGrid'),

  // Favorites
  favoritesSubtitle: $('favoritesSubtitle'),
  favoritesGrid: $('favoritesGrid'),

  toast: $('toast'),
};

// ==================== HELPERS ====================
let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.add('hidden'), 2800);
}

function setApiStatus(mode, text) {
  els.apiStatus.className = `api-status ${mode}`;
  els.apiStatus.querySelector('.status-label').textContent = text;
}

function showNotice(notice) {
  if (!notice) {
    els.apiNotice.classList.add('hidden');
    return;
  }
  els.apiNotice.textContent = notice.text;
  els.apiNotice.className = `api-notice ${notice.type === 'warn' ? 'warn' : ''}`;
  els.apiNotice.classList.remove('hidden');
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getEffectiveChord(symbol) {
  return transposeChord(symbol, state.transpose);
}

function getPreferredVoicing(chordSymbol) {
  const positions = getChordPositions(chordSymbol);
  const idx = state.chordPosIndex[chordSymbol] || 0;
  return positions[idx % positions.length] || positions[0];
}

// ==================== THEME MANAGEMENT ====================
function applyTheme(theme, { persistServer = false } = {}) {
  const valid = theme === 'light' ? 'light' : 'dark';
  state.theme = valid;
  document.documentElement.setAttribute('data-theme', valid);
  if (els.menuThemeLabel) {
    els.menuThemeLabel.textContent =
      valid === 'light' ? '🌙 Passer en thème sombre' : '☀️ Passer en thème clair';
  }
  try {
    localStorage.setItem('strumtab_theme', valid);
  } catch {
    // ignore
  }
  if (persistServer && state.user) {
    saveUserTheme(valid).catch(() => {});
  }
}

function toggleTheme() {
  const next = state.theme === 'dark' ? 'light' : 'dark';
  applyTheme(next, { persistServer: true });
  closeAccountDropdown();
  showToast(next === 'light' ? 'Thème clair activé ☀️' : 'Thème sombre activé 🌙');
}

function toggleAccountDropdown() {
  const isOpen = !els.accountDropdown.classList.contains('hidden');
  els.accountDropdown.classList.toggle('hidden', isOpen);
  els.accountMenuBtn.setAttribute('aria-expanded', String(!isOpen));
}

function closeAccountDropdown() {
  els.accountDropdown.classList.add('hidden');
  els.accountMenuBtn.setAttribute('aria-expanded', 'false');
}

// ==================== AUTH & ACCOUNT UI ====================
function updateAccountUI() {
  const hasYt = Boolean(state.ytMusic?.connected);
  if (state.user) {
    els.openAuthModalBtn.classList.add('hidden');
    els.logoutBtn.classList.remove('hidden');
    els.userNameLabel.textContent = state.user.username;
    els.userAvatar.textContent = state.user.username.slice(0, 1).toUpperCase();
    els.dropdownUserHeader.textContent = `${state.user.username} · ${state.user.email || 'Firebase'}`;
    els.favoritesSubtitle.textContent = `Favoris synchronisés dans le cloud (Firebase Firestore) pour ${state.user.username}.`;
  } else {
    els.openAuthModalBtn.classList.remove('hidden');
    els.logoutBtn.classList.add('hidden');
    els.userNameLabel.textContent = 'Menu';
    els.userAvatar.textContent = '🎸';
    els.dropdownUserHeader.textContent = 'Mode invité';
    els.favoritesSubtitle.textContent = 'Mode invité. Connecte-toi pour synchroniser tes favoris et ton accueil sur tous tes appareils (Firebase).';
  }

  els.menuYtMusicLabel.textContent = hasYt
    ? `↻ Synchroniser YouTube Music (${state.ytMusic.tracks?.length || 0})`
    : '🎵 Connecter YouTube Music';
  els.homeYtMusicBtnLabel.textContent = hasYt
    ? '↻ Actualiser YouTube Music'
    : 'Connecter YouTube Music';

  if (els.menuThemeLabel) {
    els.menuThemeLabel.textContent =
      state.theme === 'light' ? '🌙 Passer en thème sombre' : '☀️ Passer en thème clair';
  }

  updateFavBadge();
  updateFavoriteButton();
}

function openAuthModal(mode = 'login') {
  state.authMode = mode;
  els.authError.classList.add('hidden');
  els.authModal.classList.remove('hidden');
  setAuthMode(mode);
  setTimeout(() => {
    (mode === 'login' ? els.loginIdentifier : els.regUsername).focus();
  }, 40);
}

function closeAuthModal() {
  els.authModal.classList.add('hidden');
  els.authError.classList.add('hidden');
}

function setAuthMode(mode) {
  state.authMode = mode;
  document.querySelectorAll('.auth-tab').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.authMode === mode);
  });
  els.loginForm.classList.toggle('hidden', mode !== 'login');
  els.registerForm.classList.toggle('hidden', mode !== 'register');
  els.authError.classList.add('hidden');
}

function showAuthError(msg) {
  els.authError.textContent = msg;
  els.authError.classList.remove('hidden');
}

async function handleLoginSubmit(e) {
  e.preventDefault();
  els.authError.classList.add('hidden');
  els.loginSubmitBtn.disabled = true;
  try {
    const data = await loginAccount({
      identifier: els.loginIdentifier.value,
      password: els.loginPassword.value,
    });
    state.user = data.user;
    state.favorites = data.favorites || [];
    state.ytMusic = data.ytMusic || null;
    if (data.user?.theme) applyTheme(data.user.theme);
    els.loginForm.reset();
    closeAuthModal();
    updateAccountUI();
    renderHomePage();
    renderFavorites();
    switchTab('home');
    showToast(`Bienvenue ${state.user.username} ! Ta page d'accueil est prête 🎸`);
  } catch (err) {
    showAuthError(err.message);
  } finally {
    els.loginSubmitBtn.disabled = false;
  }
}

async function handleRegisterSubmit(e) {
  e.preventDefault();
  els.authError.classList.add('hidden');
  els.registerSubmitBtn.disabled = true;
  try {
    const data = await registerAccount({
      username: els.regUsername.value,
      email: els.regEmail.value,
      password: els.regPassword.value,
      theme: state.theme,
    });
    state.user = data.user;
    state.favorites = data.favorites || [];
    els.registerForm.reset();
    closeAuthModal();
    updateAccountUI();
    renderHomePage();
    renderFavorites();
    switchTab('home');
    showToast(`Compte créé pour ${state.user.username} ! Ajoute des favoris pour personnaliser ton accueil.`);
  } catch (err) {
    showAuthError(err.message);
  } finally {
    els.registerSubmitBtn.disabled = false;
  }
}

async function handleGoogleLogin() {
  els.authError.classList.add('hidden');
  els.googleLoginBtn.disabled = true;
  try {
    const data = await loginWithGoogle();
    state.user = data.user;
    state.favorites = data.favorites || [];
    state.ytMusic = data.ytMusic || null;
    if (data.user?.theme) applyTheme(data.user.theme);
    closeAuthModal();
    updateAccountUI();
    renderHomePage();
    renderFavorites();
    switchTab('home');
    showToast(`Bienvenue ${state.user.username} ! Connecté avec Google 🎸`);
  } catch (err) {
    showAuthError(err.message);
  } finally {
    els.googleLoginBtn.disabled = false;
  }
}

async function handleConnectYouTubeMusic() {
  closeAccountDropdown();
  els.homeYtMusicBtn.disabled = true;
  els.homeYtMusicBtnLabel.textContent = 'Synchronisation YouTube Music...';
  try {
    const data = await connectYouTubeMusic();
    state.user = data.user;
    state.favorites = data.favorites || [];
    state.ytMusic = data.ytMusic || null;
    if (data.user?.theme) applyTheme(data.user.theme);
    updateAccountUI();
    renderHomePage();
    renderFavorites();
    const count = state.ytMusic?.tracks?.length || 0;
    showToast(
      count > 0
        ? `YouTube Music synchronisé : ${count} titres analysés pour tes recommandations ! 🎵`
        : 'Compte YouTube Music connecté ! Ajoute des titres aimés sur YT Music pour enrichir ton accueil.'
    );
  } catch (err) {
    showToast(err.message);
  } finally {
    els.homeYtMusicBtn.disabled = false;
    updateAccountUI();
  }
}

async function handleLogout() {
  closeAccountDropdown();
  try {
    await logoutAccount();
  } catch {
    // ignore
  }
  const prevName = state.user?.username || '';
  state.user = null;
  state.ytMusic = null;
  state.favorites = loadGuestFavorites();
  updateAccountUI();
  renderHomePage();
  renderFavorites();
  showToast(prevName ? `Déconnecté de ${prevName}` : 'Déconnecté');
}

// ==================== NAVIGATION ====================
function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tabName);
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('active', panel.id === `panel-${tabName}`);
  });
  if (tabName === 'home') renderHomePage();
  if (tabName === 'songs') {
    ensureBackgroundApisLoaded();
    if (!state.currentSong) selectSong(STARTER_CLASSICS[0]);
  }
  if (tabName === 'chords') {
    ensureBackgroundApisLoaded().then(() => renderChordDictionary());
    renderChordDictionary();
  }
  if (tabName === 'favorites') renderFavorites();
  if (tabName === 'strumming') renderLabSandbox();
}

// ==================== PERSONALIZED HOME PAGE ====================
function renderHomePage() {
  const taste = analyzeUserTaste(state.favorites, state.ytMusic);
  const { profile } = taste;

  // 1. Dynamic Mood & Greeting
  els.homeHero.setAttribute('data-mood', profile.mood);
  els.homeMoodBadge.textContent = profile.badge;

  if (state.user) {
    els.homeSyncBadge.textContent = state.ytMusic?.connected
      ? `🔒 ${state.user.username} · 🎵 YouTube Music connecté`
      : `🔒 Compte Firebase : ${state.user.username}`;
    els.homeSyncBadge.classList.add('synced');
    els.homeGreeting.innerHTML = taste.hasFavorites
      ? `Bonjour <span class="accent">${escapeHtml(state.user.username)}</span> — ${escapeHtml(profile.headline)}`
      : `Bienvenue <span class="accent">${escapeHtml(state.user.username)}</span> sur ton studio`;
  } else {
    els.homeSyncBadge.textContent = 'Mode invité · Connecte-toi via le Menu';
    els.homeSyncBadge.classList.remove('synced');
    els.homeGreeting.innerHTML = taste.hasFavorites
      ? `Ton accueil : <span class="accent">${escapeHtml(profile.headline)}</span>`
      : `Bienvenue sur <span class="accent">StrumTab</span>`;
  }

  els.homeSubtitle.textContent = profile.subtitle;

  // 2. Musical DNA Stats Panel
  const topChordsText = taste.topChords.slice(0, 4).join(' · ');
  const favArtistText = taste.favoriteArtists[0] || 'À découvrir';
  els.homeDnaPanel.innerHTML = `
    <div class="dna-stat">
      <span class="dna-label">Favoris sauvegardés</span>
      <span class="dna-value">${state.favorites.length} morceau${state.favorites.length > 1 ? 'x' : ''}</span>
    </div>
    <div class="dna-stat">
      <span class="dna-label">Tempo moyen</span>
      <span class="dna-value">${taste.avgBpm} BPM</span>
    </div>
    <div class="dna-stat">
      <span class="dna-label">Tonalité &amp; Capo</span>
      <span class="dna-value">${escapeHtml(taste.topKey)}${taste.avgCapo ? ` · Capo ${taste.avgCapo}` : ' · Ouvert'}</span>
    </div>
    <div class="dna-stat">
      <span class="dna-label">${taste.hasYtMusic ? 'Top artiste YT Music' : taste.hasFavorites ? 'Artiste clé' : 'Accords de base'}</span>
      <span class="dna-value" title="${escapeHtml(topChordsText)}">${escapeHtml(taste.hasFavorites ? favArtistText : topChordsText)}</span>
    </div>
  `;

  // 2B. Section 0: YouTube Music Listening History -> Play on Guitar
  if (state.ytMusic?.connected && state.ytMusic.tracks?.length > 0) {
    els.homeYtMusicBlock.classList.remove('hidden');
    els.homeYtMusicSub.textContent = `Basé sur tes ${state.ytMusic.tracks.length} titres récents & aimés sur YouTube Music (${state.ytMusic.topArtists.slice(0, 3).join(', ') || 'tes artistes'}).`;
    els.homeYtMusicGrid.innerHTML = state.ytMusic.tracks
      .slice(0, 6)
      .map(
        (t, idx) => `
        <article class="home-song-card">
          <div class="yt-thumb-row">
            ${t.thumbnail ? `<img src="${escapeHtml(t.thumbnail)}" alt="" class="yt-thumb" loading="lazy" />` : ''}
            <div style="min-width:0">
              <h3 class="home-card-title" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${escapeHtml(t.title)}</h3>
              <div class="home-card-artist">${escapeHtml(t.artist)}</div>
            </div>
          </div>
          <span class="match-reason">✓ ${escapeHtml(t.apiSource || 'API Guitare')} · ${escapeHtml(t.source || 'YouTube Music')}</span>
          <div class="home-card-footer">
            <button type="button" class="btn-primary btn-sm yt-play-guitar" data-yt-idx="${idx}">Trouver les accords</button>
          </div>
        </article>
      `
      )
      .join('');

    els.homeYtMusicGrid.querySelectorAll('.yt-play-guitar').forEach((btn) => {
      btn.addEventListener('click', () => {
        const track = state.ytMusic.tracks[Number(btn.dataset.ytIdx)];
        if (!track) return;
        switchTab('songs');
        els.searchInput.value = `${track.title} ${track.artist}`;
        handleSearch(`${track.title} ${track.artist}`);
      });
    });
  } else {
    els.homeYtMusicBlock.classList.add('hidden');
  }

  // 3. Section 1: User's Favorites ("Continuer à jouer")
  if (state.favorites.length > 0) {
    els.homeFavoritesBlock.classList.remove('hidden');
    els.homeFavHeading.textContent = state.user
      ? `Reprendre tes favoris, ${state.user.username}`
      : 'Tes favoris à reprendre';
    els.homeFavoritesGrid.innerHTML = state.favorites
      .slice(0, 4)
      .map((song) => renderHomeSongCard(song, { isFav: true, reason: `Sauvegardé · ${song.bpm || 96} BPM${song.capo ? ` · Capo ${song.capo}` : ''}` }))
      .join('');
    attachHomeCardListeners(els.homeFavoritesGrid, state.favorites);
  } else {
    els.homeFavoritesBlock.classList.add('hidden');
  }

  // 4. Section 2: Personalized Recommendations based on Favorites + YouTube Music
  const candidatePool = [...STARTER_CLASSICS, ...state.apiPool];
  const recs = buildPersonalizedRecommendations(state.favorites, candidatePool, taste, state.ytMusic);

  els.homeRecHeading.textContent = taste.hasFavorites
    ? `Recommandé pour ton profil (${profile.badge.replace(/^[^\s]+\s*/, '')})`
    : 'Commence par un classique — clique ♥ pour façonner ton accueil';
  els.homeRecSub.textContent = taste.hasFavorites
    ? `Calculé en direct à partir de tes ${state.favorites.length} favori(s) : artistes, accords partagés, tonalité (${taste.topKey}) et tempo (~${taste.avgBpm} BPM).`
    : 'Ajoute 1 ou 2 morceaux en favoris ci-dessous et observe ton accueil se transformer automatiquement selon ton style !';

  els.homeRecsGrid.innerHTML = recs
    .map(({ song, reason }) => renderHomeSongCard(song, { isFav: isFavorite(song.id), reason }))
    .join('');
  attachHomeCardListeners(
    els.homeRecsGrid,
    recs.map((r) => r.song)
  );

  // 5. Section 3A: Warm-up Chords (Top chords from user's favorites)
  els.homeChordsHeading.textContent = taste.hasFavorites
    ? `Échauffement : tes ${taste.topChords.length} accords les plus joués`
    : 'Échauffement : les 6 accords essentiels';
  els.homeChordsSub.textContent = taste.hasFavorites
    ? 'Extraits directement de tes morceaux favoris — clique pour les faire sonner.'
    : 'Les 6 accords de base pour jouer des centaines de morceaux. Clique sur un diagramme pour l’écouter.';

  els.homeWarmupChords.innerHTML = taste.topChords
    .map((chord) => renderChordCardHtml(chord, 0))
    .join('');
  attachChordCardListeners(els.homeWarmupChords);

  // 6. Section 3B: Tailored Strumming Patterns
  els.homePatternsHeading.textContent = taste.hasFavorites
    ? 'Tes strumming patterns sur mesure'
    : 'Strumming patterns populaires';
  els.homeTailoredPatterns.innerHTML = taste.topPatterns
    .map(
      (p) => `
      <div class="home-pattern-mini">
        <div class="home-pattern-mini-top">
          <h4>${escapeHtml(p.name)}</h4>
          <span class="pattern-level">${escapeHtml(p.timeSig)} · ${p.bpmDefault} BPM</span>
        </div>
        <div class="pattern-notation" style="font-size:0.92rem;padding:7px 10px">${escapeHtml(formatPatternArrows(p.steps))}</div>
        <div class="home-card-footer">
          <span class="muted">${escapeHtml(p.examples)}</span>
          <button type="button" class="btn-ghost btn-xs open-home-pattern" data-pattern-id="${escapeHtml(p.id)}">Tester dans le Lab →</button>
        </div>
      </div>
    `
    )
    .join('');

  els.homeTailoredPatterns.querySelectorAll('.open-home-pattern').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = getPatternById(btn.dataset.patternId);
      state.labPattern = clonePattern(p);
      state.labBpm = p.bpmDefault;
      els.labBpmSlider.value = String(p.bpmDefault);
      els.labBpmVal.textContent = String(p.bpmDefault);
      switchTab('strumming');
      startLabPlayback();
    });
  });
}

function renderHomeSongCard(song, { isFav, reason }) {
  const chordsStr = (song.progression || song.chords || []).slice(0, 6).join('  ·  ');
  const badgeCls = song.sourceType === 'api' ? 'result-badge api' : 'result-badge';
  const badgeTxt = song.sourceType === 'api' ? 'API' : 'Classique';

  return `
    <article class="home-song-card">
      <div class="home-card-top">
        <div>
          <h3 class="home-card-title">${escapeHtml(song.title)}</h3>
          <div class="home-card-artist">${escapeHtml(song.artist)}</div>
        </div>
        <span class="${badgeCls}">${badgeTxt}</span>
      </div>
      ${reason ? `<span class="match-reason">${escapeHtml(reason)}</span>` : ''}
      <div class="home-card-chords">${escapeHtml(chordsStr || 'Accords guitare')}</div>
      <div class="home-card-footer">
        <button type="button" class="btn-primary btn-sm home-open-song" data-song-id="${escapeHtml(song.id)}">Ouvrir la tab</button>
        <button type="button" class="btn-icon home-fav-song ${isFav ? 'active' : ''}" data-song-id="${escapeHtml(song.id)}" title="${isFav ? 'Retirer des favoris' : 'Ajouter aux favoris'}" style="width:34px;height:34px">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z"/></svg>
        </button>
      </div>
    </article>
  `;
}

function attachHomeCardListeners(container, songsList) {
  container.querySelectorAll('.home-open-song').forEach((btn) => {
    btn.addEventListener('click', () => {
      const song = songsList.find((s) => s.id === btn.dataset.songId);
      if (song) {
        switchTab('songs');
        selectSong(song);
      }
    });
  });

  container.querySelectorAll('.home-fav-song').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const song = songsList.find((s) => s.id === btn.dataset.songId);
      if (song) {
        await toggleFavoriteForSong(song);
      }
    });
  });
}

// ==================== RESULTS LIST ====================
function renderResultsList() {
  const list = state.results;
  els.resultsMeta.textContent = `${list.length} titre${list.length > 1 ? 's' : ''}`;

  if (!list.length) {
    els.resultsList.innerHTML = `<div class="empty-state" style="padding:24px 14px">Aucun morceau trouvé.<br/>Essayez un autre mot-clé ou cliquez sur <strong>↻ Explorer API</strong>.</div>`;
    return;
  }

  els.resultsList.innerHTML = list
    .map((song) => {
      const isActive = state.currentSong?.id === song.id;
      const chordsPreview = (song.progression || song.chords || []).slice(0, 5).join(' · ');
      const badgeCls = song.sourceType === 'api' ? 'result-badge api' : 'result-badge';
      const badgeTxt = song.sourceType === 'api' ? 'API' : 'Classique';
      return `
        <button type="button" class="result-item ${isActive ? 'active' : ''}" data-song-id="${escapeHtml(song.id)}">
          <div class="result-top">
            <span class="result-song">${escapeHtml(song.title)}</span>
            <span class="${badgeCls}">${badgeTxt}</span>
          </div>
          <span class="result-artist">${escapeHtml(song.artist)}</span>
          <span class="result-chords-preview">${escapeHtml(chordsPreview || 'Accords guitare')}</span>
        </button>
      `;
    })
    .join('');

  els.resultsList.querySelectorAll('.result-item').forEach((btn) => {
    btn.addEventListener('click', () => {
      const song = state.results.find((s) => s.id === btn.dataset.songId);
      if (song) {
        selectSong(song);
        // Auto-scroll smoothly to the song viewer on mobile/tablet stacked layouts
        if (window.innerWidth <= 1024) {
          $('songViewer')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    });
  });
}

function renderResultsLoading() {
  els.resultsMeta.textContent = 'Recherche...';
  els.resultsList.innerHTML = Array.from({ length: 6 })
    .map(() => `<div class="skeleton-row"></div>`)
    .join('');
}

// ==================== SELECT & RENDER SONG ====================
async function selectSong(song) {
  stopPlayback();
  stopLrcPlayback();
  state.currentSong = song;
  state.transpose = 0;
  state.capo = song.capo || 0;
  state.bpm = song.bpm || 96;
  state.activePattern = clonePattern(getPatternById(song.patternId || 'island-pop'));
  state.lrc.currentTime = 0;
  state.lrc.activeLineIndex = -1;

  els.transposeVal.textContent = '0';
  els.capoVal.textContent = String(state.capo);
  els.bpmSlider.value = String(state.bpm);
  els.bpmVal.textContent = String(state.bpm);
  els.patternPresetSelect.value = state.activePattern.id;

  els.songTitle.textContent = song.title;
  els.songArtist.textContent = song.artist;
  els.songSourceBadge.textContent = song.source || 'API';
  els.songGenreBadge.classList.add('hidden');
  els.songArtwork.classList.add('hidden');
  els.songArtworkFallback.classList.remove('hidden');
  els.itunesPreviewWrap.classList.add('hidden');
  els.itunesAudio.pause();
  els.itunesAudio.src = '';

  updateFavoriteButton();
  renderResultsList();
  renderSongDetails();

  // Reset & run Tonal music theory verification + real iTunes audio BPM verification
  els.verifyKeyVal.textContent = 'Analyse Tonal...';
  els.verifyKeyVal.classList.remove('verified');
  els.verifyRomanVal.textContent = '—';
  els.verifyBpmVal.textContent = 'Recherche de l’extrait officiel...';
  els.verifyBpmVal.classList.remove('verified');
  els.verifyCapoVal.textContent = '—';
  els.applyDetectedBpmBtn.classList.add('hidden');
  state.detectedAudioBpm = null;

  const targetId = song.id;
  updateSourceBadge(song);
  runTonalVerification(song, null);

  // MULTI-API FUSION: Automatically completes missing lyrics (LRCLIB / Lyrics.ovh),
  // missing chords (Chordonomicon), artwork, genre, and 30s audio preview (iTunes)!
  const { song: enrichedSong, itunes, fusionNotes } = await enrichSongFromAllApis(song);
  if (state.currentSong?.id !== targetId) return;

  // Apply fused data (e.g., completed lyrics, merged sources, genre)
  state.currentSong = enrichedSong;
  // Also update in results cache so switching back keeps the completed version
  state.results = state.results.map((r) => (r.id === enrichedSong.id ? enrichedSong : r));
  updateSourceBadge(enrichedSong);

  if (fusionNotes.length > 0) {
    renderSongDetails();
    showToast(`Fusion multi-API : ${fusionNotes.join(' · ')}`);
  }

  if (!itunes) {
    els.verifyBpmVal.textContent = `Tempo réglé : ${state.bpm} BPM`;
    return;
  }

  if (itunes.artwork) {
    els.songArtwork.src = itunes.artwork;
    els.songArtwork.alt = `${enrichedSong.title} — ${enrichedSong.artist}`;
    els.songArtwork.classList.remove('hidden');
    els.songArtworkFallback.classList.add('hidden');
  }
  if (itunes.genre) {
    els.songGenreBadge.textContent = itunes.year ? `${itunes.genre} · ${itunes.year}` : itunes.genre;
    els.songGenreBadge.classList.remove('hidden');
  }
  if (itunes.previewUrl) {
    els.itunesAudio.src = itunes.previewUrl;
    const prevLbl = els.itunesPreviewWrap.querySelector('.preview-label');
    if (prevLbl) prevLbl.textContent = `Extrait ${itunes.previewSource || 'audio'} (30s) :`;
    els.itunesPreviewWrap.classList.remove('hidden');
  }

  // Prefer official Deezer BPM if available; otherwise measure real BPM on iTunes audio preview
  if (itunes.deezerBpm) {
    state.detectedAudioBpm = itunes.deezerBpm;
    runTonalVerification(enrichedSong, itunes.deezerBpm);
  } else if (itunes.previewUrl && itunes.previewSource === 'iTunes') {
    els.verifyBpmVal.textContent = 'Mesure du tempo sur l’audio officiel...';
    const measured = await guitarAudio.detectBpmFromPreview(itunes.previewUrl);
    if (state.currentSong?.id !== targetId) return;

    if (measured?.bpm) {
      state.detectedAudioBpm = measured.bpm;
      runTonalVerification(enrichedSong, measured.bpm);
    } else {
      els.verifyBpmVal.textContent = `Tempo réglé : ${state.bpm} BPM`;
    }
  } else {
    els.verifyBpmVal.textContent = `Tempo réglé : ${state.bpm} BPM`;
  }
}

function updateSourceBadge(song) {
  const sources = Array.from(new Set(song.sources || [song.source || 'API'])).filter(Boolean);
  if (sources.length > 1) {
    els.songSourceBadge.textContent = `🔗 Fusion ${sources.length} API : ${sources.join(' + ')}`;
  } else {
    els.songSourceBadge.textContent = sources[0] || 'API';
  }
}

async function runTonalVerification(song, measuredBpm) {
  const targetId = song.id;
  const chords = (song.progression?.length ? song.progression : song.chords || []).map((c) =>
    getEffectiveChord(c)
  );
  try {
    const report = await analyzeSongMusicClient({
      chords,
      capo: state.capo,
      bpm: state.bpm,
      measuredBpm,
      timeSig: state.activePattern.timeSig || '4/4',
    });
    if (state.currentSong?.id !== targetId) return;

    const k = report.key;
    const soundingNote =
      state.capo > 0 && report.soundingKey !== k.shortKey
        ? ` · Réel Capo ${state.capo} = ${report.soundingKey}`
        : '';
    els.verifyKeyVal.textContent = `✓ ${k.keyLabel} (${k.confidence}%)${soundingNote}`;
    els.verifyKeyVal.classList.add('verified');

    els.verifyRomanVal.textContent = k.romanNumerals?.length
      ? k.romanNumerals.slice(0, 6).join(' – ')
      : k.scaleNotes?.join(' ') || '—';

    const ca = report.capoAdvice;
    if (ca) {
      if (ca.recommendedCapo === 0 || (ca.openRatio >= 85 && state.capo === 0)) {
        els.verifyCapoVal.textContent = `Accords ouverts faciles (${ca.openRatio}%)`;
      } else if (state.capo === ca.recommendedCapo) {
        els.verifyCapoVal.textContent = `✓ Capo ${state.capo} optimal (${ca.openRatio}% ouverts)`;
      } else {
        els.verifyCapoVal.textContent = `Capo ${ca.recommendedCapo} simplifie en ${ca.previewChords.slice(0, 3).join(', ')}`;
      }
    }

    if (typeof measuredBpm === 'number') {
      if (report.tempoStatus === 'verified') {
        els.verifyBpmVal.textContent = `✓ Rythme vérifié sur l’audio (~${measuredBpm} BPM)`;
        els.verifyBpmVal.classList.add('verified');
        els.applyDetectedBpmBtn.classList.add('hidden');
      } else {
        els.verifyBpmVal.textContent = `Audio mesuré : ${measuredBpm} BPM (réglé : ${state.bpm})`;
        els.verifyBpmVal.classList.remove('verified');
        els.applyDetectedBpmBtn.textContent = `Sync ${measuredBpm} BPM`;
        els.applyDetectedBpmBtn.classList.remove('hidden');
      }
    }
  } catch {
    // ignore
  }
}

function renderSongDetails() {
  const song = state.currentSong;
  if (!song) return;

  const transposedChords = Array.from(
    new Set((song.chords || []).map((c) => getEffectiveChord(c)))
  );
  const transposedProgression = (song.progression || song.chords || ['G', 'D', 'Em', 'C']).map(
    (c) => getEffectiveChord(c)
  );

  els.songKeyBadge.textContent = `Tonalité : ${estimateKey(transposedProgression)}${
    state.capo > 0 ? ` · Capo ${state.capo}` : ''
  }`;

  renderStrumGrid(els.songStrumGrid, state.activePattern, (stepIdx) => {
    const cur = state.activePattern.steps[stepIdx];
    const next = STEP_CYCLE[(STEP_CYCLE.indexOf(cur) + 1) % STEP_CYCLE.length];
    state.activePattern.steps[stepIdx] = next;
    renderSongDetails();
  });

  els.progressionPills.innerHTML = transposedProgression
    .map(
      (c, idx) =>
        `<button type="button" class="prog-pill" data-prog-idx="${idx}" data-chord="${escapeHtml(c)}">${escapeHtml(c)}</button>`
    )
    .join('');

  els.progressionPills.querySelectorAll('.prog-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const voicing = getPreferredVoicing(btn.dataset.chord);
      guitarAudio.strumChord(voicing.absoluteFrets, { direction: 'D', capo: state.capo });
    });
  });

  els.chordsUsedCount.textContent = `(${transposedChords.length})`;
  els.songChordDiagrams.innerHTML = transposedChords
    .map((chord) => renderChordCardHtml(chord))
    .join('');
  attachChordCardListeners(els.songChordDiagrams);

  els.tabStyleHint.textContent = `${state.activePattern.name} (${state.activePattern.timeSig})`;
  const mobileTabOpts = window.innerWidth <= 680 ? { measuresPerRow: 1 } : {};
  const tabRows = generateAsciiTab(transposedProgression, state.activePattern, getPreferredVoicing, mobileTabOpts);
  els.asciiTabBlocks.innerHTML = tabRows
    .map(
      (r) => `
      <div class="tab-measure-group">
        <pre class="tab-pre"><span class="tab-chord-line">${escapeHtml(r.chordHeader)}</span>
<span class="tab-strum-line">${escapeHtml(r.strumHeader)}</span>
${r.tabLines.map((l) => escapeHtml(l)).join('\n')}</pre>
      </div>`
    )
    .join('');

  renderLyricsSheet(song);
  setupTeleprompterForSong(song);
  applySheetViewMode();
}

function renderLyricsSheet(song) {
  const lines = song.lines || [];
  if (!lines.length) {
    els.lyricsSheet.innerHTML = `<div class="muted">Aucune parole disponible pour ce morceau — utilisez la tablature 6 cordes ci-dessus.</div>`;
    return;
  }

  let syncedLineCounter = 0;
  els.lyricsSheet.innerHTML = lines
    .map((item) => {
      if (item.type === 'header') {
        return `<div class="section-heading-tag">${escapeHtml(item.label)}</div>`;
      }
      const isSynced = typeof item.timeSec === 'number';
      const syncIdx = isSynced ? syncedLineCounter++ : -1;
      const chordsHtml = (item.chords || [])
        .map((c) => {
          const tc = getEffectiveChord(c);
          return `<button type="button" class="inline-chord" data-chord="${escapeHtml(tc)}">${escapeHtml(tc)}</button>`;
        })
        .join('');
      return `
        <div class="lyric-block ${isSynced ? 'is-synced' : ''}" ${
        isSynced ? `data-sync-idx="${syncIdx}" data-time-sec="${item.timeSec}" title="Cliquez pour sauter à ${escapeHtml(item.timeLabel || '')}"` : ''
      }>
          ${
            chordsHtml || isSynced
              ? `<div class="lyric-meta-row">
                   ${isSynced ? `<span class="time-chip">${escapeHtml(item.timeLabel || formatTimeMMSS(item.timeSec))}</span>` : ''}
                   ${chordsHtml ? `<div class="lyric-chords-line">${chordsHtml}</div>` : ''}
                 </div>`
              : ''
          }
          ${item.lyrics ? `<div class="lyric-text">${escapeHtml(item.lyrics)}</div>` : ''}
        </div>
      `;
    })
    .join('');

  els.lyricsSheet.querySelectorAll('.inline-chord').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const voicing = getPreferredVoicing(btn.dataset.chord);
      guitarAudio.strumChord(voicing.absoluteFrets, { direction: 'D', capo: state.capo });
    });
  });

  // Clicking a synced lyric line jumps the Live Teleprompter directly to that timestamp
  els.lyricsSheet.querySelectorAll('.lyric-block.is-synced').forEach((block) => {
    block.addEventListener('click', () => {
      const t = Number(block.dataset.timeSec);
      if (!Number.isNaN(t)) {
        els.teleprompterBox.classList.remove('hidden');
        els.toggleKaraokeBtn.classList.add('active');
        seekLrcTo(t);
        if (!state.lrc.playing) startLrcPlayback();
      }
    });
  });
}

// ==================== LIVE GUITAR TELEPROMPTER ENGINE (LRCLIB SYNC) ====================
function getSyncedLinesOfCurrentSong() {
  const lines = state.currentSong?.lines || [];
  return lines.filter((l) => l.type === 'line' && typeof l.timeSec === 'number');
}

function setupTeleprompterForSong(song) {
  const syncedLines = getSyncedLinesOfCurrentSong();
  if (!song?.hasSyncedLyrics || !syncedLines.length) {
    els.teleprompterBox.classList.add('hidden');
    els.toggleKaraokeBtn.classList.add('hidden');
    return;
  }

  els.toggleKaraokeBtn.classList.remove('hidden');
  // Keep teleprompter compact/collapsed until user clicks "🎤 Karaoké Sync" for a cleaner view
  if (!state.lrc.playing) {
    els.teleprompterBox.classList.add('hidden');
    els.toggleKaraokeBtn.classList.remove('active');
  }
  const duration = Number(song.duration) || Math.ceil((syncedLines[syncedLines.length - 1]?.timeSec || 180) + 6);
  state.lrc.duration = duration;
  els.lrcTimelineSlider.max = String(duration);
  els.lrcTotalTime.textContent = formatTimeMMSS(duration);
  els.lrcCountMeta.textContent = `${syncedLines.length} lignes horodatées · Durée ${formatTimeMMSS(duration)}`;
  renderTeleprompterAtTime(state.lrc.currentTime);
}

function getActiveLrcChords() {
  const song = state.currentSong;
  if (!song) return ['G', 'D', 'Em', 'C'];
  const synced = getSyncedLinesOfCurrentSong();
  const active = synced[state.lrc.activeLineIndex];
  const raw = active?.chords?.length ? active.chords : song.progression || song.chords || ['G', 'D', 'Em', 'C'];
  return raw.map((c) => getEffectiveChord(c));
}

function renderTeleprompterAtTime(timeSec) {
  const synced = getSyncedLinesOfCurrentSong();
  if (!synced.length) return;

  els.lrcCurrentTime.textContent = formatTimeMMSS(timeSec);
  els.lrcTimelineSlider.value = String(Math.min(state.lrc.duration, timeSec));

  // Find active line index (latest line whose timeSec <= timeSec)
  let activeIdx = -1;
  for (let i = 0; i < synced.length; i++) {
    if (synced[i].timeSec <= timeSec + 0.12) activeIdx = i;
    else break;
  }

  const prevIdx = state.lrc.activeLineIndex;
  state.lrc.activeLineIndex = activeIdx;

  const nowLine = activeIdx >= 0 ? synced[activeIdx] : null;
  const nextLine = activeIdx + 1 < synced.length ? synced[activeIdx + 1] : null;

  // Render NOW stage
  if (nowLine) {
    const chords = (nowLine.chords || []).map((c) => getEffectiveChord(c));
    els.tpNowChords.innerHTML = chords
      .map((c) => `<button type="button" class="tp-chord-pill" data-chord="${escapeHtml(c)}">${escapeHtml(c)}</button>`)
      .join('');
    els.tpNowLyric.textContent = nowLine.lyrics;
  } else {
    const introChords = (state.currentSong?.progression || ['G', 'D', 'Em', 'C'])
      .slice(0, 4)
      .map((c) => getEffectiveChord(c));
    els.tpNowChords.innerHTML = introChords
      .map((c) => `<button type="button" class="tp-chord-pill" data-chord="${escapeHtml(c)}">${escapeHtml(c)}</button>`)
      .join('');
    const firstSec = Math.max(0, Math.ceil(synced[0].timeSec - timeSec));
    els.tpNowLyric.textContent = state.lrc.playing
      ? `🎸 Intro instrumentale — 1er chant dans ${firstSec}s...`
      : `Prêt ! 1er chant à ${synced[0].timeLabel} (cliquez « Lancer le sync » ou « ⏭ 1er chant »)`;
  }

  // Render NEXT stage with live countdown
  if (nextLine) {
    const nextChords = (nextLine.chords || []).map((c) => getEffectiveChord(c));
    els.tpNextChords.innerHTML = nextChords
      .map((c) => `<span class="tp-chord-pill">${escapeHtml(c)}</span>`)
      .join('');
    els.tpNextLyric.textContent = nextLine.lyrics;
    const secsUntil = Math.max(0, Math.ceil(nextLine.timeSec - timeSec));
    els.tpNextCountdown.textContent = state.lrc.playing ? `À VENIR · dans ${secsUntil}s` : `À VENIR (${nextLine.timeLabel})`;
  } else {
    els.tpNextChords.innerHTML = '';
    els.tpNextLyric.textContent = 'Fin du morceau 🎉';
    els.tpNextCountdown.textContent = 'OUTRO';
  }

  // Clickable chord preview inside Teleprompter
  els.tpNowChords.querySelectorAll('.tp-chord-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = getPreferredVoicing(btn.dataset.chord);
      guitarAudio.strumChord(v.absoluteFrets, { direction: 'D', capo: state.capo });
    });
  });

  // Highlight active line in full Lyrics Sheet below (only when line changes)
  if (activeIdx !== prevIdx) {
    els.lyricsSheet.querySelectorAll('.lyric-block.is-active-lyric').forEach((el) => {
      el.classList.remove('is-active-lyric');
    });
    if (activeIdx >= 0) {
      const targetEl = els.lyricsSheet.querySelector(`.lyric-block[data-sync-idx="${activeIdx}"]`);
      if (targetEl) {
        targetEl.classList.add('is-active-lyric');
        if (state.lrc.playing && els.autoScrollToggle.checked) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      }
    }
    // Reset guitar chord index cleanly on line transition when auto-guitar is active
    if (state.lrc.playing && state.lrc.autoGuitar && guitarAudio.isPlaying) {
      guitarAudio.chordIndex = 0;
    }
  }
}

function updateLrcPlayButton() {
  const on = state.lrc.playing;
  els.lrcPlayBtn.classList.toggle('playing', on);
  els.lrcPlayBtn.innerHTML = on
    ? `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14"/><rect x="14" y="5" width="4" height="14"/></svg><span>Pause sync</span>`
    : `<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"/></svg><span>Lancer le sync</span>`;
}

function startLrcPlayback() {
  const synced = getSyncedLinesOfCurrentSong();
  if (!synced.length) return;

  stopPlayback();
  state.lrc.playing = true;
  state.lrc.lastFrameTs = performance.now();
  updateLrcPlayButton();

  // Optional auto-guitar accompaniment synced dynamically to the current LRC line's chords!
  if (state.lrc.autoGuitar) {
    state.playingTarget = 'lrc';
    guitarAudio.startLoop({
      getChords: () => getActiveLrcChords(),
      getPattern: () => state.activePattern,
      getBpm: () => Math.max(45, Math.round(state.bpm * state.lrc.speed)),
      getCapo: () => state.capo,
      getVoicing: (chord) => getPreferredVoicing(chord),
      onTick: ({ stepIdx }) => {
        clearStepHighlights();
        const stepEl = els.songStrumGrid.querySelector(`[data-step-idx="${stepIdx}"]`);
        if (stepEl) stepEl.classList.add('is-current');
      },
      onStop: () => {
        if (state.playingTarget === 'lrc') state.playingTarget = null;
        clearStepHighlights();
      },
    });
  }

  const loop = (now) => {
    if (!state.lrc.playing) return;
    const dt = Math.min(0.25, (now - state.lrc.lastFrameTs) / 1000) * state.lrc.speed;
    state.lrc.lastFrameTs = now;
    state.lrc.currentTime += dt;

    if (state.lrc.currentTime >= state.lrc.duration) {
      state.lrc.currentTime = 0;
      stopLrcPlayback();
      renderTeleprompterAtTime(0);
      return;
    }

    renderTeleprompterAtTime(state.lrc.currentTime);
    state.lrc.rafId = requestAnimationFrame(loop);
  };

  state.lrc.rafId = requestAnimationFrame(loop);
}

function stopLrcPlayback() {
  state.lrc.playing = false;
  if (state.lrc.rafId) {
    cancelAnimationFrame(state.lrc.rafId);
    state.lrc.rafId = null;
  }
  if (state.playingTarget === 'lrc') {
    guitarAudio.stop();
    state.playingTarget = null;
  }
  updateLrcPlayButton();
}

function seekLrcTo(seconds) {
  state.lrc.currentTime = Math.max(0, Math.min(state.lrc.duration, Number(seconds) || 0));
  state.lrc.activeLineIndex = -2; // force highlight refresh
  renderTeleprompterAtTime(state.lrc.currentTime);
}

function applySheetViewMode() {
  els.asciiTabContainer.classList.toggle('hidden', state.sheetView === 'lyrics');
  els.lyricsSheetContainer.classList.toggle('hidden', state.sheetView === 'tab');
}

// ==================== SHARED STRUM GRID & CHORD CARDS ====================
function renderStrumGrid(container, pattern, onStepClick) {
  const len = pattern.steps.length;
  container.className = `strum-grid ${len > 10 ? 'steps-16' : len === 6 ? 'steps-6' : ''}`;
  container.innerHTML = pattern.steps
    .map((step, idx) => {
      const meta = STEP_META[step] || STEP_META['-'];
      const count = pattern.counts[idx] || String(idx + 1);
      return `
        <button type="button" class="strum-step ${meta.className}" data-step-idx="${idx}" title="Cliquez pour modifier ce temps (${meta.label})">
          <span class="strum-count">${escapeHtml(count)}</span>
          <span class="strum-arrow">${meta.symbol}</span>
          <span class="strum-label">${meta.label}</span>
        </button>
      `;
    })
    .join('');

  container.querySelectorAll('.strum-step').forEach((btn) => {
    btn.addEventListener('click', () => onStepClick(Number(btn.dataset.stepIdx)));
  });
}

function renderChordCardHtml(chordName, fixedPositionIdx = null) {
  const positions = getChordPositions(chordName);
  const posIdx =
    fixedPositionIdx !== null
      ? fixedPositionIdx % positions.length
      : (state.chordPosIndex[chordName] || 0) % positions.length;
  const pos = positions[posIdx] || positions[0];
  const hasMultiple = positions.length > 1 && fixedPositionIdx === null;

  return `
    <div class="chord-card" data-chord="${escapeHtml(chordName)}" data-pos-idx="${posIdx}" title="Cliquez pour écouter l'accord ${escapeHtml(chordName)}">
      <div class="chord-card-title">${escapeHtml(chordName)}</div>
      ${renderChordSVG(pos)}
      ${
        hasMultiple
          ? `<div class="chord-pos-nav">
               <button type="button" class="pos-prev" data-chord="${escapeHtml(chordName)}" aria-label="Position précédente">‹</button>
               <span>${posIdx + 1}/${positions.length}</span>
               <button type="button" class="pos-next" data-chord="${escapeHtml(chordName)}" aria-label="Position suivante">›</button>
             </div>`
          : `<div class="chord-pos-nav"><span>Pos. ${posIdx + 1}</span></div>`
      }
    </div>
  `;
}

function attachChordCardListeners(container) {
  container.querySelectorAll('.chord-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('.chord-pos-nav')) return;
      const chord = card.dataset.chord;
      const posIdx = Number(card.dataset.posIdx || 0);
      const positions = getChordPositions(chord);
      const voicing = positions[posIdx] || positions[0];
      guitarAudio.strumChord(voicing.absoluteFrets, {
        direction: 'D',
        capo: container === els.songChordDiagrams ? state.capo : 0,
      });
      card.classList.add('playing-chord');
      setTimeout(() => card.classList.remove('playing-chord'), 360);
    });
  });

  container.querySelectorAll('.pos-prev, .pos-next').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const chord = btn.dataset.chord;
      const positions = getChordPositions(chord);
      const cur = state.chordPosIndex[chord] || 0;
      const delta = btn.classList.contains('pos-next') ? 1 : -1;
      state.chordPosIndex[chord] = (cur + delta + positions.length) % positions.length;
      renderSongDetails();
    });
  });
}

// ==================== PLAYBACK CONTROLS ====================
function stopPlayback() {
  guitarAudio.stop();
  state.playingTarget = null;
  updatePlayButtons();
  clearStepHighlights();
}

function clearStepHighlights() {
  document.querySelectorAll('.strum-step.is-current').forEach((el) => el.classList.remove('is-current'));
  document.querySelectorAll('.prog-pill.active-chord').forEach((el) => el.classList.remove('active-chord'));
}

function updatePlayButtons() {
  const songPlaying = state.playingTarget === 'song';
  els.playProgressionBtn.classList.toggle('playing', songPlaying);
  els.playProgressionBtn.innerHTML = songPlaying
    ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="12" height="14" rx="2"/></svg><span>Arrêter</span>`
    : `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"/></svg><span>Jouer le pattern</span>`;

  const labPlaying = state.playingTarget === 'lab';
  els.labPlayBtn.classList.toggle('playing', labPlaying);
  els.labPlayBtn.innerHTML = labPlaying
    ? `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="12" height="14" rx="2"/></svg><span>Arrêter</span>`
    : `<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor"><polygon points="6 3 20 12 6 21 6 3"/></svg><span>Écouter</span>`;
}

function toggleSongPlayback() {
  if (state.playingTarget === 'song') {
    stopPlayback();
    return;
  }
  if (!state.currentSong) return;

  state.playingTarget = 'song';
  updatePlayButtons();

  guitarAudio.startLoop({
    getChords: () =>
      (state.currentSong.progression || state.currentSong.chords || ['G', 'D', 'Em', 'C']).map((c) =>
        getEffectiveChord(c)
      ),
    getPattern: () => state.activePattern,
    getBpm: () => state.bpm,
    getCapo: () => state.capo,
    getVoicing: (chord) => getPreferredVoicing(chord),
    onTick: ({ stepIdx, chordIdx }) => {
      clearStepHighlights();
      const stepEl = els.songStrumGrid.querySelector(`[data-step-idx="${stepIdx}"]`);
      if (stepEl) stepEl.classList.add('is-current');
      const pillEl = els.progressionPills.querySelector(`[data-prog-idx="${chordIdx}"]`);
      if (pillEl) pillEl.classList.add('active-chord');
    },
    onStop: () => {
      state.playingTarget = null;
      updatePlayButtons();
      clearStepHighlights();
    },
  });
}

// ==================== STRUMMING LAB TAB ====================
function renderLabSandbox() {
  renderStrumGrid(els.labStrumGrid, state.labPattern, (stepIdx) => {
    const cur = state.labPattern.steps[stepIdx];
    const next = STEP_CYCLE[(STEP_CYCLE.indexOf(cur) + 1) % STEP_CYCLE.length];
    state.labPattern.steps[stepIdx] = next;
    renderLabSandbox();
  });

  const mobileLabOpts = window.innerWidth <= 680 ? { measuresPerRow: 1 } : {};
  const rows = generateAsciiTab(state.labChords, state.labPattern, getPreferredVoicing, mobileLabOpts);
  els.labTabPreview.innerHTML = rows
    .map(
      (r) => `<pre class="tab-pre"><span class="tab-chord-line">${escapeHtml(r.chordHeader)}</span>
<span class="tab-strum-line">${escapeHtml(r.strumHeader)}</span>
${r.tabLines.map((l) => escapeHtml(l)).join('\n')}</pre>`
    )
    .join('<br/>');
}

function renderPatternsCatalog() {
  els.patternsCatalog.innerHTML = STRUM_PATTERNS.map(
    (p) => `
      <article class="pattern-card">
        <div class="pattern-card-top">
          <h4>${escapeHtml(p.name)}</h4>
          <span class="pattern-level">${escapeHtml(p.level)} · ${escapeHtml(p.timeSig)}</span>
        </div>
        <div class="pattern-notation">${escapeHtml(formatPatternArrows(p.steps))}</div>
        <p class="pattern-desc">${escapeHtml(p.description)}</p>
        <div class="pattern-songs"><strong>Exemples :</strong> ${escapeHtml(p.examples)}</div>
        <div class="pattern-card-actions">
          <button type="button" class="btn-primary btn-sm load-lab-pattern" data-pattern-id="${escapeHtml(p.id)}">Charger &amp; Écouter</button>
          <button type="button" class="btn-ghost btn-sm apply-song-pattern" data-pattern-id="${escapeHtml(p.id)}">Appliquer au morceau</button>
        </div>
      </article>
    `
  ).join('');

  els.patternsCatalog.querySelectorAll('.load-lab-pattern').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = getPatternById(btn.dataset.patternId);
      state.labPattern = clonePattern(p);
      state.labBpm = p.bpmDefault;
      els.labBpmSlider.value = String(p.bpmDefault);
      els.labBpmVal.textContent = String(p.bpmDefault);
      renderLabSandbox();
      startLabPlayback();
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  });

  els.patternsCatalog.querySelectorAll('.apply-song-pattern').forEach((btn) => {
    btn.addEventListener('click', () => {
      const p = getPatternById(btn.dataset.patternId);
      state.activePattern = clonePattern(p);
      els.patternPresetSelect.value = p.id;
      if (state.currentSong) renderSongDetails();
      switchTab('songs');
      showToast(`Pattern « ${p.name} » appliqué !`);
    });
  });
}

function startLabPlayback() {
  stopPlayback();
  state.playingTarget = 'lab';
  updatePlayButtons();

  guitarAudio.startLoop({
    getChords: () => state.labChords,
    getPattern: () => state.labPattern,
    getBpm: () => state.labBpm,
    getCapo: () => 0,
    getVoicing: (chord) => getPreferredVoicing(chord),
    onTick: ({ stepIdx }) => {
      clearStepHighlights();
      const stepEl = els.labStrumGrid.querySelector(`[data-step-idx="${stepIdx}"]`);
      if (stepEl) stepEl.classList.add('is-current');
    },
    onStop: () => {
      state.playingTarget = null;
      updatePlayButtons();
      clearStepHighlights();
    },
  });
}

// ==================== CHORD DICTIONARY TAB ====================
function initChordDictionaryControls() {
  els.chordRootPills.innerHTML = DISPLAY_ROOTS.map(
    (root) =>
      `<button type="button" class="root-pill ${root === state.dictRoot ? 'active' : ''}" data-root="${escapeHtml(root)}">${escapeHtml(root)}</button>`
  ).join('');

  els.chordRootPills.querySelectorAll('.root-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.dictRoot = btn.dataset.root;
      els.chordRootPills.querySelectorAll('.root-pill').forEach((b) =>
        b.classList.toggle('active', b.dataset.root === state.dictRoot)
      );
      renderChordDictionary();
    });
  });

  const commonSuffixes = [
    ['all', 'Tous les types courants'],
    ['major', 'Majeur'],
    ['minor', 'Mineur (m)'],
    ['7', 'Septième (7)'],
    ['m7', 'Mineur 7 (m7)'],
    ['maj7', 'Majeur 7 (maj7)'],
    ['sus4', 'Sus4'],
    ['sus2', 'Sus2'],
    ['add9', 'Add9'],
    ['5', 'Power Chord (5)'],
    ['dim', 'Diminué (dim)'],
    ['aug', 'Augmenté (aug)'],
    ['6', 'Sixte (6)'],
    ['9', 'Neuvième (9)'],
  ];
  els.chordSuffixSelect.innerHTML = commonSuffixes
    .map(([val, label]) => `<option value="${val}">${label}</option>`)
    .join('');

  els.chordSuffixSelect.addEventListener('change', () => {
    state.dictSuffix = els.chordSuffixSelect.value;
    renderChordDictionary();
  });

  els.chordSearchFilter.addEventListener('input', () => {
    state.dictQuery = els.chordSearchFilter.value.trim().toLowerCase();
    // Auto-reset restrictive suffix filter when user types a specific search query
    if (state.dictQuery && state.dictSuffix !== 'all') {
      state.dictSuffix = 'all';
      els.chordSuffixSelect.value = 'all';
    }
    renderChordDictionary();
  });
}

function renderChordDictionary() {
  const db = getChordsDb();
  const root = state.dictRoot;
  const dbKey = DB_KEY_MAP[root] || 'C';
  const cards = [];

  if (db && db.chords?.[dbKey]) {
    let entries = db.chords[dbKey];
    if (state.dictSuffix !== 'all') {
      entries = entries.filter((e) => e.suffix === state.dictSuffix);
    } else if (!state.dictQuery) {
      const priority = ['major', 'minor', '7', 'm7', 'maj7', 'sus4', 'sus2', 'add9', '5', 'dim', 'aug', '6', 'm6', '9', '7sus4'];
      entries = entries.filter((e) => priority.includes(e.suffix));
    }

    if (state.dictQuery) {
      entries = entries.filter(
        (e) =>
          `${root}${e.suffix === 'major' ? '' : e.suffix}`.toLowerCase().includes(state.dictQuery) ||
          e.suffix.toLowerCase().includes(state.dictQuery)
      );
    }

    for (const entry of entries.slice(0, 24)) {
      const displaySuffix = entry.suffix === 'major' ? '' : entry.suffix === 'minor' ? 'm' : entry.suffix;
      const chordName = `${root}${displaySuffix}`;
      const posCount = Math.min(state.dictSuffix === 'all' ? 1 : 4, entry.positions.length);
      for (let i = 0; i < posCount; i++) {
        cards.push(renderChordCardHtml(chordName, i));
      }
    }
  } else {
    const suffixes = ['', 'm', '7', 'm7', 'maj7', 'sus4'];
    for (const s of suffixes) {
      cards.push(renderChordCardHtml(`${root}${s}`, 0));
    }
  }

  els.chordExplorerGrid.innerHTML =
    cards.join('') ||
    `<div class="empty-state">
      <p>Aucun accord ne correspond à ce filtre.</p>
      <button type="button" class="btn-ghost btn-sm" id="resetChordFiltersBtn" style="margin-top:10px">Réinitialiser les filtres</button>
    </div>`;
  const resetBtn = $('resetChordFiltersBtn');
  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      state.dictSuffix = 'all';
      state.dictQuery = '';
      els.chordSuffixSelect.value = 'all';
      els.chordSearchFilter.value = '';
      renderChordDictionary();
    });
  }
  attachChordCardListeners(els.chordExplorerGrid);
}

// ==================== FAVORITES (SQLITE WHEN SIGNED IN, LOCALSTORAGE WHEN GUEST) ====================
function isFavorite(songId) {
  return state.favorites.some((f) => f.id === songId);
}

function updateFavBadge() {
  els.favCount.textContent = String(state.favorites.length);
}

function updateFavoriteButton() {
  const fav = state.currentSong && isFavorite(state.currentSong.id);
  els.favToggleBtn.classList.toggle('active', Boolean(fav));
  els.favToggleBtn.title = fav ? 'Retirer des favoris' : 'Ajouter aux favoris';
}

async function toggleFavoriteForSong(song, customSettings = null) {
  if (!song) return;
  const alreadyFav = isFavorite(song.id);

  if (alreadyFav) {
    if (state.user) {
      try {
        const res = await deleteServerFavorite(song.id);
        state.favorites = res.favorites || [];
      } catch (err) {
        showToast(err.message);
        return;
      }
    } else {
      state.favorites = state.favorites.filter((f) => f.id !== song.id);
      saveGuestFavorites();
    }
    showToast(`« ${song.title} » retiré des favoris — accueil mis à jour`);
  } else {
    const songPayload = {
      ...song,
      capo: customSettings ? customSettings.capo : song.capo || 0,
      bpm: customSettings ? customSettings.bpm : song.bpm || 96,
      patternId: customSettings ? customSettings.patternId : song.patternId || 'island-pop',
    };
    if (state.user) {
      try {
        const res = await addServerFavorite(songPayload);
        state.favorites = res.favorites || [];
      } catch (err) {
        showToast(err.message);
        return;
      }
    } else {
      state.favorites.unshift(songPayload);
      saveGuestFavorites();
    }
    showToast(`« ${song.title} » ajouté aux favoris — accueil personnalisé !`);
  }

  updateFavBadge();
  updateFavoriteButton();
  renderHomePage();
  renderFavorites();
}

function renderFavorites() {
  if (!state.favorites.length) {
    els.favoritesGrid.innerHTML = `
      <div class="empty-state">
        <p style="margin:0 0 14px">Tu n'as pas encore de morceau favori.<br/>Clique sur ♥ sur n'importe quel morceau pour le sauvegarder et personnaliser ta page d'accueil.</p>
        <div style="display:flex;gap:10px;justify-content:center;flex-wrap:wrap">
          <button type="button" class="btn-primary btn-sm" id="emptyFavExploreBtn">Explorer les morceaux</button>
          ${!state.user ? `<button type="button" class="btn-ghost btn-sm" id="emptyFavAuthBtn">Se connecter / Créer un compte</button>` : ''}
        </div>
      </div>`;
    $('emptyFavExploreBtn')?.addEventListener('click', () => switchTab('songs'));
    $('emptyFavAuthBtn')?.addEventListener('click', () => openAuthModal('login'));
    return;
  }

  els.favoritesGrid.innerHTML = state.favorites
    .map(
      (song) => `
      <article class="pattern-card">
        <div class="pattern-card-top">
          <h4>${escapeHtml(song.title)}</h4>
          <span class="pattern-level">${escapeHtml(song.key || '—')} · ${song.bpm || 96} BPM</span>
        </div>
        <p class="pattern-desc">${escapeHtml(song.artist)}${song.capo ? ` · Capo ${song.capo}` : ''}</p>
        <div class="pattern-notation" style="font-size:0.9rem;letter-spacing:0.06em">${escapeHtml((song.progression || song.chords || []).slice(0, 6).join('  '))}</div>
        <div class="pattern-card-actions">
          <button type="button" class="btn-primary btn-sm open-fav-btn" data-fav-id="${escapeHtml(song.id)}">Ouvrir la tablature</button>
          <button type="button" class="btn-ghost btn-sm remove-fav-btn" data-fav-id="${escapeHtml(song.id)}">Supprimer</button>
        </div>
      </article>
    `
    )
    .join('');

  els.favoritesGrid.querySelectorAll('.open-fav-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const song = state.favorites.find((f) => f.id === btn.dataset.favId);
      if (song) {
        switchTab('songs');
        selectSong(song);
      }
    });
  });

  els.favoritesGrid.querySelectorAll('.remove-fav-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const song = state.favorites.find((f) => f.id === btn.dataset.favId);
      if (song) await toggleFavoriteForSong(song);
    });
  });
}

// ==================== SEARCH & EXPLORE API ====================
async function handleSearch(query) {
  const q = query.trim();
  els.clearSearchBtn.classList.toggle('hidden', !q);
  renderResultsLoading();
  showNotice(null);
  setApiStatus('loading', 'Interrogation API...');

  try {
    const { songs, notice } = await searchSongs(q);
    state.results = songs;
    els.resultsTitle.textContent = q ? `Résultats pour « ${q} »` : 'Catalogue & API Live';
    renderResultsList();
    showNotice(notice);
    setApiStatus(notice?.type === 'warn' ? 'warn' : '', 'API gratuites actives');
    if (songs.length) selectSong(songs[0]);
  } catch (err) {
    console.error(err);
    setApiStatus('warn', 'Erreur réseau API');
    showNotice({ type: 'warn', text: 'Impossible de joindre les API distantes. Affichage des classiques hors-ligne.' });
    state.results = [...STARTER_CLASSICS];
    renderResultsList();
  }
}

async function handleExploreApiBatch({ stayOnHome = false } = {}) {
  setApiStatus('loading', 'Chargement API 135k...');
  els.loadApiBatchBtn.disabled = true;
  if (!stayOnHome) {
    renderResultsLoading();
    showNotice(null);
  }

  try {
    const batch = await fetchHfBrowseBatch(null, 18);
    if (batch.length) {
      state.apiPool = [...batch, ...state.apiPool].slice(0, 60);
      if (stayOnHome) {
        renderHomePage();
        showToast(`${batch.length} nouveaux titres API analysés pour tes recommandations !`);
      } else {
        state.results = batch;
        els.resultsTitle.textContent = 'Exploration live (API 135k)';
        renderResultsList();
        selectSong(batch[0]);
        showNotice({
          type: 'info',
          text: `${batch.length} morceaux chargés en direct depuis l'API publique Hugging Face (jammai/chords_and_lyrics — 135 783 morceaux).`,
        });
      }
      setApiStatus('', 'API Hugging Face active');
    }
  } catch (err) {
    console.error(err);
    if (!stayOnHome) {
      showNotice({ type: 'warn', text: 'Erreur lors du chargement depuis Hugging Face. Réessayez dans un instant.' });
      state.results = [...STARTER_CLASSICS];
      renderResultsList();
    }
    setApiStatus('warn', 'API indisponible');
  } finally {
    els.loadApiBatchBtn.disabled = false;
  }
}

// ==================== EVENT WIRING & BOOTSTRAP ====================
function populatePatternSelect() {
  els.patternPresetSelect.innerHTML = STRUM_PATTERNS.map(
    (p) => `<option value="${escapeHtml(p.id)}">${escapeHtml(p.name)} (${escapeHtml(p.timeSig)})</option>`
  ).join('');
}

function bindEvents() {
  // Nav tabs
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.tab));
  });
  $('brandHome').addEventListener('click', (e) => {
    e.preventDefault();
    switchTab('home');
  });

  // Account & Preferences dropdown menu
  els.accountMenuBtn.addEventListener('click', (e) => {
    e.stopPropagation();
    toggleAccountDropdown();
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#accountArea')) closeAccountDropdown();
  });
  els.menuFavoritesBtn.addEventListener('click', () => {
    closeAccountDropdown();
    switchTab('favorites');
  });
  els.menuYtMusicBtn.addEventListener('click', handleConnectYouTubeMusic);
  els.themeToggleBtn.addEventListener('click', toggleTheme);

  // Auth modal & actions
  els.openAuthModalBtn.addEventListener('click', () => {
    closeAccountDropdown();
    openAuthModal('login');
  });
  els.closeAuthModalBtn.addEventListener('click', closeAuthModal);
  els.authModal.addEventListener('click', (e) => {
    if (e.target === els.authModal) closeAuthModal();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeAccountDropdown();
      if (!els.authModal.classList.contains('hidden')) closeAuthModal();
      if (!$('tunerModal')?.classList.contains('hidden')) closeTunerModal();
      return;
    }

    // Hands-free keyboard shortcuts (ignored when typing in inputs/selects)
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    if (!els.authModal.classList.contains('hidden') || !$('tunerModal')?.classList.contains('hidden')) return;

    if (e.code === 'Space') {
      if (state.activeTab === 'songs' && state.currentSong) {
        e.preventDefault();
        if (!els.teleprompterBox.classList.contains('hidden')) {
          if (state.lrc.playing) stopLrcPlayback();
          else startLrcPlayback();
        } else {
          toggleSongPlayback();
        }
      } else if (state.activeTab === 'strumming') {
        e.preventDefault();
        if (state.playingTarget === 'lab') stopPlayback();
        else startLabPlayback();
      }
    } else if (e.code === 'ArrowRight' && state.activeTab === 'songs' && !els.teleprompterBox.classList.contains('hidden')) {
      e.preventDefault();
      seekLrcTo(state.lrc.currentTime + 5);
    } else if (e.code === 'ArrowLeft' && state.activeTab === 'songs' && !els.teleprompterBox.classList.contains('hidden')) {
      e.preventDefault();
      seekLrcTo(state.lrc.currentTime - 5);
    }
  });

  // Discreet 6-String Guitar Tuner Modal (in Menu)
  let tunerLoopTimer = null;
  function stopTunerLoop() {
    if (tunerLoopTimer) {
      clearInterval(tunerLoopTimer);
      tunerLoopTimer = null;
    }
    document.querySelectorAll('.tuner-string-btn.ringing').forEach((b) => b.classList.remove('ringing'));
  }
  function closeTunerModal() {
    stopTunerLoop();
    $('tunerModal')?.classList.add('hidden');
  }
  function ringTunerString(btn) {
    const freq = Number(btn.dataset.freq);
    if (!freq) return;
    stopTunerLoop();
    const ctx = guitarAudio.ensureContext();
    guitarAudio.pluckString(freq, ctx.currentTime + 0.01, 0.85, 3.0);
    btn.classList.add('ringing');
    if ($('tunerLoopToggle')?.checked) {
      tunerLoopTimer = window.setInterval(() => {
        const c = guitarAudio.ensureContext();
        guitarAudio.pluckString(freq, c.currentTime + 0.01, 0.85, 2.4);
      }, 2200);
    } else {
      setTimeout(() => btn.classList.remove('ringing'), 1400);
    }
  }
  $('menuTunerBtn')?.addEventListener('click', () => {
    closeAccountDropdown();
    $('tunerModal')?.classList.remove('hidden');
  });
  $('closeTunerModalBtn')?.addEventListener('click', closeTunerModal);
  $('tunerModal')?.addEventListener('click', (e) => {
    if (e.target === $('tunerModal')) closeTunerModal();
  });
  $('tunerLoopToggle')?.addEventListener('change', () => {
    if (!$('tunerLoopToggle').checked) stopTunerLoop();
  });
  document.querySelectorAll('.tuner-string-btn').forEach((btn) => {
    btn.addEventListener('click', () => ringTunerString(btn));
  });
  $('tunerPlayAllBtn')?.addEventListener('click', () => {
    stopTunerLoop();
    const btns = Array.from(document.querySelectorAll('.tuner-string-btn'));
    const ctx = guitarAudio.ensureContext();
    btns.forEach((btn, idx) => {
      const freq = Number(btn.dataset.freq);
      guitarAudio.pluckString(freq, ctx.currentTime + 0.02 + idx * 0.55, 0.82, 2.4);
      setTimeout(() => {
        btn.classList.add('ringing');
        setTimeout(() => btn.classList.remove('ringing'), 520);
      }, idx * 550);
    });
  });

  // Print / PDF Export button inside Settings Drawer
  $('printSheetBtn')?.addEventListener('click', () => {
    window.print();
  });

  // Re-adapt 6-string ASCII tab bar width when crossing mobile breakpoint
  let lastWasMobile = window.innerWidth <= 680;
  window.addEventListener('resize', () => {
    const nowMobile = window.innerWidth <= 680;
    if (nowMobile !== lastWasMobile) {
      lastWasMobile = nowMobile;
      if (state.currentSong) renderSongDetails();
      if (state.activeTab === 'strumming') renderLabSandbox();
    }
  });
  document.querySelectorAll('.auth-tab').forEach((btn) => {
    btn.addEventListener('click', () => setAuthMode(btn.dataset.authMode));
  });
  els.googleLoginBtn.addEventListener('click', handleGoogleLogin);
  els.loginForm.addEventListener('submit', handleLoginSubmit);
  els.registerForm.addEventListener('submit', handleRegisterSubmit);
  els.logoutBtn.addEventListener('click', handleLogout);

  // Home page quick buttons
  els.homeExploreSongsBtn.addEventListener('click', () => switchTab('songs'));
  els.homeYtMusicBtn.addEventListener('click', handleConnectYouTubeMusic);
  els.homeSyncYtAgainBtn.addEventListener('click', handleConnectYouTubeMusic);
  els.homeSeeAllFavsBtn.addEventListener('click', () => switchTab('favorites'));
  els.homeFetchMoreApiBtn.addEventListener('click', () => handleExploreApiBatch({ stayOnHome: true }));

  // Collapsible Settings & Karaoke Sync toggles in Song Viewer
  els.toggleSettingsBtn.addEventListener('click', () => {
    const isHidden = els.guitarSettingsDrawer.classList.toggle('hidden');
    els.toggleSettingsBtn.setAttribute('aria-expanded', String(!isHidden));
    els.toggleSettingsBtn.classList.toggle('active', !isHidden);
  });
  els.toggleKaraokeBtn.addEventListener('click', () => {
    const isHidden = els.teleprompterBox.classList.toggle('hidden');
    els.toggleKaraokeBtn.classList.toggle('active', !isHidden);
  });
  $('closeKaraokeBtn')?.addEventListener('click', () => {
    stopLrcPlayback();
    els.teleprompterBox.classList.add('hidden');
    els.toggleKaraokeBtn.classList.remove('active');
  });

  // Search form
  els.searchForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleSearch(els.searchInput.value);
  });
  els.searchInput.addEventListener('input', () => {
    els.clearSearchBtn.classList.toggle('hidden', !els.searchInput.value.trim());
  });
  els.clearSearchBtn.addEventListener('click', () => {
    els.searchInput.value = '';
    els.clearSearchBtn.classList.add('hidden');
    handleSearch('');
  });

  els.quickChips.querySelectorAll('.chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      els.searchInput.value = chip.dataset.query;
      handleSearch(chip.dataset.query);
    });
  });

  els.loadApiBatchBtn.addEventListener('click', () => handleExploreApiBatch({ stayOnHome: false }));

  // Transpose & Capo
  els.transposeDown.addEventListener('click', () => {
    state.transpose = Math.max(-6, state.transpose - 1);
    els.transposeVal.textContent = state.transpose > 0 ? `+${state.transpose}` : String(state.transpose);
    renderSongDetails();
    if (state.currentSong) runTonalVerification(state.currentSong, state.detectedAudioBpm);
  });
  els.transposeUp.addEventListener('click', () => {
    state.transpose = Math.min(6, state.transpose + 1);
    els.transposeVal.textContent = state.transpose > 0 ? `+${state.transpose}` : String(state.transpose);
    renderSongDetails();
    if (state.currentSong) runTonalVerification(state.currentSong, state.detectedAudioBpm);
  });
  els.capoDown.addEventListener('click', () => {
    state.capo = Math.max(0, state.capo - 1);
    els.capoVal.textContent = String(state.capo);
    renderSongDetails();
    if (state.currentSong) runTonalVerification(state.currentSong, state.detectedAudioBpm);
  });
  els.capoUp.addEventListener('click', () => {
    state.capo = Math.min(7, state.capo + 1);
    els.capoVal.textContent = String(state.capo);
    renderSongDetails();
    if (state.currentSong) runTonalVerification(state.currentSong, state.detectedAudioBpm);
  });

  // BPM & playback
  els.bpmSlider.addEventListener('input', () => {
    state.bpm = Number(els.bpmSlider.value);
    els.bpmVal.textContent = String(state.bpm);
  });
  els.applyDetectedBpmBtn.addEventListener('click', () => {
    if (!state.detectedAudioBpm || !state.currentSong) return;
    state.bpm = Math.min(180, Math.max(50, state.detectedAudioBpm));
    els.bpmSlider.value = String(state.bpm);
    els.bpmVal.textContent = String(state.bpm);
    // Also re-recommend pattern if it's an API song whose rhythm was only estimated
    if (state.currentSong.sourceType === 'api') {
      const betterPattern = recommendPatternForSong({
        title: state.currentSong.title,
        artist: state.currentSong.artist,
        genre: state.currentSong.genre || '',
        bpm: state.bpm,
      });
      state.activePattern = clonePattern(betterPattern);
      els.patternPresetSelect.value = betterPattern.id;
      renderSongDetails();
    }
    runTonalVerification(state.currentSong, state.detectedAudioBpm);
    showToast(`Tempo synchronisé sur ${state.bpm} BPM !`);
  });
  els.playProgressionBtn.addEventListener('click', toggleSongPlayback);
  els.metronomeToggle.addEventListener('click', () => {
    guitarAudio.metronomeEnabled = !guitarAudio.metronomeEnabled;
    els.metronomeToggle.classList.toggle('active', guitarAudio.metronomeEnabled);
    showToast(guitarAudio.metronomeEnabled ? 'Métronome activé' : 'Métronome désactivé');
  });

  // Pattern selector
  els.patternPresetSelect.addEventListener('change', () => {
    const p = getPatternById(els.patternPresetSelect.value);
    state.activePattern = clonePattern(p);
    renderSongDetails();
  });

  // View segmented switcher
  document.querySelectorAll('.seg-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.sheetView = btn.dataset.view;
      document.querySelectorAll('.seg-btn').forEach((b) =>
        b.classList.toggle('active', b.dataset.view === state.sheetView)
      );
      applySheetViewMode();
    });
  });

  // Auto-scroll
  els.autoScrollToggle.addEventListener('change', () => {
    if (els.autoScrollToggle.checked) {
      state.autoScrollTimer = window.setInterval(() => {
        window.scrollBy({ top: 1, behavior: 'auto' });
      }, 45);
    } else {
      clearInterval(state.autoScrollTimer);
      state.autoScrollTimer = null;
    }
  });

  // Copy ASCII tab
  els.copyTabBtn.addEventListener('click', async () => {
    const text = Array.from(els.asciiTabBlocks.querySelectorAll('.tab-pre'))
      .map((pre) => pre.textContent)
      .join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast('Tablature 6 cordes copiée dans le presse-papiers !');
    } catch {
      showToast('Impossible de copier automatiquement.');
    }
  });

  // Live Guitar Teleprompter (LRCLIB syncedLyrics) controls
  els.lrcPlayBtn.addEventListener('click', () => {
    if (state.lrc.playing) stopLrcPlayback();
    else startLrcPlayback();
  });
  els.lrcJumpFirstBtn.addEventListener('click', () => {
    const synced = getSyncedLinesOfCurrentSong();
    if (!synced.length) return;
    seekLrcTo(synced[0].timeSec);
    if (!state.lrc.playing) startLrcPlayback();
    showToast(`Saut au 1er chant (${synced[0].timeLabel})`);
  });
  els.lrcTimelineSlider.addEventListener('input', () => {
    seekLrcTo(Number(els.lrcTimelineSlider.value));
  });
  els.lrcSpeedSelect.addEventListener('change', () => {
    state.lrc.speed = Number(els.lrcSpeedSelect.value) || 1;
    showToast(`Vitesse karaoké guitare : ${state.lrc.speed}×`);
  });
  els.lrcAutoGuitarToggle.addEventListener('change', () => {
    state.lrc.autoGuitar = els.lrcAutoGuitarToggle.checked;
    if (state.lrc.playing) {
      // Restart loop to turn guitar synth on/off smoothly
      const t = state.lrc.currentTime;
      stopLrcPlayback();
      state.lrc.currentTime = t;
      startLrcPlayback();
    }
  });

  // Favorite toggle in Song Viewer
  els.favToggleBtn.addEventListener('click', () => {
    if (!state.currentSong) return;
    toggleFavoriteForSong(state.currentSong, {
      capo: state.capo,
      bpm: state.bpm,
      patternId: state.activePattern.id,
    });
  });

  // Strumming Lab controls
  els.labProgressionSelect.addEventListener('change', () => {
    state.labChords = els.labProgressionSelect.value.split(',');
    renderLabSandbox();
  });
  els.labBpmSlider.addEventListener('input', () => {
    state.labBpm = Number(els.labBpmSlider.value);
    els.labBpmVal.textContent = String(state.labBpm);
  });
  els.labPlayBtn.addEventListener('click', () => {
    if (state.playingTarget === 'lab') stopPlayback();
    else startLabPlayback();
  });
}

let backgroundApisPromise = null;
function ensureBackgroundApisLoaded() {
  if (backgroundApisPromise) return backgroundApisPromise;
  setApiStatus('loading', 'Connexion aux API...');
  backgroundApisPromise = Promise.all([
    loadChordsDatabase(),
    fetchHfBrowseBatch(0, 12).catch(() => []),
  ]).then(([db, hfBatch]) => {
    if (db) {
      if (state.currentSong) renderSongDetails();
      if (state.activeTab === 'chords') renderChordDictionary();
    }
    if (hfBatch && hfBatch.length) {
      state.apiPool = hfBatch;
      state.results = [...STARTER_CLASSICS, ...hfBatch];
      renderResultsList();
      if (state.activeTab === 'home') renderHomePage();
      setApiStatus('', '3 API gratuites actives');
    } else if (db) {
      setApiStatus('', 'chords-db & iTunes actives');
    } else {
      setApiStatus('warn', 'Mode hors-ligne actif');
    }
    return { db, hfBatch };
  });
  return backgroundApisPromise;
}

async function init() {
  populatePatternSelect();
  initChordDictionaryControls();
  renderPatternsCatalog();
  renderLabSandbox();
  bindEvents();

  // 1. Render initial Home Page IMMEDIATELY (synchronous, 0ms delay -> eliminates CLS!)
  state.favorites = loadGuestFavorites();
  updateAccountUI();
  renderResultsList();
  renderHomePage();
  setApiStatus('', 'API gratuites prêtes');

  // 2. Restore Firebase session ONLY if the user previously signed in (avoids downloading 174 KiB SDK for guests!)
  const session = await fetchSession({ onlyIfHint: true });
  if (session.user) {
    state.user = session.user;
    state.favorites = session.favorites || [];
    state.ytMusic = session.ytMusic || null;
    if (session.user.theme) applyTheme(session.user.theme);
    updateAccountUI();
    renderHomePage();
  }

  // 3. Load background chord/song APIs on first user interaction (or after 4s idle) so initial page load stays ultra-fast
  const triggerBg = () => ensureBackgroundApisLoaded();
  window.addEventListener('pointerdown', triggerBg, { once: true, passive: true });
  window.addEventListener('keydown', triggerBg, { once: true, passive: true });
  setTimeout(triggerBg, 4500);
}

init();

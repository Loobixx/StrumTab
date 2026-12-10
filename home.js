/**
 * Personalized Home Page Engine
 * Dynamically computes each user's musical DNA, visual mood, warm-up chords,
 * tailored strumming patterns, and song recommendations strictly from their favorites.
 */

import { STRUM_PATTERNS, getPatternById } from './strumming.js';

const MOOD_PROFILES = {
  rock: {
    mood: 'rock',
    badge: '⚡ Studio Rock & Énergie',
    headline: 'Ambiance Rock & Riffs puissants',
    subtitle: 'Tes favoris privilégient les rythmiques dynamiques et les riffs marqués. Voici tes morceaux, accords clés et nouveaux défis rock.',
    recommendedPatterns: ['grunge-chuck', 'rock-driving', 'wonderwall'],
  },
  ballad: {
    mood: 'ballad',
    badge: '🌙 Studio Ballade & 6/8',
    headline: 'Ambiance Ballade, Arpèges & Douceur',
    subtitle: 'Ton répertoire respire les ballades acoustiques et les mesures 6/8. Voici une sélection douce et mélodique taillée pour ton jeu.',
    recommendedPatterns: ['waltz-68', 'ballad-slow', 'arpeggio-folk'],
  },
  reggae: {
    mood: 'reggae',
    badge: '🌿 Studio Reggae & Contretemps',
    headline: 'Ambiance Reggae, Skank & Groove',
    subtitle: 'Tes favoris mettent les contretemps et le groove décontracté à l’honneur. Échauffe-toi sur tes accords et teste nos patterns syncopés.',
    recommendedPatterns: ['reggae-skank', 'island-pop', 'pop-chuck'],
  },
  latin: {
    mood: 'latin',
    badge: '☀️ Studio Rumba & Acoustique',
    headline: 'Ambiance Rumba, Flamenco & Accords riches',
    subtitle: 'Tes favoris aiment les rythmes ensoleillés et les progressions riches. Retrouve tes suites d’accords et des patterns percussifs.',
    recommendedPatterns: ['rumba-latin', 'arpeggio-folk', 'island-pop'],
  },
  funk: {
    mood: 'funk',
    badge: '🎛️ Studio Funk & Syncopes',
    headline: 'Ambiance Funk, 16e & Précision rythmique',
    subtitle: 'Tu aimes le groove et la main droite précise ! Travaille tes syncopes et découvre de nouveaux titres rythmés.',
    recommendedPatterns: ['funk-16th', 'pop-chuck', 'wonderwall'],
  },
  folk: {
    mood: 'folk',
    badge: '🔥 Studio Folk & Feu de Camp',
    headline: 'Ambiance Folk, Pop & Guitare Acoustique',
    subtitle: 'Un profil polyvalent autour des grands accords ouverts et des rythmes feu de camp. Parfait pour enchaîner les classiques !',
    recommendedPatterns: ['island-pop', 'pop-chuck', 'country-boom'],
  },
  discovery: {
    mood: 'discovery',
    badge: '🎸 Studio Découverte',
    headline: 'Prêt à gratter ?',
    subtitle: 'Ajoute des morceaux en favoris (♥) pour débloquer ton profil musical unique, tes accords d’échauffement et des recommandations sur mesure.',
    recommendedPatterns: ['island-pop', 'ballad-slow', 'rock-driving'],
  },
};

function classifyMoodFromFavorite(song) {
  const pid = song.patternId || '';
  const text = `${song.title || ''} ${song.artist || ''} ${song.genre || ''}`.toLowerCase();

  if (pid === 'rock-driving' || pid === 'grunge-chuck' || /nirvana|rock|punk|grunge|zombie|cranberries|metal|ac\/dc/.test(text)) return 'rock';
  if (pid === 'waltz-68' || pid === 'ballad-slow' || pid === 'arpeggio-folk' || /hallelujah|perfect|let it be|ballad|adele|cohen/.test(text)) return 'ballad';
  if (pid === 'reggae-skank' || /reggae|marley|ska|dub/.test(text)) return 'reggae';
  if (pid === 'rumba-latin' || /latin|rumba|hotel california|spanish|flamenco/.test(text)) return 'latin';
  if (pid === 'funk-16th' || /funk|disco|daft punk|groove/.test(text)) return 'funk';
  if (pid === 'wonderwall' && (song.bpm || 90) >= 85) return 'rock';
  return 'folk';
}

/**
 * Analyze a user's favorites list to build their unique Home Page profile
 */
export function analyzeUserTaste(favorites = [], ytMusic = null) {
  const hasYt = Boolean(ytMusic?.connected && (ytMusic.tracks?.length || ytMusic.topArtists?.length));
  if (!favorites.length && !hasYt) {
    return {
      hasFavorites: false,
      hasYtMusic: false,
      profile: MOOD_PROFILES.discovery,
      avgBpm: 96,
      topKey: 'G',
      avgCapo: 0,
      topChords: ['G', 'D', 'Em', 'C', 'Am', 'F'],
      topPatterns: MOOD_PROFILES.discovery.recommendedPatterns.map(getPatternById),
      favoriteArtists: [],
      chordCounts: {},
      patternCounts: {},
    };
  }

  const moodScores = {};
  const chordCounts = {};
  const keyCounts = {};
  const patternCounts = {};
  const artistCounts = {};
  let bpmSum = 0;
  let capoSum = 0;

  for (const song of favorites) {
    const m = classifyMoodFromFavorite(song);
    moodScores[m] = (moodScores[m] || 0) + 1.5;

    bpmSum += Number(song.bpm) || 96;
    capoSum += Number(song.capo) || 0;

    if (song.key && song.key !== '—') {
      keyCounts[song.key] = (keyCounts[song.key] || 0) + 1;
    }
    if (song.patternId) {
      patternCounts[song.patternId] = (patternCounts[song.patternId] || 0) + 1;
    }
    if (song.artist) {
      artistCounts[song.artist] = (artistCounts[song.artist] || 0) + 1;
    }

    const songChords = song.chords?.length ? song.chords : song.progression || [];
    for (const c of songChords) {
      if (c) chordCounts[c] = (chordCounts[c] || 0) + 1;
    }
  }

  // Factor in YouTube Music listening taste (artists & tracks)
  if (hasYt) {
    for (const t of ytMusic.tracks || []) {
      const m = classifyMoodFromFavorite({ title: t.title, artist: t.artist });
      moodScores[m] = (moodScores[m] || 0) + 0.8;
      if (t.artist && t.artist !== 'Artiste') {
        artistCounts[t.artist] = (artistCounts[t.artist] || 0) + 1;
      }
    }
  }

  const dominantMood =
    Object.entries(moodScores).sort((a, b) => b[1] - a[1])[0]?.[0] || 'folk';
  const profile = MOOD_PROFILES[dominantMood] || MOOD_PROFILES.folk;

  const avgBpm = favorites.length ? Math.round(bpmSum / favorites.length) : 96;
  const avgCapo = favorites.length ? Math.round(capoSum / favorites.length) : 0;
  const topKey =
    Object.entries(keyCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || 'G';

  const topChords = Object.entries(chordCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([c]) => c);

  const favoriteArtists = Object.entries(artistCounts)
    .sort((a, b) => b[1] - a[1])
    .map(([a]) => a);

  const rankedPatternIds = Array.from(
    new Set([
      ...Object.entries(patternCounts)
        .sort((a, b) => b[1] - a[1])
        .map(([id]) => id),
      ...profile.recommendedPatterns,
    ])
  ).slice(0, 3);

  const topPatterns = rankedPatternIds.map(getPatternById);

  return {
    hasFavorites: favorites.length > 0 || hasYt,
    hasYtMusic: hasYt,
    profile,
    avgBpm,
    topKey,
    avgCapo,
    topChords: topChords.length ? topChords : ['G', 'D', 'Em', 'C', 'Am', 'F'],
    topPatterns,
    favoriteArtists,
    chordCounts,
    patternCounts,
  };
}

/**
 * Rank candidate songs specifically for this user's favorites + YouTube Music listening history
 */
export function buildPersonalizedRecommendations(favorites, candidatePool, taste, ytMusic = null) {
  const favIds = new Set(favorites.map((f) => f.id));
  const favTitles = new Set(favorites.map((f) => `${f.artist}::${f.title}`.toLowerCase()));
  const favArtistSet = new Set(favorites.map((f) => (f.artist || '').toLowerCase()));
  const ytArtists = (ytMusic?.topArtists || []).map((a) => a.toLowerCase());
  const ytTitles = (ytMusic?.tracks || []).map((t) => (t.title || '').toLowerCase());
  const favChordSet = new Set(Object.keys(taste.chordCounts || {}));
  const favPatternSet = new Set(Object.keys(taste.patternCounts || {}));

  const seen = new Set();
  const candidates = [];
  for (const s of candidatePool) {
    const key = `${s.artist}::${s.title}`.toLowerCase();
    if (favIds.has(s.id) || favTitles.has(key) || seen.has(key)) continue;
    seen.add(key);
    candidates.push(s);
  }

  if (!taste.hasFavorites && !taste.hasYtMusic) {
    return candidates.slice(0, 6).map((song) => ({
      song,
      score: 1,
      reason: song.sourceType === 'api' ? 'En direct de l’API 135k' : 'Classique idéal pour débuter',
    }));
  }

  const scored = candidates.map((song) => {
    let score = 0;
    const reasons = [];
    const artistLower = (song.artist || '').toLowerCase();
    const titleLower = (song.title || '').toLowerCase();

    // 0. Direct YouTube Music match!
    if (ytTitles.some((yt) => yt.length > 3 && (titleLower.includes(yt) || yt.includes(titleLower)))) {
      score += 10;
      reasons.push('🎵 Dans tes écoutes YouTube Music');
    } else if (ytArtists.some((ya) => ya.length > 2 && (artistLower.includes(ya) || ya.includes(artistLower)))) {
      score += 7.5;
      reasons.push(`🎵 Artiste écouté sur YouTube Music (${song.artist})`);
    }

    // 1. Favorite Artist match
    if (favArtistSet.has(artistLower)) {
      score += 6;
      reasons.push(`Même artiste que tes favoris (${song.artist})`);
    }

    // 2. Shared chords overlap
    const songChords = Array.from(new Set(song.chords || song.progression || []));
    const shared = songChords.filter((c) => favChordSet.has(c));
    if (shared.length > 0) {
      score += Math.min(6, shared.length * 1.5);
      reasons.push(`${shared.length} accord${shared.length > 1 ? 's' : ''} en commun (${shared.slice(0, 3).join(', ')})`);
    }

    // 3. Same strumming pattern or mood
    if (favPatternSet.has(song.patternId)) {
      const pName = getPatternById(song.patternId).name.split('(')[0].trim();
      score += 4;
      reasons.push(`Même rythme : ${pName}`);
    } else if (classifyMoodFromFavorite(song) === taste.profile.mood) {
      score += 2.5;
      reasons.push(`Style compatible (${taste.profile.badge.replace(/^[^\s]+\s*/, '')})`);
    }

    // 4. Key & tempo proximity
    if (song.key && song.key === taste.topKey) {
      score += 2;
      if (!reasons.length) reasons.push(`Même tonalité (${song.key})`);
    }
    if (song.bpm && Math.abs(song.bpm - taste.avgBpm) <= 16) {
      score += 1.5;
      if (!reasons.length) reasons.push(`Tempo similaire (~${song.bpm} BPM)`);
    }

    if (song.sourceType === 'api') score += 0.4;

    return {
      song,
      score,
      reason: reasons[0] || `Dans l’esprit de tes écoutes (${STRUM_PATTERNS.find((p) => p.id === song.patternId)?.timeSig || '4/4'})`,
    };
  });

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, 6);
}

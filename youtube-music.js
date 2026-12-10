/**
 * YouTube Music Integration (via official YouTube Data API v3 + Google OAuth token from Firebase)
 * Strictly filters out regular YouTube videos (vlogs, podcasts, shorts, tutorials, mixes)
 * and keeps ONLY real music tracks verified to be available in our guitar/lyrics APIs.
 */

import { STARTER_CLASSICS } from './api.js';

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

const NON_SONG_REGEX =
  /\b(vlog|podcast|interview|tuto|tutorial|r[ée]action|reaction|gameplay|let'?s\s*play|episode|ep\.?\s*\d+|full\s*album|1\s*hour|10\s*hours|best\s*of|compilation|megamix|dj\s*set|trailer|teaser|review|unboxing|commentary|behind\s*the\s*scenes|making\s*of|shorts?|stream|rediff|replay|top\s*\d+|documentaire|documentary|conf[ée]rence)\b/i;

/**
 * Parse ISO-8601 YouTube duration (e.g. "PT3M42S") into total seconds
 */
export function parseIsoDuration(iso) {
  if (!iso || typeof iso !== 'string') return 0;
  const m = iso.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!m) return 0;
  return (parseInt(m[1] || '0', 10) * 3600) + (parseInt(m[2] || '0', 10) * 60) + parseInt(m[3] || '0', 10);
}

/**
 * Clean a YouTube Music / YouTube video title + channel into a clean { artist, title } pair
 */
export function parseYouTubeMusicTrack(rawTitle = '', rawChannel = '') {
  const cleanChannel = String(rawChannel || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .replace(/\s*Official$/i, '')
    .trim();

  let title = String(rawTitle || '')
    .replace(/\s*[\(\[]\s*(official|music\s*video|clip\s*officiel|lyric\s*video|lyrics|paroles|audio|hd|4k|remastered|live|visualizer|explicit|radio\s*edit|feat\.?[^\)\]]*|ft\.?[^\)\]]*)[^\)\]]*[\)\]]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();

  let artist = cleanChannel;

  // If title is formatted as "Artist - Song Title"
  const dashMatch = title.match(/^([^-–—]{2,45})\s*[-–—]\s*(.{2,80})$/);
  if (dashMatch) {
    artist = dashMatch[1].trim();
    title = dashMatch[2].trim();
  }

  return {
    artist: artist || 'Artiste',
    title: title || rawTitle.trim(),
  };
}

/**
 * Strict check: MUST be YouTube categoryId "10" (Music) OR official "- Topic" / VEVO channel,
 * between 60s and 9min (no Shorts, no 1h mixes/podcasts), and must not match non-song video keywords.
 */
export function isStrictMusicVideo(item) {
  const sn = item?.snippet;
  if (!sn?.title) return false;

  const isMusicCategory = sn.categoryId === '10';
  const isOfficialMusicChannel = /(-\s*Topic|VEVO)$/i.test(sn.channelTitle || '');
  if (!isMusicCategory && !isOfficialMusicChannel) return false;

  if (NON_SONG_REGEX.test(sn.title) || NON_SONG_REGEX.test(sn.channelTitle || '')) {
    return false;
  }

  // Filter out Shorts (< 60s) and mixes/podcasts/full albums (> 9 min)
  const durationSec = parseIsoDuration(item?.contentDetails?.duration);
  if (durationSec > 0 && (durationSec < 60 || durationSec > 540)) {
    return false;
  }

  return true;
}

function normStr(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/**
 * Verify that a YouTube Music track is ACTUALLY available in our guitar/lyrics APIs
 * (Starter Classics OR LRCLIB API with real lyrics/syncedLyrics).
 * Returns { available: true, apiSource } or { available: false }.
 */
export async function verifyTrackInGuitarApis(track) {
  const tNorm = normStr(track.title);
  const aNorm = normStr(track.artist);
  if (!tNorm || tNorm.length < 2) return { available: false };

  // 1. Instant match against verified Starter Classics
  const classicHit = STARTER_CLASSICS.find((c) => {
    const ct = normStr(c.title);
    const ca = normStr(c.artist);
    return (ct === tNorm || ct.includes(tNorm) || tNorm.includes(ct)) &&
      (!aNorm || ca.includes(aNorm) || aNorm.includes(ca.split(' ')[0]));
  });
  if (classicHit) {
    return { available: true, apiSource: 'Classique Guitare', matchedTitle: classicHit.title, matchedArtist: classicHit.artist };
  }

  // 2. Verify live availability on LRCLIB API (guarantees real song + lyrics/sync)
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4000);
    const url = `https://lrclib.net/api/search?track_name=${encodeURIComponent(track.title)}&artist_name=${encodeURIComponent(track.artist)}`;
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);

    if (res.ok) {
      const list = await res.json();
      if (Array.isArray(list) && list.length > 0) {
        const hit = list.find((x) => {
          if (!x.syncedLyrics && !x.plainLyrics) return false;
          const xt = normStr(x.trackName);
          const xa = normStr(x.artistName);
          const titleOk = xt === tNorm || xt.includes(tNorm) || tNorm.includes(xt);
          const artistOk = !aNorm || aNorm === 'artiste' || xa.includes(aNorm) || aNorm.includes(xa);
          return titleOk && artistOk;
        });
        if (hit) {
          return {
            available: true,
            apiSource: hit.syncedLyrics ? 'LRCLIB Sync' : 'LRCLIB API',
            matchedTitle: hit.trackName || track.title,
            matchedArtist: hit.artistName || track.artist,
          };
        }
      }
    }
  } catch {
    // ignore timeout
  }

  return { available: false };
}

/**
 * Fetch the user's liked music tracks & playlists from YouTube Data API v3,
 * strictly filtering out non-music videos and keeping ONLY songs verified in our guitar APIs.
 */
export async function fetchYouTubeMusicTaste(accessToken) {
  if (!accessToken) {
    throw new Error('Jeton Google YouTube manquant. Reconnectez YouTube Music.');
  }

  const headers = { Authorization: `Bearer ${accessToken}` };
  const candidateTracks = [];

  // 1. Fetch user's Liked Videos with snippet + contentDetails (for categoryId & duration!)
  const likedRes = await fetch(
    `${YT_API_BASE}/videos?part=snippet,contentDetails&myRating=like&maxResults=40`,
    { headers }
  );

  if (!likedRes.ok) {
    const errBody = await likedRes.json().catch(() => ({}));
    const msg = errBody?.error?.message || `HTTP ${likedRes.status}`;
    if (likedRes.status === 403) {
      throw new Error(
        `Accès YouTube Data API refusé (${msg}). Activez « YouTube Data API v3 » dans Google Cloud Console pour votre projet Firebase.`
      );
    }
    throw new Error(`Erreur YouTube Music : ${msg}`);
  }

  const likedData = await likedRes.json();
  for (const item of likedData.items || []) {
    if (!isStrictMusicVideo(item)) continue;
    const sn = item.snippet;
    const parsed = parseYouTubeMusicTrack(sn.title, sn.channelTitle);
    candidateTracks.push({
      ...parsed,
      videoId: item.id,
      thumbnail: sn.thumbnails?.medium?.url || sn.thumbnails?.default?.url || '',
      source: 'YouTube Music (Titres aimés)',
    });
  }

  // 2. Fetch playlist items and batch-verify their categoryId & duration via /videos?id=...
  try {
    const plRes = await fetch(
      `${YT_API_BASE}/playlists?part=snippet&mine=true&maxResults=3`,
      { headers }
    );
    if (plRes.ok) {
      const plData = await plRes.json();
      const plVideoIds = [];
      const plSourceById = new Map();

      for (const pl of (plData.items || []).slice(0, 2)) {
        const itemsRes = await fetch(
          `${YT_API_BASE}/playlistItems?part=snippet&playlistId=${encodeURIComponent(pl.id)}&maxResults=12`,
          { headers }
        );
        if (!itemsRes.ok) continue;
        const itemsData = await itemsRes.json();
        for (const it of itemsData.items || []) {
          const vid = it.snippet?.resourceId?.videoId;
          if (vid && !plSourceById.has(vid)) {
            plVideoIds.push(vid);
            plSourceById.set(vid, `Playlist YT : ${pl.snippet?.title || 'Ma playlist'}`);
          }
        }
      }

      if (plVideoIds.length > 0) {
        const detailsRes = await fetch(
          `${YT_API_BASE}/videos?part=snippet,contentDetails&id=${encodeURIComponent(plVideoIds.slice(0, 25).join(','))}`,
          { headers }
        );
        if (detailsRes.ok) {
          const detailsData = await detailsRes.json();
          for (const item of detailsData.items || []) {
            if (!isStrictMusicVideo(item)) continue;
            const sn = item.snippet;
            const parsed = parseYouTubeMusicTrack(sn.title, sn.channelTitle);
            candidateTracks.push({
              ...parsed,
              videoId: item.id,
              thumbnail: sn.thumbnails?.medium?.url || sn.thumbnails?.default?.url || '',
              source: plSourceById.get(item.id) || 'Playlist YouTube Music',
            });
          }
        }
      }
    }
  } catch {
    // Playlists are optional
  }

  // 3. Deduplicate candidate music tracks
  const seen = new Set();
  const uniqueMusic = [];
  for (const t of candidateTracks) {
    const key = `${normStr(t.artist)}::${normStr(t.title)}`;
    if (seen.has(key) || !t.title) continue;
    seen.add(key);
    uniqueMusic.push(t);
  }

  // 4. Keep ONLY tracks verified to exist in our guitar/lyrics APIs (checked in parallel, max 18)
  const toCheck = uniqueMusic.slice(0, 18);
  const verificationResults = await Promise.all(
    toCheck.map(async (track) => {
      const check = await verifyTrackInGuitarApis(track);
      return check.available
        ? {
            ...track,
            title: check.matchedTitle || track.title,
            artist: check.matchedArtist || track.artist,
            apiSource: check.apiSource,
            verifiedInApi: true,
          }
        : null;
    })
  );

  const verifiedTracks = verificationResults.filter(Boolean);
  const artistFreq = {};
  for (const t of verifiedTracks) {
    if (t.artist && t.artist !== 'Artiste') {
      artistFreq[t.artist] = (artistFreq[t.artist] || 0) + 1;
    }
  }

  const topArtists = Object.entries(artistFreq)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([name]) => name);

  return {
    connected: true,
    syncedAt: Date.now(),
    topArtists,
    tracks: verifiedTracks,
  };
}

/**
 * YouTube Music Integration (via official YouTube Data API v3 + Google OAuth token from Firebase)
 * Fetches the user's liked music videos & playlists (read-only) to personalize guitar recommendations.
 */

const YT_API_BASE = 'https://www.googleapis.com/youtube/v3';

/**
 * Clean a YouTube Music / YouTube video title + channel into a clean { artist, title } pair
 * Handles "- Topic" channels, "(Official Video)", "(Lyrics)", "[HD]", etc.
 */
export function parseYouTubeMusicTrack(rawTitle = '', rawChannel = '') {
  const cleanChannel = String(rawChannel || '')
    .replace(/\s*-\s*Topic$/i, '')
    .replace(/\s*VEVO$/i, '')
    .replace(/\s*Official$/i, '')
    .trim();

  let title = String(rawTitle || '')
    .replace(/\s*[\(\[]\s*(official|music\s*video|lyric\s*video|lyrics|audio|hd|4k|remastered|live|visualizer|explicit|radio\s*edit|feat\.?[^\)\]]*)[^\)\]]*[\)\]]/gi, '')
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
 * Fetch the user's liked music tracks and playlists from YouTube Data API v3
 */
export async function fetchYouTubeMusicTaste(accessToken) {
  if (!accessToken) {
    throw new Error('Jeton Google YouTube manquant. Reconnectez YouTube Music.');
  }

  const headers = { Authorization: `Bearer ${accessToken}` };
  const rawTracks = [];

  // 1. Fetch user's Liked Videos (includes all YouTube Music thumbs-up songs!)
  const likedRes = await fetch(
    `${YT_API_BASE}/videos?part=snippet&myRating=like&maxResults=35`,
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
    const sn = item.snippet;
    if (!sn?.title) continue;
    const isMusicCategory = sn.categoryId === '10';
    const isTopicChannel = /-\s*Topic$/i.test(sn.channelTitle || '');
    const looksLikeSong = /[-–—]/.test(sn.title);
    if (isMusicCategory || isTopicChannel || looksLikeSong) {
      const parsed = parseYouTubeMusicTrack(sn.title, sn.channelTitle);
      rawTracks.push({
        ...parsed,
        videoId: item.id,
        thumbnail: sn.thumbnails?.medium?.url || sn.thumbnails?.default?.url || '',
        source: 'YouTube Music (Titres aimés)',
      });
    }
  }

  // 2. Also fetch top tracks from user's first 2 playlists (if any)
  try {
    const plRes = await fetch(
      `${YT_API_BASE}/playlists?part=snippet&mine=true&maxResults=3`,
      { headers }
    );
    if (plRes.ok) {
      const plData = await plRes.json();
      for (const pl of (plData.items || []).slice(0, 2)) {
        const itemsRes = await fetch(
          `${YT_API_BASE}/playlistItems?part=snippet&playlistId=${encodeURIComponent(pl.id)}&maxResults=10`,
          { headers }
        );
        if (!itemsRes.ok) continue;
        const itemsData = await itemsRes.json();
        for (const it of itemsData.items || []) {
          const sn = it.snippet;
          if (!sn?.title || sn.title === 'Private video' || sn.title === 'Deleted video') continue;
          const parsed = parseYouTubeMusicTrack(sn.title, sn.videoOwnerChannelTitle || sn.channelTitle);
          rawTracks.push({
            ...parsed,
            videoId: sn.resourceId?.videoId || '',
            thumbnail: sn.thumbnails?.medium?.url || sn.thumbnails?.default?.url || '',
            source: `Playlist YT : ${pl.snippet?.title || 'Ma playlist'}`,
          });
        }
      }
    }
  } catch {
    // Playlists are optional; liked songs are enough
  }

  // Deduplicate tracks and rank top artists
  const seen = new Set();
  const tracks = [];
  const artistFreq = {};

  for (const t of rawTracks) {
    const key = `${t.artist.toLowerCase()}::${t.title.toLowerCase()}`;
    if (seen.has(key) || !t.title) continue;
    seen.add(key);
    tracks.push(t);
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
    tracks: tracks.slice(0, 20),
  };
}

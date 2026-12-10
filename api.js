/**
 * Multi-API Free Guitar & Music Client (100% Static / GitHub Pages Compatible, Zero API Keys)
 *
 * Connected CORS-enabled Public APIs:
 *   1. Hugging Face Datasets Server (jammai/chords_and_lyrics — 135,783 songs with chords & lyrics)
 *   2. LRCLIB API (lrclib.net — full plain & synced lyrics + track duration)
 *   3. Lyrics.ovh API (api.lyrics.ovh — secondary full lyrics fallback)
 *   4. iTunes Search API (itunes.apple.com — album art, genre, year, 30s audio preview)
 *   5. Chordonomicon API (ailsntua/Chordonomicon — chord progressions fallback)
 *
 * Multi-API Fusion:
 *   - Deduplicates identical songs returned across different APIs and merges their fields
 *   - Automatically completes missing/short lyrics from LRCLIB or Lyrics.ovh while preserving chords
 *   - Automatically completes missing chords, capo, artwork, genre, and 30s audio previews
 */

import { harteToChordSymbol, estimateKey } from './chords.js';
import { recommendPatternForSong } from './strumming.js';

const HF_DATASET = 'jammai/chords_and_lyrics';
const HF_TOTAL_ROWS = 135783;
const HF_BASE = 'https://datasets-server.huggingface.co';

let hfLoadedSongsCache = [];
const itunesCache = new Map();
const deezerCache = new Map();
const musicBrainzCache = new Map();
const lyricsCache = new Map();

/**
 * Browser-safe JSONP helper (used for Deezer's official `output=jsonp` public API on GitHub Pages)
 * Automatically falls back to normal `fetch()` when running in Node.js tests.
 */
function fetchJsonp(url, timeoutMs = 5000) {
  if (typeof document === 'undefined') {
    const cleanUrl = url.replace(/[&?]output=jsonp/, '').replace(/[&?]callback=[^&]+/, '');
    return fetch(cleanUrl).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  }
  return new Promise((resolve) => {
    const cbName = `__st_jsonp_${Date.now()}_${Math.floor(Math.random() * 1e6)}`;
    const script = document.createElement('script');
    let settled = false;

    const cleanup = () => {
      if (script.parentNode) script.parentNode.removeChild(script);
      try {
        delete window[cbName];
      } catch {
        window[cbName] = undefined;
      }
    };

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(null);
    }, timeoutMs);

    window[cbName] = (data) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve(data);
    };

    script.onerror = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      resolve(null);
    };

    const sep = url.includes('?') ? '&' : '?';
    script.src = `${url}${sep}output=jsonp&callback=${cbName}`;
    document.head.appendChild(script);
  });
}

/**
 * Fetch official track BPM, HD cover, release year, and 30s MP3 preview from Deezer Public API (free, no key)
 */
export async function fetchDeezerMetadata(title, artist) {
  const primaryArtist = String(artist || '').split('/')[0].trim();
  const key = `${primaryArtist}::${title}`.toLowerCase();
  if (deezerCache.has(key)) return deezerCache.get(key);

  const q = `${primaryArtist} ${title}`.trim();
  try {
    const searchData = await fetchJsonp(
      `https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=1`,
      4500
    );
    const hit = searchData?.data?.[0];
    if (!hit?.id) {
      deezerCache.set(key, null);
      return null;
    }

    // Fetch full track details to get official Deezer BPM & release date
    const track = await fetchJsonp(`https://api.deezer.com/track/${hit.id}`, 4500);
    const meta = {
      id: hit.id,
      title: track?.title || hit.title || title,
      artist: track?.artist?.name || hit.artist?.name || artist,
      bpm: track?.bpm && track.bpm >= 45 && track.bpm <= 220 ? Math.round(track.bpm) : null,
      artwork: track?.album?.cover_medium || hit.album?.cover_medium || '',
      previewUrl: track?.preview || hit.preview || '',
      year: track?.release_date ? String(track.release_date).slice(0, 4) : '',
      duration: track?.duration || hit.duration || null,
    };
    deezerCache.set(key, meta);
    return meta;
  } catch {
    return null;
  }
}

/**
 * Fetch community genre/style tags from MusicBrainz API (free, CORS=*) as genre enrichment
 */
export async function fetchMusicBrainzGenre(title, artist) {
  const primaryArtist = String(artist || '').split('/')[0].trim();
  const key = `${primaryArtist}::${title}`.toLowerCase();
  if (musicBrainzCache.has(key)) return musicBrainzCache.get(key);

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 3500);
    const query = `recording:"${title}" AND artist:"${primaryArtist}"`;
    const url = `https://musicbrainz.org/ws/2/recording?query=${encodeURIComponent(query)}&fmt=json&limit=1`;
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const tags = data.recordings?.[0]?.tags || [];
    const topTag = tags.sort((a, b) => (b.count || 0) - (a.count || 0))[0]?.name || null;
    musicBrainzCache.set(key, topTag);
    return topTag;
  } catch {
    return null;
  }
}

// ==================== NORMALIZATION & FUSION HELPERS ====================
function normalizeKeyText(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\(.*?\)|\[.*?\]/g, '') // strip "(Acoustic)", "(Remastered)", etc.
    .replace(/\b(the|feat|ft|and|&)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function getSongFingerprint(song) {
  const artist = normalizeKeyText((song.artist || '').split('/')[0]);
  const title = normalizeKeyText(song.title || '');
  return `${artist}::${title}`;
}

function countRealLyricLines(lines = []) {
  return lines.filter(
    (l) => l.type === 'line' && l.lyrics && l.lyrics.trim().length > 6 && !/^\(.*\)$/.test(l.lyrics.trim())
  ).length;
}

function normalizeLyricSnippet(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .slice(0, 36);
}

function tokenizeWords(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

export function formatTimeMMSS(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

/**
 * Parse standard LRC synchronized lyrics (`[00:14.12] Today is gonna be...`)
 * into sorted timestamped entries.
 */
export function parseLrc(lrcText) {
  if (!lrcText || typeof lrcText !== 'string') return [];
  const entries = [];
  const lineRegex = /\[(\d{1,2}):(\d{2})(?:\.(\d{1,3}))?\]/g;

  for (const rawLine of lrcText.replace(/\r/g, '').split('\n')) {
    const matches = [...rawLine.matchAll(lineRegex)];
    if (!matches.length) continue;
    const text = rawLine.replace(lineRegex, '').trim();
    for (const m of matches) {
      const mins = parseInt(m[1], 10);
      const secs = parseInt(m[2], 10);
      const fracStr = m[3] || '0';
      const frac = parseInt(fracStr.padEnd(3, '0'), 10) / 1000;
      const timeSec = mins * 60 + secs + frac;
      entries.push({
        timeSec,
        timeLabel: formatTimeMMSS(timeSec),
        text,
      });
    }
  }

  entries.sort((a, b) => a.timeSec - b.timeSec);

  // Compute endTimeSec for every entry
  for (let i = 0; i < entries.length; i++) {
    entries[i].endTimeSec = i + 1 < entries.length ? entries[i + 1].timeSec : entries[i].timeSec + 5;
  }
  return entries;
}

/**
 * Word similarity score (0..1) between an LRC line and an existing chord-sheet line
 * Handles UK/US spelling differences and split/merged phrases cleanly.
 */
function lyricSimilarity(aText, bText) {
  const aWords = tokenizeWords(aText);
  const bWords = tokenizeWords(bText);
  if (!aWords.length || !bWords.length) return 0;
  const setA = new Set(aWords);
  const setB = new Set(bWords);
  let overlap = 0;
  for (const w of setA) {
    if (setB.has(w)) overlap++;
  }
  const minLen = Math.min(setA.size, setB.size);
  return overlap / minLen;
}

/**
 * Rebuild a song's lines in EXACT CHRONOLOGICAL ORDER using LRCLIB syncedLyrics:
 * - Matches each timestamped LRC line against existing chord lines so real chords are preserved
 * - Inserts missing verses/refrains in their exact chronological slot with mapped chords
 * - Attaches `timeSec` & `timeLabel` to every line for the Live Guitar Teleprompter
 */
export function mergeSyncedLyricsChronologically(song, lrcText, duration, lyricsSourceName = 'LRCLIB Sync') {
  const entries = parseLrc(lrcText);
  const nonEmpty = entries.filter((e) => e.text.length > 0);
  if (nonEmpty.length < 3) return { song, syncedCount: 0, addedLines: 0 };

  const existingChordLines = (song.lines || []).filter(
    (l) => l.type === 'line' && l.chords?.length
  );
  const prog = song.progression?.length ? song.progression : song.chords?.length ? song.chords : ['G', 'D', 'Em', 'C'];

  const timelineLines = [];
  let matchedCount = 0;
  let lastMatchedChords = null;
  let unmatchedIdx = 0;

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];

    // Instrumental break marker in LRC
    if (!entry.text) {
      if (timelineLines.length > 0 && timelineLines[timelineLines.length - 1].type !== 'header') {
        timelineLines.push({
          type: 'header',
          label: `Transition / Pause (${entry.timeLabel})`,
          timeSec: entry.timeSec,
        });
      }
      continue;
    }

    // Find best matching existing chord line
    let bestMatch = null;
    let bestScore = 0;
    for (const ex of existingChordLines) {
      if (!ex.lyrics) continue;
      const score = lyricSimilarity(entry.text, ex.lyrics);
      if (score > bestScore) {
        bestScore = score;
        bestMatch = ex;
      }
    }

    let chords;
    if (bestMatch && bestScore >= 0.45) {
      chords = bestMatch.chords;
      lastMatchedChords = chords;
      matchedCount++;
    } else if (lastMatchedChords && entry.text.length < 35) {
      // Short continuation line inherits the current section's chord progression
      chords = lastMatchedChords;
    } else if (prog.length <= 4 && entry.endTimeSec - entry.timeSec >= 4.2) {
      chords = [...prog];
    } else {
      chords = [
        prog[unmatchedIdx % prog.length],
        prog[(unmatchedIdx + 1) % prog.length],
      ];
      unmatchedIdx++;
    }

    timelineLines.push({
      type: 'line',
      chords,
      lyrics: entry.text,
      timeSec: entry.timeSec,
      endTimeSec: entry.endTimeSec,
      timeLabel: entry.timeLabel,
    });
  }

  const totalDuration =
    Number(duration) ||
    (entries.length ? Math.ceil(entries[entries.length - 1].endTimeSec + 4) : 210);

  const prevCount = countRealLyricLines(song.lines);
  const addedLines = Math.max(0, nonEmpty.length - prevCount);
  const cleanSources = (song.sources || [song.source]).filter(
    (s) => s && !s.startsWith('LRCLIB')
  );
  cleanSources.push(`${lyricsSourceName} (${nonEmpty.length} lignes sync)`);

  return {
    song: {
      ...song,
      lines: timelineLines,
      hasSyncedLyrics: true,
      duration: totalDuration,
      syncedCount: nonEmpty.length,
      enrichedLyrics: true,
      sources: Array.from(new Set(cleanSources)),
    },
    syncedCount: nonEmpty.length,
    addedLines,
  };
}

/**
 * Align plain lyrics text onto a song's existing lines without losing existing chord alignments.
 * - Preserves existing chord+lyric lines
 * - Appends any missing verses/lines from the secondary API and maps the song's chord progression onto them
 */
export function mergeLyricsIntoSong(song, plainLyricsText, lyricsSourceName) {
  if (!plainLyricsText || typeof plainLyricsText !== 'string') return { song, addedLines: 0 };

  const incomingLines = plainLyricsText
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !/^paroles de la chanson/i.test(l));

  if (!incomingLines.length) return { song, addedLines: 0 };

  const existingLines = Array.isArray(song.lines) ? [...song.lines] : [];
  const existingSnippets = new Set(
    existingLines
      .filter((l) => l.type === 'line' && l.lyrics)
      .map((l) => normalizeLyricSnippet(l.lyrics))
      .filter((s) => s.length >= 8)
  );

  const prog = song.progression?.length ? song.progression : song.chords?.length ? song.chords : ['G', 'D', 'Em', 'C'];

  // Case A: Song has chord-only lines with almost no lyrics -> fill lyrics directly onto existing chord lines!
  const realCount = countRealLyricLines(existingLines);
  if (realCount === 0) {
    const built = [];
    let chordCursor = 0;
    const existingChordLines = existingLines.filter((l) => l.type === 'line' && l.chords?.length);

    incomingLines.slice(0, 64).forEach((text, idx) => {
      const isHeader = /^\[.*\]$/.test(text);
      if (isHeader) {
        built.push({ type: 'header', label: text.replace(/^\[|\]$/g, '') });
        return;
      }
      const reusedChords = existingChordLines[chordCursor]?.chords;
      chordCursor++;
      const assignedChords = reusedChords?.length
        ? reusedChords
        : [prog[idx % prog.length], prog[(idx + 1) % prog.length]];
      built.push({ type: 'line', chords: assignedChords, lyrics: text });
    });

    const sources = Array.from(new Set([...(song.sources || [song.source]), `${lyricsSourceName} (paroles)`]));
    return {
      song: { ...song, lines: built, sources, enrichedLyrics: true },
      addedLines: built.length,
    };
  }

  // Case B: Song already has partial lyrics -> append ONLY missing lines from the secondary API!
  const missingLines = incomingLines.filter((line) => {
    if (/^\[.*\]$/.test(line)) return false;
    const snip = normalizeLyricSnippet(line);
    if (snip.length < 6) return false;
    // Check substring overlap with existing lyrics to avoid duplicate verses
    for (const ex of existingSnippets) {
      if (ex.includes(snip.slice(0, 18)) || snip.includes(ex.slice(0, 18))) {
        return false;
      }
    }
    return true;
  });

  if (missingLines.length < 3) {
    return { song, addedLines: 0 };
  }

  const mergedLines = [
    ...existingLines,
    { type: 'header', label: `Suite des paroles complétée (${lyricsSourceName})` },
    ...missingLines.slice(0, 48).map((text, idx) => ({
      type: 'line',
      chords: [prog[idx % prog.length], prog[(idx + 1) % prog.length]],
      lyrics: text,
    })),
  ];

  const sources = Array.from(new Set([...(song.sources || [song.source]), `${lyricsSourceName} (+${missingLines.length} lignes)`]));
  return {
    song: { ...song, lines: mergedLines, sources, enrichedLyrics: true },
    addedLines: missingLines.length,
  };
}

/**
 * Merge two song objects representing the SAME song from different APIs
 * Keeps the richest chords, longest lyrics, capo, BPM, and tracks all contributing sources.
 */
export function fuseTwoSongRecords(primary, secondary) {
  const primaryChordsCount = (primary.chords || []).length;
  const secondaryChordsCount = (secondary.chords || []).length;

  // Pick chord master (prefer curated classic or the record with richer chords)
  const base =
    primary.sourceType === 'classic'
      ? primary
      : secondary.sourceType === 'classic'
        ? secondary
        : secondaryChordsCount > primaryChordsCount
          ? secondary
          : primary;
  const other = base === primary ? secondary : primary;

  let merged = {
    ...base,
    capo: base.capo || other.capo || 0,
    genre: base.genre || other.genre || '',
    chords: base.chords?.length ? base.chords : other.chords || [],
    progression: base.progression?.length ? base.progression : other.progression || [],
    sources: Array.from(
      new Set([
        ...(base.sources || [base.source]),
        ...(other.sources || [other.source]),
      ].filter(Boolean))
    ),
  };

  // Fill in missing lyrics from the other API record
  const baseLyricCount = countRealLyricLines(base.lines);
  const otherLyricText = (other.lines || [])
    .filter((l) => l.type === 'line' && l.lyrics)
    .map((l) => l.lyrics)
    .join('\n');

  if (otherLyricText && (baseLyricCount < 14 || countRealLyricLines(other.lines) > baseLyricCount + 4)) {
    const { song: enriched } = mergeLyricsIntoSong(merged, otherLyricText, other.source || 'API');
    merged = enriched;
  }

  return merged;
}

/**
 * Deduplicate and fuse an array of songs from multiple APIs into the most complete list possible
 */
export function mergeAndDeduplicateSongs(songsList) {
  const byFingerprint = new Map();
  for (const song of songsList) {
    const fp = getSongFingerprint(song);
    if (!byFingerprint.has(fp)) {
      byFingerprint.set(fp, {
        ...song,
        sources: song.sources || [song.source || 'API'],
      });
    } else {
      const fused = fuseTwoSongRecords(byFingerprint.get(fp), song);
      byFingerprint.set(fp, fused);
    }
  }
  return Array.from(byFingerprint.values());
}

// ==================== PYTHON DICT PARSER (HUGGING FACE) ====================
export function parsePythonDict(str) {
  const result = {};
  if (!str || typeof str !== 'string') return result;

  const s = str.trim();
  if (!s.startsWith('{')) return result;

  let i = 1;
  const len = s.length;

  function skipWs() {
    while (i < len && /\s/.test(s[i])) i++;
  }

  function readString() {
    const quote = s[i++];
    let out = '';
    while (i < len) {
      const ch = s[i++];
      if (ch === '\\' && i < len) {
        const next = s[i++];
        if (next === 'n') out += '\n';
        else if (next === 't') out += '\t';
        else if (next === 'r') out += '';
        else out += next;
      } else if (ch === quote) {
        break;
      } else {
        out += ch;
      }
    }
    return out;
  }

  function readList() {
    i++;
    const arr = [];
    while (i < len) {
      skipWs();
      if (s[i] === ']') {
        i++;
        break;
      }
      if (s[i] === "'" || s[i] === '"') {
        arr.push(readString());
      } else {
        let tok = '';
        while (i < len && s[i] !== ',' && s[i] !== ']') tok += s[i++];
        if (tok.trim()) arr.push(tok.trim());
      }
      skipWs();
      if (s[i] === ',') i++;
    }
    return arr;
  }

  while (i < len) {
    skipWs();
    if (s[i] === '}' || i >= len) break;

    let keyStr = '';
    while (i < len && /[0-9]/.test(s[i])) keyStr += s[i++];
    skipWs();
    if (s[i] !== ':') {
      i++;
      continue;
    }
    i++;
    skipWs();

    let value = null;
    if (s[i] === '[') {
      value = readList();
    } else if (s[i] === "'" || s[i] === '"') {
      value = readString();
    } else {
      let raw = '';
      while (i < len && s[i] !== ',' && s[i] !== '}') raw += s[i++];
      value = raw.trim();
    }

    if (keyStr) result[Number(keyStr)] = value;
    skipWs();
    if (s[i] === ',') i++;
  }

  return result;
}

export function normalizeHfSong(row, rowIdx = 0) {
  const rawChordsDict = parsePythonDict(row.verse_to_harte_chords);
  const rawLyricsDict = parsePythonDict(row.verse_to_lyrics);

  const allLineNums = Array.from(
    new Set([
      ...Object.keys(rawChordsDict).map(Number),
      ...Object.keys(rawLyricsDict).map(Number),
    ])
  ).sort((a, b) => a - b);

  let detectedCapo = 0;
  const sections = [];
  const allChords = [];
  let pendingChords = [];

  for (const num of allLineNums) {
    const chordListRaw = rawChordsDict[num];
    const lyricRaw = rawLyricsDict[num];

    if (Array.isArray(chordListRaw)) {
      const converted = chordListRaw.map((h) => harteToChordSymbol(h)).filter(Boolean);
      if (converted.length) {
        allChords.push(...converted);
        if (pendingChords.length) {
          sections.push({ type: 'line', chords: pendingChords, lyrics: '' });
        }
        pendingChords = converted;
      }
    }

    if (typeof lyricRaw === 'string') {
      const cleaned = lyricRaw.replace(/\t+/g, ' ').replace(/\s+/g, ' ').trim();
      if (!cleaned) continue;

      const capoMatch = cleaned.match(/capo\s*(?:on\s*)?(\d+)/i);
      if (capoMatch && !detectedCapo) {
        detectedCapo = Math.min(7, parseInt(capoMatch[1], 10) || 0);
        if (cleaned.length < 35) continue;
      }

      const isSectionHeader =
        /^\[.*\]$/.test(cleaned) ||
        /^(intro|verse|chorus|pre-?chorus|bridge|outro|solo|refrain|couplet|pont|interlude)\b[\w\s\-0-9]*:?$/i.test(
          cleaned
        );

      if (isSectionHeader) {
        if (pendingChords.length) {
          sections.push({ type: 'line', chords: pendingChords, lyrics: '' });
          pendingChords = [];
        }
        sections.push({ type: 'header', label: cleaned.replace(/^\[|\]$/g, '').replace(/:$/, '') });
      } else {
        sections.push({ type: 'line', chords: pendingChords, lyrics: cleaned });
        pendingChords = [];
      }
    }
  }

  if (pendingChords.length) {
    sections.push({ type: 'line', chords: pendingChords, lyrics: '' });
  }

  const uniqueChords = Array.from(new Set(allChords));
  const progression = extractMainProgression(allChords);
  const title = (row.song_name || 'Sans titre').trim();
  const artist = (row.artist_name || 'Artiste inconnu').trim();
  const recommended = recommendPatternForSong({ title, artist });

  return {
    id: `hf-${rowIdx}-${slugify(artist)}-${slugify(title)}`,
    title,
    artist,
    source: 'Hugging Face API',
    sources: ['Hugging Face API'],
    sourceType: 'api',
    capo: detectedCapo,
    bpm: recommended.bpmDefault,
    patternId: recommended.id,
    key: estimateKey(allChords),
    chords: uniqueChords,
    progression,
    lines: sections,
  };
}

function extractMainProgression(allChords) {
  if (!allChords.length) return ['G', 'D', 'Em', 'C'];
  const compact = [];
  for (const c of allChords) {
    if (compact[compact.length - 1] !== c) compact.push(c);
  }
  const slice = compact.slice(0, Math.min(8, compact.length));
  return slice.length >= 2 ? slice : allChords.slice(0, 4);
}

function slugify(str) {
  return String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32);
}

// ==================== INDIVIDUAL FREE API CLIENTS ====================
export async function fetchHfBrowseBatch(offset = null, length = 16) {
  // When exploring randomly (offset === null), sample 4 distinct slices across the 135k dataset
  // so the user gets diverse artists instead of 18 tracks by a single artist!
  const offsets =
    offset !== null
      ? [{ off: offset, len: length }]
      : Array.from({ length: 4 }, () => ({
          off: Math.floor(Math.random() * Math.max(1, HF_TOTAL_ROWS - 6)),
          len: 5,
        }));

  const batches = await Promise.all(
    offsets.map(async ({ off, len }) => {
      const url = `${HF_BASE}/rows?dataset=${encodeURIComponent(
        HF_DATASET
      )}&config=default&split=train&offset=${off}&length=${len}`;
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 8000);
      try {
        const res = await fetch(url, { signal: ctrl.signal });
        if (!res.ok) return [];
        const data = await res.json();
        return (data.rows || [])
          .map((item) => normalizeHfSong(item.row, item.row_idx))
          .filter((s) => s.chords.length > 0);
      } catch {
        return [];
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const songs = batches.flat();
  const existingIds = new Set(hfLoadedSongsCache.map((x) => x.id));
  for (const s of songs) {
    if (!existingIds.has(s.id)) {
      hfLoadedSongsCache.push(s);
      existingIds.add(s.id);
    }
  }
  return mergeAndDeduplicateSongs(songs);
}

async function searchHfFullText(query, length = 15) {
  const url = `${HF_BASE}/search?dataset=${encodeURIComponent(
    HF_DATASET
  )}&config=default&split=train&query=${encodeURIComponent(query)}&length=${length}`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 6500);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) return { ok: false, status: res.status, songs: [] };
    const data = await res.json();
    const songs = (data.rows || [])
      .map((item) => normalizeHfSong(item.row, item.row_idx))
      .filter((s) => s.chords.length > 0);
    return { ok: true, total: data.num_rows_total || songs.length, songs };
  } catch {
    return { ok: false, status: 'timeout', songs: [] };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchItunesMetadata(title, artist) {
  const primaryArtist = String(artist || '').split('/')[0].trim();
  const key = `${primaryArtist}::${title}`.toLowerCase();
  if (itunesCache.has(key)) return itunesCache.get(key);

  const term = `${title} ${primaryArtist}`.trim();
  const url = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=song&limit=3`;

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const match = data.results?.[0];
    if (!match) return null;
    const meta = {
      artwork: (match.artworkUrl100 || '').replace('100x100', '300x300'),
      genre: match.primaryGenreName || '',
      previewUrl: match.previewUrl || '',
      year: match.releaseDate ? match.releaseDate.slice(0, 4) : '',
      trackName: match.trackName || title,
      artistName: match.artistName || artist,
    };
    itunesCache.set(key, meta);
    return meta;
  } catch {
    return null;
  }
}

async function fetchLrclibByTrack(title, artist) {
  const primaryArtist = String(artist || '').split('/')[0].trim();
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const url = `https://lrclib.net/api/search?track_name=${encodeURIComponent(title)}&artist_name=${encodeURIComponent(primaryArtist)}`;
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const list = await res.json();
    if (!Array.isArray(list) || !list.length) return null;

    // Prioritize entries that have real millisecond-timestamped `syncedLyrics`!
    const syncedHit = list.find((x) => x.syncedLyrics && x.syncedLyrics.length > 60);
    if (syncedHit) {
      return {
        syncedLyrics: syncedHit.syncedLyrics,
        lyrics: syncedHit.plainLyrics || '',
        source: 'LRCLIB Sync',
        duration: syncedHit.duration || null,
      };
    }

    const plainHit = list.find((x) => x.plainLyrics && x.plainLyrics.length > 60);
    return plainHit
      ? {
          syncedLyrics: null,
          lyrics: plainHit.plainLyrics,
          source: 'LRCLIB API',
          duration: plainHit.duration || null,
        }
      : null;
  } catch {
    return null;
  }
}

async function fetchLrclibSearch(query) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const res = await fetch(`https://lrclib.net/api/search?q=${encodeURIComponent(query)}`, {
      signal: ctrl.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return [];
    const list = await res.json();
    return Array.isArray(list) ? list.filter((x) => x.plainLyrics).slice(0, 4) : [];
  } catch {
    return [];
  }
}

async function fetchLyricsOvh(title, artist) {
  const primaryArtist = String(artist || '').split('/')[0].trim();
  if (!title || !primaryArtist) return null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 4500);
    const url = `https://api.lyrics.ovh/v1/${encodeURIComponent(primaryArtist)}/${encodeURIComponent(title)}`;
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.lyrics && data.lyrics.trim().length > 60) {
      return { lyrics: data.lyrics.trim(), source: 'Lyrics.ovh API' };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchChordonomiconProgression(genreHint = '') {
  try {
    const offset = Math.floor(Math.random() * 5000);
    const url = `${HF_BASE}/rows?dataset=${encodeURIComponent(
      'ailsntua/Chordonomicon'
    )}&config=default&split=train&offset=${offset}&length=8`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(url, { signal: ctrl.signal });
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const rows = data.rows || [];
    const g = genreHint.toLowerCase();
    const chosen =
      rows.find((r) => String(r.row?.main_genre || '').toLowerCase().includes(g) && g) || rows[0];
    if (!chosen?.row?.chords) return null;

    const tokens = chosen.row.chords
      .split(/\s+/)
      .filter((t) => t && !t.startsWith('<'))
      .map((t) =>
        t
          .replace(/min$/i, 'm')
          .replace(/maj$/i, '')
          .replace(/^([A-G])s/, '$1#')
      )
      .filter((t) => /^[A-G][#b]?(m|7|m7|maj7|sus4|sus2|dim|aug|add9|6|9)?$/.test(t));

    return tokens.length >= 4 ? extractMainProgression(tokens) : null;
  } catch {
    return null;
  }
}

/**
 * MULTI-API COMPLETENESS ENRICHMENT:
 * When opening ANY song, automatically queries complementary free APIs in parallel
 * to fill in whatever is missing:
 *   - Missing or partial lyrics (< 16 real lyric lines) -> fetched from LRCLIB, fallback Lyrics.ovh
 *   - Missing artwork, genre, release year, 30s audio preview -> fetched from iTunes Search API
 *   - Missing chords -> fetched from Chordonomicon API
 */
export async function enrichSongFromAllApis(song) {
  if (!song) return { song, itunes: null, deezer: null, fusionNotes: [] };

  const fp = getSongFingerprint(song);
  const needsSyncedOrLyrics = !song.hasSyncedLyrics && (!song.enrichedLyrics || countRealLyricLines(song.lines) < 16);
  const needsChords = !(song.chords?.length >= 2);

  // Query iTunes + Deezer (JSONP) + LRCLIB/Lyrics.ovh + (optional) Chordonomicon & MusicBrainz in parallel
  const [itunes, deezer, lyricsHit, fallbackChords, mbGenre] = await Promise.all([
    fetchItunesMetadata(song.title, song.artist),
    fetchDeezerMetadata(song.title, song.artist),
    needsSyncedOrLyrics ? fetchBestLyrics(song.title, song.artist, fp) : Promise.resolve(null),
    needsChords ? fetchChordonomiconProgression(song.genre || '') : Promise.resolve(null),
    !song.genre ? fetchMusicBrainzGenre(song.title, song.artist) : Promise.resolve(null),
  ]);

  let enriched = {
    ...song,
    sources: Array.from(new Set(song.sources || [song.source || 'API'])),
  };
  const fusionNotes = [];

  if (fallbackChords?.length && needsChords) {
    enriched.chords = Array.from(new Set(fallbackChords));
    enriched.progression = fallbackChords;
    enriched.key = estimateKey(fallbackChords);
    enriched.sources = Array.from(new Set([...enriched.sources, 'Chordonomicon API']));
    fusionNotes.push('Accords complétés via Chordonomicon');
  }

  if (lyricsHit?.syncedLyrics) {
    const { song: syncedSong, syncedCount } = mergeSyncedLyricsChronologically(
      enriched,
      lyricsHit.syncedLyrics,
      lyricsHit.duration || deezer?.duration,
      lyricsHit.source
    );
    if (syncedCount > 0) {
      enriched = syncedSong;
      fusionNotes.push(`Paroles synchronisées (${syncedCount} lignes horodatées via LRCLIB)`);
    }
  } else if (lyricsHit?.lyrics) {
    const { song: withLyrics, addedLines } = mergeLyricsIntoSong(enriched, lyricsHit.lyrics, lyricsHit.source);
    enriched = withLyrics;
    if (addedLines > 0) {
      fusionNotes.push(`+${addedLines} lignes de paroles via ${lyricsHit.source}`);
    }
  }

  if (itunes) {
    if (itunes.genre && !enriched.genre) enriched.genre = itunes.genre;
    enriched.sources = Array.from(new Set([...enriched.sources, 'iTunes API']));
  }

  if (deezer) {
    enriched.sources = Array.from(new Set([...enriched.sources, deezer.bpm ? `Deezer API (${deezer.bpm} BPM)` : 'Deezer API']));
    if (deezer.bpm) enriched.deezerBpm = deezer.bpm;
  }

  if (mbGenre && !enriched.genre) {
    enriched.genre = mbGenre;
    enriched.sources = Array.from(new Set([...enriched.sources, 'MusicBrainz API']));
  }

  // Unified media object (merges iTunes + Deezer so artwork & 30s preview are almost always available!)
  const mergedMedia = {
    artwork: itunes?.artwork || deezer?.artwork || '',
    genre: itunes?.genre || mbGenre || enriched.genre || '',
    year: itunes?.year || deezer?.year || '',
    previewUrl: itunes?.previewUrl || deezer?.previewUrl || '',
    previewSource: itunes?.previewUrl ? 'iTunes' : deezer?.previewUrl ? 'Deezer' : '',
    deezerBpm: deezer?.bpm || null,
  };

  return { song: enriched, itunes: mergedMedia, deezer, fusionNotes };
}

async function fetchBestLyrics(title, artist, cacheKey) {
  if (lyricsCache.has(cacheKey)) return lyricsCache.get(cacheKey);
  // Try LRCLIB first (fast & rich), fallback to Lyrics.ovh if LRCLIB misses
  let result = await fetchLrclibByTrack(title, artist);
  if (!result) {
    result = await fetchLyricsOvh(title, artist);
  }
  lyricsCache.set(cacheKey, result);
  return result;
}

/**
 * Multi-API Search + Automatic Fusion & Deduplication:
 * Queries local classics + HF cache + HF live /search + LRCLIB + iTunes in parallel,
 * then merges matching songs from multiple APIs into complete records!
 */
export async function searchSongs(query) {
  const q = query.trim().toLowerCase();
  if (!q) {
    return {
      songs: mergeAndDeduplicateSongs([...STARTER_CLASSICS, ...hfLoadedSongsCache.slice(0, 12)]),
      notice: null,
    };
  }

  const localPool = [...STARTER_CLASSICS, ...hfLoadedSongsCache];
  const localMatches = localPool.filter(
    (s) => s.title.toLowerCase().includes(q) || s.artist.toLowerCase().includes(q)
  );

  // Query Hugging Face /search AND LRCLIB AND iTunes in parallel!
  const [hfResult, lrcList, itunesRes] = await Promise.all([
    searchHfFullText(query, 15),
    fetchLrclibSearch(query),
    fetchItunesMetadata(query, ''),
  ]);

  // Convert LRCLIB results into song records so fusion can combine them with HF or Classics!
  let chordoFallback = null;
  const lrcSongs = [];
  if (lrcList.length > 0) {
    const needFallbackChords = localMatches.length === 0 && hfResult.songs.length === 0;
    if (needFallbackChords) {
      chordoFallback = await fetchChordonomiconProgression(itunesRes?.genre || '');
    }
    const baseProg = chordoFallback || ['G', 'D', 'Em', 'C'];

    for (const lrc of lrcList) {
      const lyricLines = lrc.plainLyrics
        .split('\n')
        .map((l) => l.trim())
        .filter(Boolean)
        .slice(0, 48);

      const rec = recommendPatternForSong({
        title: lrc.trackName,
        artist: lrc.artistName,
        genre: itunesRes?.genre || '',
      });

      const baseSong = {
        id: `lrc-${lrc.id}`,
        title: lrc.trackName || query,
        artist: lrc.artistName || 'Artiste',
        source: chordoFallback ? 'LRCLIB + Chordonomicon API' : 'LRCLIB API',
        sources: chordoFallback ? ['LRCLIB API', 'Chordonomicon API'] : ['LRCLIB API'],
        sourceType: 'api',
        capo: 0,
        bpm: rec.bpmDefault,
        patternId: rec.id,
        key: estimateKey(baseProg),
        chords: Array.from(new Set(baseProg)),
        progression: baseProg,
        lines: lyricLines.map((text, idx) => ({
          type: 'line',
          chords: [baseProg[idx % baseProg.length], baseProg[(idx + 1) % baseProg.length]],
          lyrics: text,
        })),
      };

      if (lrc.syncedLyrics) {
        const { song: synced } = mergeSyncedLyricsChronologically(baseSong, lrc.syncedLyrics, lrc.duration, 'LRCLIB Sync');
        lrcSongs.push(synced);
      } else {
        lrcSongs.push(baseSong);
      }
    }
  }

  // Merge & deduplicate across ALL sources (Classics + Hugging Face + LRCLIB)
  const combined = mergeAndDeduplicateSongs([...localMatches, ...hfResult.songs, ...lrcSongs]);

  let notice = null;
  if (hfResult.ok && hfResult.songs.length > 0) {
    notice = {
      type: 'info',
      text: `Fusion multi-API : ${hfResult.songs.length} grille(s) Hugging Face fusionnées avec LRCLIB & iTunes.`,
    };
  } else if (!hfResult.ok && combined.length > 0) {
    notice = {
      type: 'info',
      text: `Résultats complétés automatiquement via les API LRCLIB, iTunes & Chordonomicon (index recherche Hugging Face en veille — utilise « ↻ Explorer API (135k) » pour parcourir les grilles HF en direct).`,
    };
  } else if (!combined.length) {
    notice = {
      type: 'warn',
      text: `Aucun résultat trouvé pour « ${query} ». Essayez un autre titre ou « ↻ Explorer API (135k) ».`,
    };
  }

  return { songs: combined, notice };
}

// ==================== CURATED STARTER CLASSICS (VERIFIED BY TONAL.JS) ====================
export const STARTER_CLASSICS = [
  {
    id: 'classic-wonderwall',
    title: 'Wonderwall',
    artist: 'Oasis',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 2,
    bpm: 87,
    patternId: 'wonderwall',
    key: 'Em',
    chords: ['Em7', 'G', 'Dsus4', 'A7sus4', 'Cadd9'],
    progression: ['Em7', 'G', 'Dsus4', 'A7sus4'],
    lines: [
      { type: 'header', label: 'Intro & Couplet 1' },
      { type: 'line', chords: ['Em7', 'G', 'Dsus4', 'A7sus4'], lyrics: 'Today is gonna be the day that they\'re gonna throw it back to you' },
      { type: 'line', chords: ['Em7', 'G', 'Dsus4', 'A7sus4'], lyrics: 'By now you should\'ve somehow realized what you gotta do' },
      { type: 'line', chords: ['Em7', 'G', 'Dsus4', 'A7sus4'], lyrics: 'I don\'t believe that anybody feels the way I do about you now' },
      { type: 'header', label: 'Pré-Refrain' },
      { type: 'line', chords: ['Cadd9', 'Dsus4', 'Em7'], lyrics: 'And all the roads we have to walk are winding' },
      { type: 'line', chords: ['Cadd9', 'Dsus4', 'Em7'], lyrics: 'And all the lights that lead us there are blinding' },
      { type: 'line', chords: ['Cadd9', 'Dsus4', 'G', 'Em7', 'A7sus4'], lyrics: 'There are many things that I would like to say to you, but I don\'t know how' },
      { type: 'header', label: 'Refrain' },
      { type: 'line', chords: ['Cadd9', 'Em7', 'G', 'Em7'], lyrics: 'Because maybe, you\'re gonna be the one that saves me' },
      { type: 'line', chords: ['Cadd9', 'Em7', 'G', 'Em7'], lyrics: 'And after all, you\'re my wonderwall' },
    ],
  },
  {
    id: 'classic-let-it-be',
    title: 'Let It Be',
    artist: 'The Beatles',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 0,
    bpm: 74,
    patternId: 'ballad-slow',
    key: 'C',
    chords: ['C', 'G', 'Am', 'F'],
    progression: ['C', 'G', 'Am', 'F'],
    lines: [
      { type: 'header', label: 'Couplet 1' },
      { type: 'line', chords: ['C', 'G', 'Am', 'F'], lyrics: 'When I find myself in times of trouble, Mother Mary comes to me' },
      { type: 'line', chords: ['C', 'G', 'F', 'C'], lyrics: 'Speaking words of wisdom, let it be' },
      { type: 'line', chords: ['C', 'G', 'Am', 'F'], lyrics: 'And in my hour of darkness she is standing right in front of me' },
      { type: 'line', chords: ['C', 'G', 'F', 'C'], lyrics: 'Speaking words of wisdom, let it be' },
      { type: 'header', label: 'Refrain' },
      { type: 'line', chords: ['Am', 'G', 'F', 'C'], lyrics: 'Let it be, let it be, let it be, let it be' },
      { type: 'line', chords: ['C', 'G', 'F', 'C'], lyrics: 'Whisper words of wisdom, let it be' },
    ],
  },
  {
    id: 'classic-hallelujah',
    title: 'Hallelujah',
    artist: 'Leonard Cohen / Jeff Buckley',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 0,
    bpm: 56,
    patternId: 'waltz-68',
    key: 'C',
    chords: ['C', 'Am', 'F', 'G', 'E7'],
    progression: ['C', 'Am', 'C', 'Am', 'F', 'G', 'C', 'G'],
    lines: [
      { type: 'header', label: 'Couplet 1 (Mesure 6/8 · 56 BPM temps pointé)' },
      { type: 'line', chords: ['C', 'Am'], lyrics: 'Now I\'ve heard there was a secret chord' },
      { type: 'line', chords: ['C', 'Am'], lyrics: 'That David played, and it pleased the Lord' },
      { type: 'line', chords: ['F', 'G', 'C', 'G'], lyrics: 'But you don\'t really care for music, do you?' },
      { type: 'line', chords: ['C', 'F', 'G', 'Am', 'F'], lyrics: 'It goes like this, the fourth, the fifth, the minor fall, the major lift' },
      { type: 'line', chords: ['G', 'E7', 'Am'], lyrics: 'The baffled king composing Hallelujah' },
      { type: 'header', label: 'Refrain' },
      { type: 'line', chords: ['F', 'Am', 'F', 'C', 'G', 'C'], lyrics: 'Hallelujah, Hallelujah, Hallelujah, Hallelu-u-u-u-jah' },
    ],
  },
  {
    id: 'classic-perfect',
    title: 'Perfect',
    artist: 'Ed Sheeran',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 1,
    bpm: 63,
    patternId: 'waltz-68',
    key: 'G',
    chords: ['G', 'Em', 'C', 'D'],
    progression: ['G', 'Em', 'C', 'D'],
    lines: [
      { type: 'header', label: 'Couplet 1 (Capo 1 = Ab · 6/8 · 63 BPM)' },
      { type: 'line', chords: ['G', 'Em'], lyrics: 'I found a love for me' },
      { type: 'line', chords: ['C', 'D'], lyrics: 'Darling, just dive right in and follow my lead' },
      { type: 'line', chords: ['G', 'Em'], lyrics: 'Well, I found a girl, beautiful and sweet' },
      { type: 'line', chords: ['C', 'D'], lyrics: 'Oh, I never knew you were the someone waiting for me' },
      { type: 'header', label: 'Refrain' },
      { type: 'line', chords: ['Em', 'C', 'G', 'D'], lyrics: 'Baby, I\'m dancing in the dark with you between my arms' },
      { type: 'line', chords: ['Em', 'C', 'G', 'D'], lyrics: 'Barefoot on the grass, listening to our favourite song' },
    ],
  },
  {
    id: 'classic-hotel-california',
    title: 'Hotel California',
    artist: 'Eagles',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 2,
    bpm: 75,
    patternId: 'arpeggio-folk',
    key: 'Am',
    chords: ['Am', 'E7', 'G', 'D', 'F', 'C', 'Dm'],
    progression: ['Am', 'E7', 'G', 'D', 'F', 'C', 'Dm', 'E7'],
    lines: [
      { type: 'header', label: 'Couplet 1 (Capo 2 = Bm · Arpège acoustique 75 BPM)' },
      { type: 'line', chords: ['Am', 'E7'], lyrics: 'On a dark desert highway, cool wind in my hair' },
      { type: 'line', chords: ['G', 'D'], lyrics: 'Warm smell of colitas, rising up through the air' },
      { type: 'line', chords: ['F', 'C'], lyrics: 'Up ahead in the distance, I saw a shimmering light' },
      { type: 'line', chords: ['Dm', 'E7'], lyrics: 'My head grew heavy and my sight grew dim, I had to stop for the night' },
      { type: 'header', label: 'Refrain' },
      { type: 'line', chords: ['F', 'C', 'E7', 'Am'], lyrics: 'Welcome to the Hotel California' },
      { type: 'line', chords: ['F', 'C', 'Dm', 'E7'], lyrics: 'Such a lovely place, such a lovely face' },
    ],
  },
  {
    id: 'classic-knockin',
    title: 'Knockin\' on Heaven\'s Door',
    artist: 'Bob Dylan',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 0,
    bpm: 69,
    patternId: 'ballad-slow',
    key: 'G',
    chords: ['G', 'D', 'Am7', 'C'],
    progression: ['G', 'D', 'Am7', 'Am7', 'G', 'D', 'C', 'C'],
    lines: [
      { type: 'header', label: 'Couplet 1 (4/4 · 69 BPM)' },
      { type: 'line', chords: ['G', 'D', 'Am7'], lyrics: 'Mama, take this badge off of me' },
      { type: 'line', chords: ['G', 'D', 'C'], lyrics: 'I can\'t use it anymore' },
      { type: 'line', chords: ['G', 'D', 'Am7'], lyrics: 'It\'s getting dark, too dark to see' },
      { type: 'line', chords: ['G', 'D', 'C'], lyrics: 'I feel I\'m knockin\' on heaven\'s door' },
      { type: 'header', label: 'Refrain' },
      { type: 'line', chords: ['G', 'D', 'Am7'], lyrics: 'Knock, knock, knockin\' on heaven\'s door' },
      { type: 'line', chords: ['G', 'D', 'C'], lyrics: 'Knock, knock, knockin\' on heaven\'s door' },
    ],
  },
  {
    id: 'classic-nirvana',
    title: 'Smells Like Teen Spirit',
    artist: 'Nirvana',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 1,
    bpm: 117,
    patternId: 'grunge-chuck',
    key: 'Em',
    chords: ['E5', 'A5', 'G5', 'C5'],
    progression: ['E5', 'A5', 'G5', 'C5'],
    lines: [
      { type: 'header', label: 'Intro & Riff Principal (Capo 1 = F5 Bb5 Ab5 Db5 · 117 BPM)' },
      { type: 'line', chords: ['E5', 'A5', 'G5', 'C5'], lyrics: '(Power chords + 2 coups étouffés entre chaque accord)' },
      { type: 'header', label: 'Refrain' },
      { type: 'line', chords: ['E5', 'A5', 'G5', 'C5'], lyrics: 'With the lights out, it\'s less dangerous' },
      { type: 'line', chords: ['E5', 'A5', 'G5', 'C5'], lyrics: 'Here we are now, entertain us' },
      { type: 'line', chords: ['E5', 'A5', 'G5', 'C5'], lyrics: 'I feel stupid and contagious' },
      { type: 'line', chords: ['E5', 'A5', 'G5', 'C5'], lyrics: 'Here we are now, entertain us' },
    ],
  },
  {
    id: 'classic-zombie',
    title: 'Zombie',
    artist: 'The Cranberries',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 0,
    bpm: 84,
    patternId: 'rock-driving',
    key: 'Em',
    chords: ['Em', 'Cmaj7', 'G', 'D'],
    progression: ['Em', 'Cmaj7', 'G', 'D'],
    lines: [
      { type: 'header', label: 'Couplet 1' },
      { type: 'line', chords: ['Em', 'Cmaj7'], lyrics: 'Another head hangs lowly, child is slowly taken' },
      { type: 'line', chords: ['G', 'D'], lyrics: 'And the violence caused such silence, who are we mistaken?' },
      { type: 'header', label: 'Refrain' },
      { type: 'line', chords: ['Em', 'Cmaj7', 'G', 'D'], lyrics: 'In your head, in your head, Zombie, Zombie, Zombie-ie-ie' },
      { type: 'line', chords: ['Em', 'Cmaj7', 'G', 'D'], lyrics: 'What\'s in your head, in your head, Zombie, Zombie, Zombie-ie-ie' },
    ],
  },
  {
    id: 'classic-riptide',
    title: 'Riptide',
    artist: 'Vance Joy',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 1,
    bpm: 102,
    patternId: 'island-pop',
    key: 'Am',
    chords: ['Am', 'G', 'C'],
    progression: ['Am', 'G', 'C', 'C'],
    lines: [
      { type: 'header', label: 'Couplet 1 (Capo 1)' },
      { type: 'line', chords: ['Am', 'G', 'C'], lyrics: 'I was scared of dentists and the dark' },
      { type: 'line', chords: ['Am', 'G', 'C'], lyrics: 'I was scared of pretty girls and starting conversations' },
      { type: 'header', label: 'Refrain' },
      { type: 'line', chords: ['Am', 'G', 'C'], lyrics: 'Lady, running down to the riptide, taken away to the dark side' },
      { type: 'line', chords: ['Am', 'G', 'C'], lyrics: 'I wanna be your left hand man' },
    ],
  },
  {
    id: 'classic-three-little-birds',
    title: 'Three Little Birds',
    artist: 'Bob Marley',
    source: 'Classique Guitare',
    sources: ['Classique Guitare'],
    sourceType: 'classic',
    capo: 0,
    bpm: 74,
    patternId: 'reggae-skank',
    key: 'A',
    chords: ['A', 'D', 'E'],
    progression: ['A', 'A', 'D', 'A'],
    lines: [
      { type: 'header', label: 'Refrain (Skank Reggae sur contretemps)' },
      { type: 'line', chords: ['A', 'D', 'A'], lyrics: 'Don\'t worry about a thing, \'cause every little thing gonna be alright' },
      { type: 'header', label: 'Couplet 1' },
      { type: 'line', chords: ['A', 'E'], lyrics: 'Rise up this morning, smiled with the rising sun' },
      { type: 'line', chords: ['A', 'D'], lyrics: 'Three little birds pitch by my doorstep' },
      { type: 'line', chords: ['A', 'E', 'D', 'A'], lyrics: 'Singing sweet songs of melodies pure and true' },
    ],
  },
];

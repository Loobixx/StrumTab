/**
 * Guitar Chords Engine:
 * - Loads full open-source guitar chord database from tombatossals/chords-db (jsDelivr CDN, MIT)
 * - Parses Harte notation (e.g. "G:maj/3", "E:min7", "F#:min", "A:sus4", "C:7") into readable guitar chords
 * - Handles transposition & capo calculation
 * - Renders interactive SVG guitar fretboard diagrams
 */

const CHORDS_DB_URL = 'https://cdn.jsdelivr.net/gh/tombatossals/chords-db@master/lib/guitar.json';

const CHROMATIC_SHARP = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const NOTE_TO_SEMITONE = {
  C: 0, 'B#': 0,
  'C#': 1, Db: 1,
  D: 2,
  'D#': 3, Eb: 3,
  E: 4, Fb: 4,
  F: 5, 'E#': 5,
  'F#': 6, Gb: 6,
  G: 7,
  'G#': 8, Ab: 8,
  A: 9,
  'A#': 10, Bb: 10,
  B: 11, Cb: 11,
};

// Mapping from our normalized chromatic root to chords-db key names
const DB_KEY_MAP = {
  C: 'C',
  'C#': 'Csharp',
  Db: 'Csharp',
  D: 'D',
  'D#': 'Eb',
  Eb: 'Eb',
  E: 'E',
  F: 'F',
  'F#': 'Fsharp',
  Gb: 'Fsharp',
  G: 'G',
  'G#': 'Ab',
  Ab: 'Ab',
  A: 'A',
  'A#': 'Bb',
  Bb: 'Bb',
  B: 'B',
};

// Display-friendly root labels (prefer standard guitar flats for Bb, Eb, Ab)
const DISPLAY_ROOTS = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

// Fallback essential open/barre voicings if chords-db hasn't finished loading yet
const FALLBACK_VOICINGS = {
  C: { frets: [-1, 3, 2, 0, 1, 0], fingers: [0, 3, 2, 0, 1, 0], baseFret: 1, barres: [] },
  Cm: { frets: [-1, 1, 3, 3, 2, 1], fingers: [0, 1, 3, 4, 2, 1], baseFret: 3, barres: [1] },
  C7: { frets: [-1, 3, 2, 3, 1, 0], fingers: [0, 3, 2, 4, 1, 0], baseFret: 1, barres: [] },
  Cmaj7: { frets: [-1, 3, 2, 0, 0, 0], fingers: [0, 3, 2, 0, 0, 0], baseFret: 1, barres: [] },
  Cadd9: { frets: [-1, 3, 2, 0, 3, 3], fingers: [0, 2, 1, 0, 3, 4], baseFret: 1, barres: [] },
  D: { frets: [-1, -1, 0, 2, 3, 2], fingers: [0, 0, 0, 1, 3, 2], baseFret: 1, barres: [] },
  Dm: { frets: [-1, -1, 0, 2, 3, 1], fingers: [0, 0, 0, 2, 3, 1], baseFret: 1, barres: [] },
  D7: { frets: [-1, -1, 0, 2, 1, 2], fingers: [0, 0, 0, 2, 1, 3], baseFret: 1, barres: [] },
  Dsus4: { frets: [-1, -1, 0, 2, 3, 3], fingers: [0, 0, 0, 1, 2, 3], baseFret: 1, barres: [] },
  Dsus2: { frets: [-1, -1, 0, 2, 3, 0], fingers: [0, 0, 0, 1, 3, 0], baseFret: 1, barres: [] },
  E: { frets: [0, 2, 2, 1, 0, 0], fingers: [0, 2, 3, 1, 0, 0], baseFret: 1, barres: [] },
  Em: { frets: [0, 2, 2, 0, 0, 0], fingers: [0, 2, 3, 0, 0, 0], baseFret: 1, barres: [] },
  Em7: { frets: [0, 2, 2, 0, 3, 3], fingers: [0, 1, 2, 0, 3, 4], baseFret: 1, barres: [] },
  E7: { frets: [0, 2, 0, 1, 0, 0], fingers: [0, 2, 0, 1, 0, 0], baseFret: 1, barres: [] },
  F: { frets: [1, 3, 3, 2, 1, 1], fingers: [1, 3, 4, 2, 1, 1], baseFret: 1, barres: [1] },
  Fm: { frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], baseFret: 1, barres: [1] },
  Fmaj7: { frets: [-1, -1, 3, 2, 1, 0], fingers: [0, 0, 3, 2, 1, 0], baseFret: 1, barres: [] },
  'F#m': { frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], baseFret: 2, barres: [1] },
  G: { frets: [3, 2, 0, 0, 0, 3], fingers: [2, 1, 0, 0, 0, 3], baseFret: 1, barres: [] },
  Gm: { frets: [1, 3, 3, 1, 1, 1], fingers: [1, 3, 4, 1, 1, 1], baseFret: 3, barres: [1] },
  G7: { frets: [3, 2, 0, 0, 0, 1], fingers: [3, 2, 0, 0, 0, 1], baseFret: 1, barres: [] },
  A: { frets: [-1, 0, 2, 2, 2, 0], fingers: [0, 0, 1, 2, 3, 0], baseFret: 1, barres: [] },
  Am: { frets: [-1, 0, 2, 2, 1, 0], fingers: [0, 0, 2, 3, 1, 0], baseFret: 1, barres: [] },
  Am7: { frets: [-1, 0, 2, 0, 1, 0], fingers: [0, 0, 2, 0, 1, 0], baseFret: 1, barres: [] },
  A7: { frets: [-1, 0, 2, 0, 2, 0], fingers: [0, 0, 2, 0, 3, 0], baseFret: 1, barres: [] },
  A7sus4: { frets: [-1, 0, 2, 0, 3, 3], fingers: [0, 0, 1, 0, 3, 4], baseFret: 1, barres: [] },
  Asus4: { frets: [-1, 0, 2, 2, 3, 0], fingers: [0, 0, 1, 2, 3, 0], baseFret: 1, barres: [] },
  Asus2: { frets: [-1, 0, 2, 2, 0, 0], fingers: [0, 0, 1, 2, 0, 0], baseFret: 1, barres: [] },
  E5: { frets: [0, 2, 2, -1, -1, -1], fingers: [0, 1, 2, 0, 0, 0], baseFret: 1, barres: [] },
  A5: { frets: [-1, 0, 2, 2, -1, -1], fingers: [0, 0, 1, 2, 0, 0], baseFret: 1, barres: [] },
  G5: { frets: [3, 5, 5, -1, -1, -1], fingers: [1, 3, 4, 0, 0, 0], baseFret: 1, barres: [] },
  C5: { frets: [-1, 3, 5, 5, -1, -1], fingers: [0, 1, 3, 4, 0, 0], baseFret: 1, barres: [] },
  B: { frets: [-1, 1, 3, 3, 3, 1], fingers: [0, 1, 2, 3, 4, 1], baseFret: 2, barres: [1] },
  Bm: { frets: [-1, 1, 3, 3, 2, 1], fingers: [0, 1, 3, 4, 2, 1], baseFret: 2, barres: [1] },
  B7: { frets: [-1, 2, 1, 2, 0, 2], fingers: [0, 2, 1, 3, 0, 4], baseFret: 1, barres: [] },
  Bb: { frets: [-1, 1, 3, 3, 3, 1], fingers: [0, 1, 2, 3, 4, 1], baseFret: 1, barres: [1] },
};

let chordsDbCache = null;
let chordsDbLoading = null;

/**
 * Fetch the full guitar chords database from jsDelivr CDN (tombatossals/chords-db)
 */
export async function loadChordsDatabase() {
  if (chordsDbCache) return chordsDbCache;
  if (chordsDbLoading) return chordsDbLoading;

  chordsDbLoading = fetch(CHORDS_DB_URL)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json();
    })
    .then((data) => {
      chordsDbCache = data;
      return data;
    })
    .catch((err) => {
      console.warn('chords-db CDN unavailable, using built-in voicings:', err);
      return null;
    });

  return chordsDbLoading;
}

export function getChordsDb() {
  return chordsDbCache;
}

/**
 * Convert Harte chord notation (used by jammai/chords_and_lyrics) into readable guitar chord symbols.
 * Examples:
 *   "G:maj" -> "G"
 *   "E:min" -> "Em"
 *   "G:maj/3" -> "G/B"
 *   "A:min7" -> "Am7"
 *   "D:sus4" -> "Dsus4"
 *   "F#:min" -> "F#m"
 *   "C:maj7" -> "Cmaj7"
 *   "A:7" -> "A7"
 */
export function harteToChordSymbol(raw) {
  if (!raw || typeof raw !== 'string') return '';
  let str = raw.trim();
  if (!str || str === 'N' || str === 'X') return '';

  // Already standard notation (no colon)
  if (!str.includes(':')) {
    return str.replace(/\s+/g, '');
  }

  let bassPart = '';
  const slashIdx = str.indexOf('/');
  if (slashIdx !== -1) {
    bassPart = str.slice(slashIdx + 1).trim();
    str = str.slice(0, slashIdx).trim();
  }

  const [rootRaw, qualityRaw = 'maj'] = str.split(':');
  const rootSemi = NOTE_TO_SEMITONE[rootRaw];
  if (rootSemi === undefined) return raw;

  const root = DISPLAY_ROOTS[rootSemi];
  let q = qualityRaw.trim().toLowerCase();
  // Remove parenthetical alterations like (b7) for clean guitar display
  const cleanQ = q.replace(/\(.*?\)/g, '');

  const qualityMap = {
    maj: '',
    '': '',
    min: 'm',
    m: 'm',
    '7': '7',
    maj7: 'maj7',
    min7: 'm7',
    m7: 'm7',
    dim: 'dim',
    dim7: 'dim7',
    hdim7: 'm7b5',
    aug: 'aug',
    sus2: 'sus2',
    sus4: 'sus4',
    sus: 'sus4',
    '7sus4': '7sus4',
    '5': '5',
    '6': '6',
    min6: 'm6',
    '9': '9',
    maj9: 'maj9',
    min9: 'm9',
    add9: 'add9',
    'maj(9)': 'add9',
    'min(9)': 'madd9',
    '11': '11',
    '13': '13',
  };

  let suffix = qualityMap[q];
  if (suffix === undefined) {
    suffix = qualityMap[cleanQ] !== undefined ? qualityMap[cleanQ] : cleanQ;
  }

  // Convert Harte scale-degree bass (e.g. /3, /5, /b7) to actual bass note
  let slashSuffix = '';
  if (bassPart) {
    const degreeToSemis = {
      '1': 0, b2: 1, '2': 2, b3: 3, '3': 4, '4': 5, '#4': 6, b5: 6,
      '5': 7, '#5': 8, b6: 8, '6': 9, b7: 10, '7': 11,
    };
    if (degreeToSemis[bassPart] !== undefined) {
      const bassNote = DISPLAY_ROOTS[(rootSemi + degreeToSemis[bassPart]) % 12];
      if (bassNote !== root) slashSuffix = `/${bassNote}`;
    } else if (NOTE_TO_SEMITONE[bassPart] !== undefined) {
      const bassNote = DISPLAY_ROOTS[NOTE_TO_SEMITONE[bassPart]];
      if (bassNote !== root) slashSuffix = `/${bassNote}`;
    }
  }

  return `${root}${suffix}${slashSuffix}`;
}

/**
 * Parse a chord symbol like "F#m7/C#" into { root, suffix, bass }
 */
export function parseChordSymbol(symbol) {
  if (!symbol) return null;
  const m = symbol.trim().match(/^([A-G][#b]?)([^/\s]*)(?:\/([A-G][#b]?))?$/);
  if (!m) return null;
  return {
    root: m[1],
    suffix: m[2] || '',
    bass: m[3] || '',
  };
}

/**
 * Transpose a chord symbol by `semitones` (positive or negative)
 */
export function transposeChord(symbol, semitones) {
  if (!semitones) return symbol;
  const parsed = parseChordSymbol(symbol);
  if (!parsed) return symbol;

  const rootSemi = NOTE_TO_SEMITONE[parsed.root];
  if (rootSemi === undefined) return symbol;

  const newRoot = DISPLAY_ROOTS[((rootSemi + semitones) % 12 + 12) % 12];
  let newBass = '';
  if (parsed.bass && NOTE_TO_SEMITONE[parsed.bass] !== undefined) {
    const bSemi = NOTE_TO_SEMITONE[parsed.bass];
    newBass = '/' + DISPLAY_ROOTS[((bSemi + semitones) % 12 + 12) % 12];
  }
  return `${newRoot}${parsed.suffix}${newBass}`;
}

/**
 * Normalize suffix string to chords-db suffix name
 */
function toDbSuffix(suffix, bass) {
  if (bass) {
    // chords-db stores some slash chords like "/B" or "m/B"
    if (suffix === '' || suffix === 'maj') return `/${bass}`;
    if (suffix === 'm') return `m/${bass}`;
  }
  const map = {
    '': 'major',
    maj: 'major',
    M: 'major',
    m: 'minor',
    min: 'minor',
    '-': 'minor',
    '7': '7',
    m7: 'm7',
    min7: 'm7',
    maj7: 'maj7',
    M7: 'maj7',
    sus4: 'sus4',
    sus2: 'sus2',
    sus: 'sus4',
    '7sus4': '7sus4',
    add9: 'add9',
    madd9: 'madd9',
    dim: 'dim',
    dim7: 'dim7',
    aug: 'aug',
    '5': '5',
    '6': '6',
    m6: 'm6',
    '9': '9',
    m9: 'm9',
    maj9: 'maj9',
    m7b5: 'm7b5',
    '11': '11',
    '13': '13',
  };
  return map[suffix] || suffix || 'major';
}

/**
 * Convert a chords-db position object into an enriched object with absoluteFrets
 */
function enrichPosition(pos) {
  const baseFret = pos.baseFret || 1;
  const frets = Array.isArray(pos.frets) ? pos.frets : [-1, 0, 2, 2, 1, 0];
  const absoluteFrets = frets.map((f) => {
    if (f < 0) return -1;
    if (f === 0) return 0;
    return baseFret > 1 ? f + baseFret - 1 : f;
  });
  return {
    frets,
    absoluteFrets,
    fingers: pos.fingers || [0, 0, 0, 0, 0, 0],
    baseFret,
    barres: pos.barres || [],
  };
}

/**
 * Look up all guitar voicing positions for a chord symbol from chords-db (or fallback)
 */
export function getChordPositions(symbol) {
  const parsed = parseChordSymbol(symbol);
  if (!parsed) {
    return [enrichPosition(FALLBACK_VOICINGS.G)];
  }

  const db = chordsDbCache;
  if (db && db.chords) {
    const dbKey = DB_KEY_MAP[parsed.root];
    const entries = db.chords[dbKey];
    if (Array.isArray(entries)) {
      // 1. Exact match (including slash if present)
      if (parsed.bass) {
        const slashSuffix = toDbSuffix(parsed.suffix, parsed.bass);
        const exactSlash = entries.find((e) => e.suffix === slashSuffix);
        if (exactSlash?.positions?.length) {
          return exactSlash.positions.map(enrichPosition);
        }
      }
      // 2. Match base suffix
      const targetSuffix = toDbSuffix(parsed.suffix, '');
      const exact = entries.find((e) => e.suffix === targetSuffix);
      if (exact?.positions?.length) {
        const dbPositions = exact.positions.map(enrichPosition);
        // Prefer standard idiomatic guitar voicing first if DB's first voicing has awkward muted/no-fret strings
        const baseKey = `${parsed.root}${parsed.suffix}`;
        const firstHasFrets = dbPositions[0].frets.some((f) => f > 0);
        if (!firstHasFrets && FALLBACK_VOICINGS[baseKey]) {
          return [enrichPosition(FALLBACK_VOICINGS[baseKey]), ...dbPositions];
        }
        return dbPositions;
      }
      // 3. Fallback to minor/major triad of same root
      const fallbackSuffix = parsed.suffix.startsWith('m') && !parsed.suffix.startsWith('maj') ? 'minor' : 'major';
      const triad = entries.find((e) => e.suffix === fallbackSuffix);
      if (triad?.positions?.length) {
        return triad.positions.map(enrichPosition);
      }
    }
  }

  // Fallback dictionary lookup
  const baseKey = `${parsed.root}${parsed.suffix}`;
  if (FALLBACK_VOICINGS[baseKey]) return [enrichPosition(FALLBACK_VOICINGS[baseKey])];
  const triadKey = `${parsed.root}${parsed.suffix.startsWith('m') && !parsed.suffix.startsWith('maj') ? 'm' : ''}`;
  if (FALLBACK_VOICINGS[triadKey]) return [enrichPosition(FALLBACK_VOICINGS[triadKey])];

  // Programmatic barre transposition from E / Em shape as last resort
  const semi = NOTE_TO_SEMITONE[parsed.root] ?? 0;
  const eOffset = ((semi - 4) % 12 + 12) % 12;
  const isMinor = parsed.suffix.startsWith('m') && !parsed.suffix.startsWith('maj');
  if (eOffset === 0) {
    return [enrichPosition(isMinor ? FALLBACK_VOICINGS.Em : FALLBACK_VOICINGS.E)];
  }
  return [
    enrichPosition({
      frets: isMinor ? [1, 3, 3, 1, 1, 1] : [1, 3, 3, 2, 1, 1],
      fingers: isMinor ? [1, 3, 4, 1, 1, 1] : [1, 3, 4, 2, 1, 1],
      baseFret: eOffset,
      barres: [1],
    }),
  ];
}

/**
 * Render a clean, dark-mode SVG guitar chord diagram
 */
export function renderChordSVG(position) {
  const { frets, fingers, baseFret, barres } = position;
  const numStrings = 6;
  const numFrets = 4;

  const left = 24;
  const top = 22;
  const width = 70;
  const height = 80;
  const strStep = width / (numStrings - 1);
  const fretStep = height / numFrets;

  let svg = `<svg class="chord-svg" viewBox="0 0 112 118" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">`;

  // Nut or base fret indicator
  if (baseFret <= 1) {
    svg += `<rect x="${left - 1}" y="${top - 3}" width="${width + 2}" height="4.5" rx="1.5" fill="var(--chord-nut, #f3f4f6)" />`;
  } else {
    svg += `<text x="${left - 7}" y="${top + fretStep * 0.65}" fill="var(--accent, #f59e0b)" font-size="10.5" font-weight="700" font-family="JetBrains Mono, monospace" text-anchor="end">${baseFret}fr</text>`;
    svg += `<line x1="${left}" y1="${top}" x2="${left + width}" y2="${top}" stroke="var(--chord-fret-strong, #4b5563)" stroke-width="1.5" />`;
  }

  // Horizontal fret lines
  for (let f = 1; f <= numFrets; f++) {
    const y = top + f * fretStep;
    svg += `<line x1="${left}" y1="${y}" x2="${left + width}" y2="${y}" stroke="var(--chord-fret, #334155)" stroke-width="1.2" />`;
  }

  // Vertical string lines (thicker on low E)
  for (let s = 0; s < numStrings; s++) {
    const x = left + s * strStep;
    const sw = (1.6 - s * 0.14).toFixed(2);
    svg += `<line x1="${x}" y1="${top}" x2="${x}" y2="${top + height}" stroke="var(--chord-string, #64748b)" stroke-width="${sw}" />`;
  }

  // Barre bars
  if (Array.isArray(barres) && barres.length) {
    for (const barreFret of barres) {
      if (barreFret < 1 || barreFret > numFrets) continue;
      let firstStr = -1;
      let lastStr = -1;
      frets.forEach((fr, idx) => {
        if (fr === barreFret) {
          if (firstStr === -1) firstStr = idx;
          lastStr = idx;
        }
      });
      if (firstStr !== -1 && lastStr > firstStr) {
        const y = top + (barreFret - 0.5) * fretStep;
        const x1 = left + firstStr * strStep;
        const x2 = left + lastStr * strStep;
        svg += `<rect x="${x1 - 5.5}" y="${y - 5.5}" width="${x2 - x1 + 11}" height="11" rx="5.5" fill="var(--accent, #f59e0b)" opacity="0.92" />`;
      }
    }
  }

  // Dots, open circles, and muted X marks
  for (let s = 0; s < numStrings; s++) {
    const x = left + s * strStep;
    const fret = frets[s];
    const finger = fingers[s];

    if (fret === -1) {
      svg += `<text x="${x}" y="${top - 7}" fill="var(--chord-open, #64748b)" font-size="11" font-weight="700" font-family="Inter, sans-serif" text-anchor="middle">×</text>`;
    } else if (fret === 0) {
      svg += `<circle cx="${x}" cy="${top - 10}" r="3.4" fill="none" stroke="var(--chord-open, #94a3b8)" stroke-width="1.5" />`;
    } else if (fret >= 1 && fret <= numFrets) {
      const y = top + (fret - 0.5) * fretStep;
      svg += `<circle cx="${x}" cy="${y}" r="6.1" fill="var(--accent, #f59e0b)" />`;
      if (finger && finger > 0) {
        svg += `<text x="${x}" y="${y + 3.2}" fill="var(--chord-dot-text, #0c0e13)" font-size="8.8" font-weight="800" font-family="Inter, sans-serif" text-anchor="middle">${finger}</text>`;
      }
    }
  }

  // String names at bottom
  const labels = ['E', 'A', 'D', 'G', 'B', 'e'];
  for (let s = 0; s < numStrings; s++) {
    const x = left + s * strStep;
    svg += `<text x="${x}" y="${top + height + 13}" fill="var(--chord-open, #64748b)" font-size="8.5" font-family="JetBrains Mono, monospace" text-anchor="middle">${labels[s]}</text>`;
  }

  svg += `</svg>`;
  return svg;
}

/**
 * Estimate musical key from a list of chord symbols
 */
export function estimateKey(chords) {
  if (!chords.length) return '—';
  // First chord and most frequent chord heuristic
  const freq = {};
  for (const c of chords) {
    const p = parseChordSymbol(c);
    if (!p) continue;
    const key = `${p.root}${p.suffix.startsWith('m') && !p.suffix.startsWith('maj') ? 'm' : ''}`;
    freq[key] = (freq[key] || 0) + 1;
  }
  const firstParsed = parseChordSymbol(chords[0]);
  if (firstParsed) {
    const firstKey = `${firstParsed.root}${firstParsed.suffix.startsWith('m') && !firstParsed.suffix.startsWith('maj') ? 'm' : ''}`;
    freq[firstKey] = (freq[firstKey] || 0) + 2;
  }
  const sorted = Object.entries(freq).sort((a, b) => b[1] - a[1]);
  return sorted[0]?.[0] || chords[0];
}

export { CHROMATIC_SHARP, DISPLAY_ROOTS, DB_KEY_MAP };

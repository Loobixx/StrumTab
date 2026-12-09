/**
 * 100% Client-Side Music Theory Engine (GitHub Pages Compatible — Zero Backend Required)
 * Loads `tonal@6` via CORS-enabled ESM CDN (esm.sh) with automatic pure-JS fallback if offline.
 */

import { estimateKey, transposeChord } from './chords.js';

let tonalPromise = null;
let tonalLib = null;

async function loadTonal() {
  if (tonalLib) return tonalLib;
  if (!tonalPromise) {
    tonalPromise = import('https://esm.sh/tonal@6')
      .then((mod) => {
        tonalLib = mod;
        return mod;
      })
      .catch(() => null);
  }
  return tonalPromise;
}

// Lazy-loaded on demand when a song is actually opened (keeps initial page load fast)

const TONICS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
const OPEN_FRIENDLY_ROOTS = new Set([
  'C', 'G', 'D', 'A', 'E',
  'Am', 'Em', 'Dm',
  'C7', 'G7', 'D7', 'A7', 'E7', 'B7',
  'Cmaj7', 'Fmaj7', 'Cadd9', 'Em7', 'Am7', 'Dm7', 'Dsus4', 'Dsus2', 'Asus4', 'Asus2', 'A7sus4',
  'E5', 'A5', 'D5',
]);

function analyzeWithTonal(tonal, { chords = [], capo = 0, bpm = 96, measuredBpm = null, timeSig = '4/4' }) {
  const { Chord, Interval, Key, Note, Progression } = tonal;

  function getCoreTriad(symbol) {
    const clean = String(symbol || '').trim().split('/')[0];
    if (!clean) return null;
    const info = Chord.get(clean);
    if (!info.tonic) return null;
    const tonic = Note.simplify(info.tonic);
    const isMinor = info.quality === 'Minor';
    const isDim = info.quality === 'Diminished';
    const isPower = /5$/.test(clean);
    return {
      tonic,
      isMinor,
      isDim,
      isPower,
      triadName: `${tonic}${isDim ? 'dim' : isMinor ? 'm' : ''}`,
      notes: info.notes.map((n) => Note.chroma(n)).filter((x) => x !== undefined),
    };
  }

  const parsed = chords.map(getCoreTriad).filter(Boolean);
  let best = null;

  if (parsed.length) {
    for (const tonic of TONICS) {
      // Major candidate
      const maj = Key.majorKey(tonic);
      const majScaleChromas = new Set(maj.scale.map((n) => Note.chroma(n)));
      const majTriads = new Set(
        maj.triads.map((t) => {
          const p = getCoreTriad(t);
          return p ? p.triadName : t;
        })
      );

      let majScore = 0;
      let majMatched = 0;
      parsed.forEach((ch, idx) => {
        if (majTriads.has(ch.triadName)) {
          majScore += 3;
          majMatched++;
        } else if (ch.notes.length && ch.notes.every((c) => majScaleChromas.has(c))) {
          majScore += 1.6;
          majMatched += 0.7;
        }
        if (ch.tonic === tonic && !ch.isMinor) {
          if (idx === 0) majScore += 2.6;
          if (idx === parsed.length - 1) majScore += 2.0;
        }
      });

      const majConfidence = Math.min(99, Math.round((majMatched / parsed.length) * 100));
      if (!best || majScore > best.score) {
        best = {
          score: majScore,
          tonic,
          mode: 'major',
          shortKey: tonic,
          keyLabel: `${tonic} majeur`,
          confidence: majConfidence,
          scaleNotes: maj.scale,
        };
      }

      // Minor candidate (natural + harmonic)
      const min = Key.minorKey(tonic);
      const minScaleChromas = new Set([
        ...min.natural.scale.map((n) => Note.chroma(n)),
        ...min.harmonic.scale.map((n) => Note.chroma(n)),
      ]);
      const minTriads = new Set(
        [...min.natural.triads, ...min.harmonic.triads].map((t) => {
          const p = getCoreTriad(t);
          return p ? p.triadName : t;
        })
      );

      let minScore = 0;
      let minMatched = 0;
      parsed.forEach((ch, idx) => {
        if (minTriads.has(ch.triadName)) {
          minScore += 3;
          minMatched++;
        } else if (ch.notes.length && ch.notes.every((c) => minScaleChromas.has(c))) {
          minScore += 1.6;
          minMatched += 0.7;
        }
        if (ch.tonic === tonic && (ch.isMinor || ch.isPower)) {
          if (idx === 0) minScore += 2.8;
          if (idx === parsed.length - 1) minScore += 2.0;
        }
      });

      const minConfidence = Math.min(99, Math.round((minMatched / parsed.length) * 100));
      if (!best || minScore > best.score) {
        best = {
          score: minScore,
          tonic,
          mode: 'minor',
          shortKey: `${tonic}m`,
          keyLabel: `${tonic} mineur`,
          confidence: minConfidence,
          scaleNotes: min.natural.scale,
        };
      }
    }
  }

  const keyInfo = best
    ? {
        keyLabel: best.keyLabel,
        shortKey: best.shortKey,
        tonic: best.tonic,
        mode: best.mode,
        confidence: best.confidence,
        scaleNotes: best.scaleNotes,
        romanNumerals: (() => {
          try {
            const clean = chords.slice(0, 8).map((c) => c.split('/')[0].replace(/5$/, ''));
            return Progression.toRomanNumerals(best.tonic, clean).filter(Boolean);
          } catch {
            return [];
          }
        })(),
      }
    : {
        keyLabel: 'Indéterminée',
        shortKey: '—',
        tonic: 'C',
        mode: 'major',
        confidence: 0,
        scaleNotes: [],
        romanNumerals: [],
      };

  // Sounding key with Capo
  let soundingKey = keyInfo.shortKey;
  if (capo > 0 && keyInfo.shortKey !== '—') {
    const isMinor = keyInfo.shortKey.endsWith('m');
    const root = isMinor ? keyInfo.shortKey.slice(0, -1) : keyInfo.shortKey;
    soundingKey = `${Note.simplify(Note.transpose(root, Interval.fromSemitones(capo)))}${isMinor ? 'm' : ''}`;
  }

  // Optimal Capo advisor
  const unique = Array.from(new Set(chords.filter(Boolean)));
  let capoAdvice = { recommendedCapo: capo, openRatio: 100, previewChords: [] };
  if (unique.length) {
    let bestCapo = null;
    for (let c = 0; c <= 7; c++) {
      const shift = Interval.fromSemitones(-c);
      const transposed = unique.map((ch) => {
        const base = ch.split('/')[0];
        const t = Chord.transpose(base, shift);
        if (!t) return base;
        const m = t.match(/^([A-G][#b]?)(.*)$/);
        return m ? `${Note.simplify(m[1])}${m[2]}` : t;
      });
      const openCount = transposed.filter((x) => OPEN_FRIENDLY_ROOTS.has(x)).length;
      const score = openCount * 10 - c * 0.4;
      if (!bestCapo || score > bestCapo.score) {
        bestCapo = {
          score,
          recommendedCapo: c,
          openRatio: Math.round((openCount / unique.length) * 100),
          previewChords: transposed.slice(0, 5),
        };
      }
    }
    capoAdvice = bestCapo;
  }

  return buildFinalReport({ engine: 'tonal', keyInfo, soundingKey, capoAdvice, bpm, measuredBpm, timeSig });
}

function buildFinalReport({ engine, keyInfo, soundingKey, capoAdvice, bpm, measuredBpm, timeSig }) {
  let tempoStatus = 'estimated';
  let tempoDelta = null;
  if (typeof measuredBpm === 'number' && measuredBpm >= 50 && measuredBpm <= 200) {
    const minDiff = Math.min(
      Math.abs(measuredBpm - bpm),
      Math.abs(measuredBpm / 2 - bpm),
      Math.abs(measuredBpm * 2 - bpm)
    );
    tempoDelta = Math.round(minDiff);
    tempoStatus = minDiff <= 5 ? 'verified' : 'adjustable';
  }
  return { engine, key: keyInfo, soundingKey, capoAdvice, timeSig, tempoStatus, tempoDelta };
}

/**
 * Main client-side music analysis entry point (works 100% statically on GitHub Pages)
 */
export async function analyzeSongMusicClient(params) {
  const tonal = await loadTonal();
  if (tonal?.Chord && tonal?.Key) {
    return analyzeWithTonal(tonal, params);
  }

  // Lightweight offline fallback if esm.sh CDN cannot be reached
  const { chords = [], capo = 0, bpm = 96, measuredBpm = null, timeSig = '4/4' } = params;
  const shortKey = estimateKey(chords);
  const isMin = shortKey.endsWith('m');
  const soundingKey = capo > 0 ? transposeChord(shortKey, capo) : shortKey;
  const openCount = chords.filter((c) => OPEN_FRIENDLY_ROOTS.has(c.split('/')[0])).length;
  return buildFinalReport({
    engine: 'local',
    keyInfo: {
      keyLabel: isMin ? `${shortKey.slice(0, -1)} mineur` : `${shortKey} majeur`,
      shortKey,
      tonic: isMin ? shortKey.slice(0, -1) : shortKey,
      mode: isMin ? 'minor' : 'major',
      confidence: 80,
      scaleNotes: [],
      romanNumerals: [],
    },
    soundingKey,
    capoAdvice: {
      recommendedCapo: capo,
      openRatio: chords.length ? Math.round((openCount / chords.length) * 100) : 100,
      previewChords: chords.slice(0, 4),
    },
    bpm,
    measuredBpm,
    timeSig,
  });
}

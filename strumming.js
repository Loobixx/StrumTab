/**
 * Strumming Pattern Library & 6-String ASCII Tablature Generator
 * Step codes:
 *   'D' = Downstroke (↓)
 *   'A' = Accented Downstroke (↓!)
 *   'U' = Upstroke (↑)
 *   'X' = Muted Chuck / Percussive slap (✕)
 *   '-' = Rest / Ghost swing (·)
 */

export const STEP_CYCLE = ['D', 'U', 'A', 'X', '-'];

export const STEP_META = {
  D: { symbol: '↓', label: 'Bas', className: 'beat-down', tabMark: '↓' },
  A: { symbol: '↓!', label: 'Accent', className: 'beat-accent', tabMark: '⇓' },
  U: { symbol: '↑', label: 'Haut', className: 'beat-up', tabMark: '↑' },
  X: { symbol: '✕', label: 'Étouffé', className: 'beat-mute', tabMark: 'x' },
  '-': { symbol: '·', label: 'Silence', className: 'beat-rest', tabMark: '·' },
};

export const STRUM_PATTERNS = [
  {
    id: 'island-pop',
    name: 'Folk / Pop Universel (Feu de camp)',
    level: 'Débutant',
    timeSig: '4/4',
    subdivision: 8,
    bpmDefault: 98,
    counts: ['1', '&', '2', '&', '3', '&', '4', '&'],
    steps: ['D', '-', 'D', 'U', '-', 'U', 'D', 'U'],
    genres: ['pop', 'folk', 'acoustic', 'indie', 'singer', 'country'],
    description: 'Le strumming pattern le plus célèbre à la guitare ! Fonctionne sur des milliers de morceaux pop, folk et rock acoustique.',
    examples: 'Riptide, Brown Eyed Girl, I\'m Yours, Stand By Me',
  },
  {
    id: 'wonderwall',
    name: 'Britpop / Wonderwall Groove',
    level: 'Intermédiaire',
    timeSig: '4/4',
    subdivision: 16,
    bpmDefault: 87,
    counts: ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a'],
    steps: ['A', '-', '-', '-', 'D', '-', 'D', '-', 'A', '-', 'D', 'U', '-', 'U', 'D', 'U'],
    genres: ['britpop', 'alternative', 'rock'],
    description: 'Le vrai groove syncopé de Noel Gallagher en doubles croches : Bas · · · Bas · Bas · Bas · Bas-Haut · Haut-Bas-Haut.',
    examples: 'Wonderwall (Oasis), Boulevard of Broken Dreams',
  },
  {
    id: 'grunge-chuck',
    name: 'Grunge / Rock Percussif (Teen Spirit)',
    level: 'Intermédiaire',
    timeSig: '4/4',
    subdivision: 8,
    bpmDefault: 117,
    counts: ['1', '&', '2', '&', '3', '&', '4', '&'],
    steps: ['A', 'U', 'D', 'X', 'X', 'U', 'D', 'U'],
    genres: ['grunge', 'nirvana', 'punk', 'alternative', 'rock'],
    description: 'Alternance d’attaques énergiques et de 2 coups étouffés (chucks) en plein milieu de mesure — la signature grunge des années 90.',
    examples: 'Smells Like Teen Spirit (Nirvana), Basket Case',
  },
  {
    id: 'pop-chuck',
    name: 'Pop Percussif (avec Chuck)',
    level: 'Intermédiaire',
    timeSig: '4/4',
    subdivision: 8,
    bpmDefault: 102,
    counts: ['1', '&', '2', '&', '3', '&', '4', '&'],
    steps: ['D', '-', 'X', 'U', '-', 'U', 'X', 'U'],
    genres: ['pop', 'ed sheeran', 'acoustic', 'r&b'],
    description: 'Remplace les coups sur les temps 2 et 4 par un étouffement percussif (palm mute / chuck) qui simule une caisse claire.',
    examples: 'Shape of You, Thinking Out Loud, Counting Stars',
  },
  {
    id: 'rock-driving',
    name: 'Rock Croches Énergique',
    level: 'Débutant',
    timeSig: '4/4',
    subdivision: 8,
    bpmDefault: 122,
    counts: ['1', '&', '2', '&', '3', '&', '4', '&'],
    steps: ['A', 'D', 'D', 'D', 'A', 'D', 'D', 'U'],
    genres: ['rock', 'punk', 'grunge', 'metal', 'nirvana'],
    description: 'Battement puissant majoritairement vers le bas avec accents sur les temps 1 et 3. Idéal pour le rock et le grunge.',
    examples: 'Smells Like Teen Spirit, Zombie, Knockin\' on Heaven\'s Door',
  },
  {
    id: 'ballad-slow',
    name: 'Ballade Acoustique Douce',
    level: 'Débutant',
    timeSig: '4/4',
    subdivision: 8,
    bpmDefault: 74,
    counts: ['1', '&', '2', '&', '3', '&', '4', '&'],
    steps: ['A', '-', 'D', '-', 'D', 'U', 'D', 'U'],
    genres: ['ballad', 'slow', 'chanson', 'soul'],
    description: 'Pattern aéré qui laisse sonner les accords ouverts, parfait pour les ballades lentes et les couplets calmes.',
    examples: 'Let It Be, Wish You Were Here, Someone Like You',
  },
  {
    id: 'waltz-68',
    name: 'Ballade 6/8 (Hallelujah / Perfect)',
    level: 'Débutant',
    timeSig: '6/8',
    subdivision: 6,
    bpmDefault: 63,
    counts: ['1', '2', '3', '4', '5', '6'],
    steps: ['A', 'D', 'D', 'A', 'D', 'U'],
    genres: ['6/8', 'waltz', 'hallelujah', 'perfect', 'nothing else matters'],
    description: 'Vrai balancement ternaire en 6/8 (accents sur 1 et 4, 3 croches par temps composé), fidèle aux ballades acoustiques.',
    examples: 'Hallelujah, Perfect (Ed Sheeran), House of the Rising Sun',
  },
  {
    id: 'reggae-skank',
    name: 'Reggae Off-Beat (Skank)',
    level: 'Intermédiaire',
    timeSig: '4/4',
    subdivision: 8,
    bpmDefault: 84,
    counts: ['1', '&', '2', '&', '3', '&', '4', '&'],
    steps: ['X', '-', 'A', 'U', 'X', '-', 'A', '-'],
    genres: ['reggae', 'ska', 'dub', 'marley'],
    description: 'Coups secs et courts sur les contretemps (2 et 4) avec étouffement main gauche/droite sur 1 et 3.',
    examples: 'Three Little Birds, No Woman No Cry, Redemption Song',
  },
  {
    id: 'country-boom',
    name: 'Country / Folk Train',
    level: 'Débutant',
    timeSig: '4/4',
    subdivision: 8,
    bpmDefault: 112,
    counts: ['1', '&', '2', '&', '3', '&', '4', '&'],
    steps: ['A', '-', 'D', 'U', 'A', '-', 'D', 'U'],
    genres: ['country', 'bluegrass', 'folk', 'cash'],
    description: 'Rythme entraînant façon « boom-chicka » : basse marquée sur 1 et 3, accord plein sur 2 et 4.',
    examples: 'Take Me Home Country Roads, Folsom Prison Blues, Jolene',
  },
  {
    id: 'funk-16th',
    name: 'Funk / Disco 16e Groove',
    level: 'Avancé',
    timeSig: '4/4',
    subdivision: 16,
    bpmDefault: 106,
    counts: ['1', 'e', '&', 'a', '2', 'e', '&', 'a', '3', 'e', '&', 'a', '4', 'e', '&', 'a'],
    steps: ['A', 'X', 'U', 'X', 'X', 'U', 'D', 'X', 'X', 'U', 'X', 'U', 'A', 'X', 'D', 'U'],
    genres: ['funk', 'disco', 'daft punk', 'groove', 'soul'],
    description: 'Aller-retour continu en doubles croches mêlant notes étouffées (ghost strums) et accents syncopés.',
    examples: 'Get Lucky, Superstition, Uptown Funk',
  },
  {
    id: 'rumba-latin',
    name: 'Rumba Flamenca / Latino',
    level: 'Avancé',
    timeSig: '4/4',
    subdivision: 8,
    bpmDefault: 116,
    counts: ['1', '&', '2', '&', '3', '&', '4', '&'],
    steps: ['A', 'U', 'X', 'U', '-', 'U', 'X', 'U'],
    genres: ['latin', 'rumba', 'flamenco', 'spanish', 'gipsy'],
    description: 'Rythmique ensoleillée avec frappes percussives (golpe/chuck) et rebonds rapides vers le haut.',
    examples: 'Bamboléo, Hotel California (acoustique), La Bamba',
  },
  {
    id: 'arpeggio-folk',
    name: 'Arpège / Fingerstyle (Égrené)',
    level: 'Intermédiaire',
    timeSig: '4/4',
    subdivision: 8,
    bpmDefault: 86,
    counts: ['1', '&', '2', '&', '3', '&', '4', '&'],
    steps: ['D', 'D', 'D', 'U', 'D', 'U', 'D', 'U'],
    isArpeggio: true,
    arpeggioOrder: [0, 2, 3, 4, 5, 4, 3, 2], // indices from lowest active string to high e
    genres: ['fingerstyle', 'arpeggio', 'classical', 'ballad'],
    description: 'Égrène les cordes une par une en tablature plutôt que de tout gratter d\'un coup. Superbe sur les intros et couplets.',
    examples: 'Everybody Hurts, Dust in the Wind, Nothing Else Matters',
  },
];

export function getPatternById(id) {
  return STRUM_PATTERNS.find((p) => p.id === id) || STRUM_PATTERNS[0];
}

/**
 * Recommend the best strumming pattern based on song title, artist, and genre
 */
export function recommendPatternForSong({ title = '', artist = '', genre = '', bpm = null }) {
  const haystack = `${title} ${artist} ${genre}`.toLowerCase();
  if (haystack.includes('wonderwall') || haystack.includes('oasis') || haystack.includes('britpop')) {
    return getPatternById('wonderwall');
  }
  if (haystack.includes('teen spirit') || haystack.includes('nirvana') || haystack.includes('grunge')) {
    return getPatternById('grunge-chuck');
  }
  if (haystack.includes('hotel california')) {
    return getPatternById('arpeggio-folk');
  }
  if (haystack.includes('hallelujah') || haystack.includes('perfect') || haystack.includes('rising sun') || haystack.includes('nothing else')) {
    return getPatternById('waltz-68');
  }
  if (haystack.includes('reggae') || haystack.includes('marley') || haystack.includes('ska')) {
    return getPatternById('reggae-skank');
  }
  if (haystack.includes('punk') || haystack.includes('metal') || haystack.includes('green day') || haystack.includes('ac/dc') || haystack.includes('cranberries')) {
    return getPatternById('rock-driving');
  }
  if (haystack.includes('country') || haystack.includes('johnny cash') || haystack.includes('dolly') || haystack.includes('denver')) {
    return getPatternById('country-boom');
  }
  if (haystack.includes('funk') || haystack.includes('disco') || haystack.includes('daft punk') || haystack.includes('groove')) {
    return getPatternById('funk-16th');
  }
  if (haystack.includes('latin') || haystack.includes('rumba') || haystack.includes('flamenco') || haystack.includes('spanish')) {
    return getPatternById('rumba-latin');
  }
  if (haystack.includes('ed sheeran') || haystack.includes('shawn mendes') || haystack.includes('bieber')) {
    return getPatternById('pop-chuck');
  }
  if (haystack.includes('beatles') || haystack.includes('adele') || haystack.includes('coldplay') || haystack.includes('ballad')) {
    return getPatternById('ballad-slow');
  }
  // Use real measured BPM when genre/title isn't conclusive!
  if (typeof bpm === 'number' && bpm > 0) {
    if (bpm <= 76) return getPatternById('ballad-slow');
    if (bpm >= 124) return getPatternById('rock-driving');
    if (haystack.includes('rock') || haystack.includes('alternative')) return getPatternById('rock-driving');
  } else if (haystack.includes('rock') || haystack.includes('alternative')) {
    return getPatternById('rock-driving');
  }
  return getPatternById('island-pop');
}

/**
 * Format a pattern into compact readable arrow text: e.g. "↓ · ↓ ↑ · ↑ ↓ ↑"
 */
export function formatPatternArrows(steps) {
  return steps.map((s) => STEP_META[s]?.symbol || '·').join(' ');
}

/**
 * Generate crisp 6-string ASCII guitar tablature blocks for a list of chords + active strumming pattern.
 * frets array from chords-db is [E2, A2, D3, G3, B3, E4] (index 0 = low E, index 5 = high e)
 * Standard tab displays top-to-bottom: e (5), B (4), G (3), D (2), A (1), E (0).
 */
export function generateAsciiTab(chordNames, pattern, getVoicingFn, options = {}) {
  if (!chordNames.length) return [];

  const steps = pattern.steps;
  const isArp = Boolean(pattern.isArpeggio);
  const arpOrder = pattern.arpeggioOrder || [0, 2, 3, 4, 5, 4, 3, 2];

  // Group into lines of 4 measures (2 if 16 steps, or 1 on narrow mobile screens!)
  const measuresPerRow = options.measuresPerRow || (steps.length > 10 ? 2 : 4);
  const rows = [];

  for (let i = 0; i < chordNames.length; i += measuresPerRow) {
    const slice = chordNames.slice(i, i + measuresPerRow);
    const stringLabels = ['e', 'B', 'G', 'D', 'A', 'E'];
    const lines = stringLabels.map((lbl) => `${lbl}|`);
    let chordHeader = '  ';
    let strumHeader = '  ';

    for (const chordName of slice) {
      const voicing = getVoicingFn(chordName);
      const frets = voicing ? voicing.absoluteFrets : [-1, 0, 2, 2, 1, 0];
      // Find lowest non-muted string for arpeggio bass
      const activeStrings = frets
        .map((f, idx) => (f >= 0 ? idx : -1))
        .filter((idx) => idx >= 0);
      const bassIdx = activeStrings.length ? activeStrings[0] : 0;

      const cellWidth = steps.length > 10 ? 3 : 4;
      const measureCharLen = steps.length * cellWidth + 3;

      // Chord header aligned to measure start
      const paddedChord = ` ${chordName}`.padEnd(measureCharLen, ' ');
      chordHeader += paddedChord;

      // Build each step column
      let strumMeasure = ' ';
      for (let sIdx = 0; sIdx < steps.length; sIdx++) {
        const step = steps[sIdx];
        const mark = STEP_META[step]?.tabMark || '·';
        strumMeasure += mark.padEnd(cellWidth, ' ');

        for (let rowIdx = 0; rowIdx < 6; rowIdx++) {
          // rowIdx 0 => high e (string index 5), rowIdx 5 => low E (string index 0)
          const stringIdx = 5 - rowIdx;
          const fret = frets[stringIdx];
          let cell = '-'.repeat(cellWidth);

          if (step === '-') {
            cell = '-'.repeat(cellWidth);
          } else if (step === 'X') {
            cell = fret >= 0 ? 'x'.padEnd(cellWidth, '-') : '-'.repeat(cellWidth);
          } else if (isArp) {
            const targetIdx =
              sIdx === 0
                ? bassIdx
                : arpOrder[sIdx % arpOrder.length];
            const mappedString =
              targetIdx === 0 ? bassIdx : Math.min(5, Math.max(bassIdx, targetIdx));
            if (stringIdx === mappedString && fret >= 0) {
              cell = String(fret).padEnd(cellWidth, '-');
            }
          } else {
            // Normal strum (D, A, U): show chord voicing frets
            if (fret >= 0) {
              // Upstrokes lightly emphasize top 4 strings, downstrokes all active strings
              if (step === 'U' && stringIdx < 2 && activeStrings.length > 4) {
                cell = '-'.repeat(cellWidth);
              } else {
                cell = String(fret).padEnd(cellWidth, '-');
              }
            }
          }

          lines[rowIdx] += (sIdx === 0 ? '-' : '') + cell;
        }
      }

      strumHeader += strumMeasure.padEnd(measureCharLen, ' ');
      for (let r = 0; r < 6; r++) {
        lines[r] += '-|';
      }
    }

    rows.push({
      chordHeader,
      strumHeader,
      tabLines: lines,
      measureStart: i + 1,
      measureEnd: i + slice.length,
    });
  }

  return rows;
}

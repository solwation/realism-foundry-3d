// A chalk hand: capitals in single strokes, as someone writes a board. No font looks like
// this on every device, so the letters are pen paths. This file needs neither Three.js nor a page.
//
// A glyph is its strokes with | between them. Each is a run of points of two digits: x 0–4
// and y 0–6 up from the line. A stroke that starts with ~ is round: its inner points pull
// the line, which passes between them.
const GLYPHS = {
  A: '00 26 40|12 32', B: '00 06|~06 36 34 03|~03 43 40 00', C: '~45 46 06 00 40 41', D: '00 06|~06 46 40 00',
  E: '46 06 00 40|03 33', F: '46 06 00|03 33', G: '~45 46 06 00 40 43|43 23', H: '00 06|40 46|03 43', I: '00 06',
  J: '~36 32 30 00 01', K: '00 06|46 02|13 40', L: '06 00 40', M: '00 06 22 46 40', N: '00 06 40 46',
  O: '~26 06 00 40 46 26', P: '00 06|~06 46 43 03', Q: '~26 06 00 40 46 26|22 40', R: '00 06|~06 46 43 03|13 40',
  S: '~45 46 06 03 43 40 00 01', T: '06 46|26 20', U: '~06 02 00 40 42 46', V: '06 20 46', W: '06 10 24 30 46',
  X: '00 46|06 40', Y: '06 23 46|23 20', Z: '06 46 00 40',
  0: '~26 06 00 40 46 26', 1: '05 16 10', 2: '~05 06 46 43 00|00 40', 3: '~05 06 46 43 13|~13 43 40 00 01',
  4: '30 36 02 42', 5: '46 06 03|~03 44 40 00 01', 6: '~46 06 00 40 43 03 02', 7: '06 46 10',
  8: '~23 03 06 46 43 23|~23 03 00 40 43 23', 9: '~43 03 06 46 43|~43 41 20',
  '.': '00 01', ',': '~12 11 00', "'": '05 06', '"': '05 06|15 16', '-': '03 23', '/': '00 36', '!': '02 06|00 01', '?': '~05 06 46 43 22|20 21',
  '&': '~40 05 26 35 00 20 42', '+': '03 43|21 25', ':': '01 02|04 05', ';': '~12 11 00|14 15', '%': '00 46|~14 04 06 26 24 14|~32 22 20 40 42 32', '=': '02 32|04 34',
  '(': '~16 05 01 10', ')': '~06 15 11 00', '*': '02 24|04 22|11 15', '#': '10 16|30 36|02 42|04 44', '°': '~14 04 06 26 24 14',
  '€': '~45 46 16 10 40 41|02 32|04 34', '$': '~45 46 06 03 43 40 00 01|27 20', '£': '~45 46 16 14 13 00|00 40|03 33'
}
// Marks over a letter, from its middle and its cap line.
const MARKS = {
  '\u0308': '17 18|37 38', '\u030a': '~28 18 17 37 38 28', '\u0301': '17 38', '\u0300': '18 37', '\u0302': '17 28 37',
  '\u030c': '18 27 38', '\u0303': '~17 18 27 37 38', '\u0304': '17 37', '\u0307': '27 28'
}
// Letters that are not a plain one with a mark, and signs written as others.
const SPELL = {
  Æ: 'AE', Œ: 'OE', Ø: 'Ö', Đ: 'D', Ð: 'D', Ł: 'L', ẞ: 'SS', Þ: 'TH', '’': "'", '‘': "'", '´': "'", '`': "'", '“': '"', '”': '"', '–': '-', '—': '-',
  '×': 'X', '…': '...', '•': '*', '½': '1/2', '¼': '1/4', '¾': '3/4'
}
// These hang below the line.
const LOW = new Set([',', ';'])
// The space between two letters, and a word space, in the glyphs' units.
const GAP = 1.5, SPACE = 2.6
/** A capital's height in the glyphs' units, and the room over it for a ring or dots. */
export const CAP = 6
export const MARK_ROOM = 2

const parse = (glyph, dx = 0) => glyph.split('|').map(run => {
  const round = run.startsWith('~')
  return { round, points: (round ? run.slice(1) : run).split(' ').map(p => [+p[0] + dx, +p[1]]) }
})
const LETTERS = Object.fromEntries(Object.entries(GLYPHS).map(([letter, glyph]) => {
  const strokes = parse(glyph)
  if (LOW.has(letter)) for (const { points } of strokes) for (const p of points) p[1] -= 1.2
  return [letter, { strokes, width: Math.max(...strokes.flatMap(s => s.points.map(p => p[0]))) }]
}))
const has = (table, c) => Object.hasOwn(table, c)

/** Text as the hand can write it: Latin capitals, digits and common signs. Anything else is left out. */
export function chalkText(text) {
  const spelled = [...text.toUpperCase().normalize('NFC')].map(c => has(SPELL, c) ? SPELL[c] : c).join('').normalize('NFD')
  return [...spelled].map(c => /\s/.test(c) ? ' ' : c).filter(c => c === ' ' || has(LETTERS, c) || has(MARKS, c)).join('').replace(/ +/g, ' ').trim()
}

/** The pen paths of one line from x = 0, as a list of strokes for each letter, and the line's width. The text comes from chalkText. */
export function chalkStrokes(text) {
  const strokes = []
  let x = 0, last = 0
  for (const c of text) {
    if (c === ' ') { x += SPACE; continue }
    if (has(MARKS, c)) {
      strokes.at(-1)?.push(...parse(MARKS[c], x - GAP - last / 2 - 2))
      continue
    }
    const { strokes: own, width } = LETTERS[c]
    strokes.push(own.map(s => ({ round: s.round, points: s.points.map(p => [p[0] + x, p[1]]) })))
    last = width
    x += width + GAP
  }
  return { strokes, width: Math.max(0, x - GAP) }
}

/** A stroke as short straight pieces. A round one is a chain of curves through the middles of its inner points. */
export function flatten({ points, round }, steps = 6) {
  if (!round || points.length < 3) return points
  const line = [points[0]], last = points.length - 1
  for (let i = 1; i < last; i++) {
    const a = line.at(-1), b = points[i], c = i === last - 1 ? points[last] : [(b[0] + points[i + 1][0]) / 2, (b[1] + points[i + 1][1]) / 2]
    for (let k = 1; k <= steps; k++) {
      const t = k / steps, u = 1 - t
      line.push([0, 1].map(j => u * u * a[j] + 2 * u * t * b[j] + t * t * c[j]))
    }
  }
  return line
}

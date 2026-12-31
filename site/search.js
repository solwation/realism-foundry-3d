// Where each kind belongs in the library, and the text search over the saved
// models. Reads catalog data only, so no model has to be loaded to be found.
const groups = [
  ['Kitchen', 'Coffee equipment', 'espresso grinder jug bean'],
  ['Kitchen', 'Tableware', 'mug saucer spoon'],
  ['Bar', 'Drinks & glasses', 'glass drink bottle'],
  ['Bar', 'Snacks', 'snacks'],
  ['Bar', 'Bar tools', 'shaker jigger strainer scoop corkscrew coaster toolMat'],
  ['Bar', 'Equipment', 'fridge glassShelf taps bell chalkboard'],
  ['Exterior', 'Waterfront', 'waterfront'],
  ['Interior', 'Furniture', 'sofa stool banquette loungeTable loftBed belongings'],
  ['Interior', 'Plants', 'palm'],
  ['Interior', 'Decor & lighting', 'clock lamp winter summer oktoberfest newYear gramophone'],
  ['Interior', 'Materials', 'board slab'],
  ['Interior', 'Panelling & ceilings', 'counterFront cofferedCeiling'],
  ['Characters', 'People', 'human'],
  ['Characters', 'Animals', 'dog']
]
/** [category, subcategory] of a kind. */
export function placeOf(kind) {
  const found = groups.find(([, , kinds]) => kinds.split(' ').includes(kind))
  return found ? found.slice(0, 2) : ['Other', 'Unclassified']
}

/** Words without case, accents or punctuation. Names like limeWheel are two words. */
export function words(text) {
  return String(text).replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').normalize('NFD').replace(/\p{M}/gu, '')
    .toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)
}

// Named choices: those the preset makes, and the finishes it leaves at their default.
function choicesOf({ kind, options = {} }, recipes) {
  const parameters = recipes?.[kind]?.parameters ?? {}
  const defaults = Object.entries(parameters).filter(([key, p]) => p.type === 'finish' && !(key in options)).map(([, p]) => p.default)
  return [...Object.values(options), ...defaults].filter(v => typeof v === 'string' && v !== 'none' && !v.startsWith('#'))
}

/**
 * Prepares a catalog and returns search(query), which lists the entries that
 * match every word, best first and otherwise in catalog order. A name counts
 * more than a kind, a kind more than a category and that more than a choice.
 * An empty query lists everything.
 */
export function searcher({ saved, recipes }) {
  const index = saved.map(entry => [
    [8, words(entry.name ?? '')],
    [4, words(entry.kind ?? '')],
    [2, words(placeOf(entry.kind).join(' '))],
    [1, words(choicesOf(entry, recipes).join(' '))]
  ])
  const rate = (word, token) => word === token ? 4 : word.startsWith(token) ? 3 : token.length > 2 && word.includes(token) ? 1 : 0
  function score(fields, token) {
    let best = 0
    for (const [weight, list] of fields) for (const word of list) best = Math.max(best, weight * rate(word, token))
    // "clocks" finds a clock.
    return best || (token.length > 3 && token.endsWith('s') ? score(fields, token.slice(0, -1)) : 0)
  }
  return query => {
    const tokens = words(query), hits = []
    for (const [i, fields] of index.entries()) {
      const scores = tokens.map(token => score(fields, token))
      if (!scores.every(Boolean)) continue
      // "Beer" is the closest answer to beer, before "Beer mug".
      const name = fields[0][1], whole = name.length > 0 && name.every(word => tokens.includes(word))
      hits.push([scores.reduce((a, b) => a + b, 0) + (whole ? 1 : 0), i])
    }
    return hits.sort((a, b) => b[0] - a[0] || a[1] - b[1]).map(([, i]) => saved[i])
  }
}

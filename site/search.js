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
  ['Exterior', 'Garden', 'dugTurf'],
  ['Exterior', 'Vehicles', 'bicycle escooter'],
  ['Interior', 'Furniture', 'sofa stool banquette loungeTable desk deskChair secretary bookcase cabinet wardrobe chest loftBed belongings'],
  ['Interior', 'Plants', 'palm'],
  ['Interior', 'Decor & lighting', 'clock lamp lampshade spotlights winter summer oktoberfest newYear gramophone curtain'],
  ['Interior', 'Toys', 'blaster blasterGear lightSabre sandToys'],
  ['Interior', 'Materials', 'board slab'],
  ['Interior', 'Panelling & ceilings', 'counterFront cofferedCeiling'],
  ['Characters', 'People', 'human child'],
  ['Characters', 'Animals', 'dog cat squirrel fish shark pony mussel butterfly hedgehog earthworm bird duck']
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
 * most, then an alias, a kind or tag, a category and last a choice.
 * An empty query lists everything.
 */
export function searcher({ saved, recipes, tags = {} }) {
  const index = saved.map(entry => [
    [8, words(entry.name ?? '')],
    [6, words((entry.aliases ?? []).join(' '))],
    [4, words([entry.kind ?? '', ...(entry.tags ?? []).map(tag => tags[tag]?.label ?? tag)].join(' '))],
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

export const sorts = { best: 'Best match', name: 'Name', category: 'Category' }
const plain = { query: '', category: '', section: '', tags: [], sort: 'best', animated: false, recent: '' }

/**
 * browse(view) returns the entries to show and, for each tag, how many there
 * are if it is chosen. keep(entry) can leave out more. Tags in one group widen the choice, groups narrow it.
 */
export function library(catalog) {
  const find = searcher(catalog), vocabulary = catalog.tags ?? {}
  const place = new Map(catalog.saved.map(entry => [entry, placeOf(entry.kind)]))
  const alphabet = new Intl.Collator('en', { numeric: true }), name = entry => entry.name ?? ''
  const order = {
    name: (a, b) => alphabet.compare(name(a), name(b)),
    category: (a, b) => alphabet.compare(place.get(a).join(), place.get(b).join()) || order.name(a, b)
  }
  return (view, keep = () => true) => {
    const { query, category, section, tags, sort } = { ...plain, ...view }
    const chosen = Map.groupBy(tags.filter(tag => Object.hasOwn(vocabulary, tag)), tag => vocabulary[tag].group)
    const fits = (entry, except) => [...chosen].every(([group, any]) => group === except || any.some(tag => entry.tags?.includes(tag)))
    const listed = find(query).filter(entry => {
      const [group, part] = place.get(entry)
      return keep(entry) && (!category || category === group && (!section || section === part))
    })
    const counts = Object.fromEntries(Object.entries(vocabulary).map(([tag, { group }]) =>
      [tag, listed.filter(entry => entry.tags?.includes(tag) && fits(entry, group)).length]))
    const found = listed.filter(entry => fits(entry))
    return { found: order[sort] ? found.sort(order[sort]) : found, counts }
  }
}

/** The view in an address. Anything the catalog does not know is left out. */
export function readView(params, catalog) {
  const get = key => params.get(key) ?? '', places = catalog.saved.map(entry => placeOf(entry.kind))
  const category = places.some(([group]) => group === get('category')) ? get('category') : ''
  const section = category && places.some(([group, part]) => group === category && part === get('section')) ? get('section') : ''
  const tags = [...new Set(get('tags').split(','))].filter(tag => Object.hasOwn(catalog.tags ?? {}, tag))
  return { query: get('q').slice(0, 100), category, section, tags, sort: Object.hasOwn(sorts, get('sort')) ? get('sort') : 'best', animated: get('animated') === '1', recent: ['any', 'new', 'added', 'changed'].includes(get('recent')) ? get('recent') : '' }
}
/** Writes a view to the address, without what is at its default, and keeps the rest of it. */
export function writeView(url, view) {
  const { query, category, section, tags, sort, animated, recent } = { ...plain, ...view }, result = new URL(url)
  const values = { q: query.trim(), category, section, tags: tags.join(), sort: sort === 'best' ? '' : sort, animated: animated ? '1' : '', recent }
  for (const [key, value] of Object.entries(values)) value ? result.searchParams.set(key, value) : result.searchParams.delete(key)
  return result
}

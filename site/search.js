import { meanings, swedish } from './swedish.js'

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

const meaning = new Map(meanings.flatMap(([from, to]) => from.split(' ').map(word => [words(word)[0], words(to)])))
const small = new Set(words('a an the of with on in and or en ett med på i och av till för'))
const linking = new Set(words('of with on in med på i av'))

/**
 * Prepares a catalog and returns search(query), which gives { found, left }. found lists the entries that
 * match every word, best first and otherwise in catalog order. A name counts most, in English or Swedish,
 * then an alias, a kind or tag, a category and last a choice. An empty query lists everything.
 * If nothing has every word, found has the closest and left the words that they lack.
 */
export function searcher({ saved, recipes, tags = {} }) {
  const index = saved.map(entry => {
    const local = swedish[entry.path?.match(/([^/]+)\.glb$/i)?.[1]]
    return [
      [8, words(entry.name ?? '')],
      [8, words(local?.name ?? '')],
      [6, words((entry.aliases ?? []).join(' ') + ' ' + (local?.words ?? ''))],
      [4, words([entry.kind ?? '', ...(entry.tags ?? []).map(tag => tags[tag]?.label ?? tag)].join(' '))],
      [2, words(placeOf(entry.kind).join(' '))],
      [1, words(choicesOf(entry, recipes).join(' '))]
    ]
  })
  const known = new Set(index.flatMap(fields => fields.flatMap(([, list]) => list)))
  // How well one typed word fits each entry. A word that exists is meant as such, so "board" leaves out a sideboard.
  function fit(token) {
    const others = meaning.get(token), part = token.length > 2 && !known.has(token) && !others
    const rate = word => word === token ? 4 : others?.includes(word) ? 3 : !others && word.startsWith(token) ? 3 : part && word.includes(token) ? 1 : 0
    return index.map(fields => fields.reduce((best, [weight, list]) => list.reduce((best, word) => Math.max(best, weight*rate(word)), best), 0))
  }
  // "clocks" finds a clock, and "stolar" a stol.
  function scores(token) {
    const best = fit(token), one = token.length > 3 && /[^s]s$/.test(token) ? fit(token.slice(0, -1)) : null
    if (one) for (const [i, score] of one.entries()) best[i] ||= score
    const stem = token.match(/^(.{3,})(?:ar|or|er|en|et|na|a)$/)?.[1]
    return stem && !best.some(Boolean) ? fit(stem) : best
  }
  return query => {
    const typed = words(query), some = typed.filter(word => !small.has(word)), tokens = (some.length ? some : typed).slice(0, 30)
    const columns = tokens.map(scores), all = (1 << tokens.length) - 1
    const hits = saved.map((_, i) => {
      // "Beer" is the closest answer to beer, before "Beer mug".
      const whole = index[i].slice(0, 2).some(([, name]) => name.length > 0 && name.every(word => typed.includes(word)))
      return { i, mask: columns.reduce((mask, column, t) => column[i] ? mask | 1 << t : mask, 0), score: columns.reduce((sum, column) => sum + column[i], 0) + (whole ? 1 : 0) }
    })
    // The thing itself comes last, or before "with": a chair in "purple chair" and "chair with wheels".
    const link = typed.findIndex((word, i) => i && linking.has(word)), head = Math.max(0, tokens.indexOf(typed.slice(0, link < 0 ? undefined : link).findLast(word => tokens.includes(word))))
    const worth = ({ mask, score }) => mask.toString(2).replaceAll('0', '').length*1e6 + (mask >> head & 1)*1e5 + score
    const mask = hits.some(hit => hit.mask === all) ? all : hits.reduce((best, hit) => worth(hit) > worth(best) ? hit : best, { mask: 0, score: 0 }).mask
    return {
      found: mask || !all ? hits.filter(hit => hit.mask === mask).sort((a, b) => b.score - a.score || a.i - b.i).map(hit => saved[hit.i]) : [],
      left: tokens.filter((_, t) => !(mask >> t & 1))
    }
  }
}

export const sorts = { best: 'Best match', name: 'Name', category: 'Category' }
/** What the first choice above is called without a search, when there is nothing to match. */
export const newest = 'New first'
const ranks = { new: 0, added: 1, changed: 1 }
const plain = { query: '', category: '', section: '', tags: [], sort: 'best', animated: false, recent: '' }

/**
 * browse(view) returns the entries to show, the words they lack (left), how many the
 * words alone would give (wide) and, for each tag, how many there are if it is chosen. keep(entry) can leave out more. Tags in one group widen the choice, groups narrow it.
 * Without words and a chosen order the new models come first, then those with changes, then the rest. recently has the state of each, as recentState() tells it.
 */
export function library(catalog) {
  const find = searcher(catalog), vocabulary = catalog.tags ?? {}
  const place = new Map(catalog.saved.map(entry => [entry, placeOf(entry.kind)]))
  const alphabet = new Intl.Collator('en', { numeric: true }), name = entry => entry.name ?? ''
  const order = {
    name: (a, b) => alphabet.compare(name(a), name(b)),
    category: (a, b) => alphabet.compare(place.get(a).join(), place.get(b).join()) || order.name(a, b)
  }
  const rank = state => ranks[state] ?? 2
  return (view, keep = () => true, recently = new Map()) => {
    const { query, category, section, tags, sort } = { ...plain, ...view }
    const chosen = Map.groupBy(tags.filter(tag => Object.hasOwn(vocabulary, tag)), tag => vocabulary[tag].group)
    const fits = (entry, except) => [...chosen].every(([group, any]) => group === except || any.some(tag => entry.tags?.includes(tag)))
    const { found: hits, left } = find(query), listed = hits.filter(entry => {
      const [group, part] = place.get(entry)
      return keep(entry) && (!category || category === group && (!section || section === part))
    })
    const counts = Object.fromEntries(Object.entries(vocabulary).map(([tag, { group }]) =>
      [tag, listed.filter(entry => entry.tags?.includes(tag) && fits(entry, group)).length]))
    const found = listed.filter(entry => fits(entry))
    const chosenOrder = order[sort] ?? (query.trim() ? null : (a, b) => rank(recently.get(a)) - rank(recently.get(b)))
    return { found: chosenOrder ? found.sort(chosenOrder) : found, counts, left, wide: hits.length }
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

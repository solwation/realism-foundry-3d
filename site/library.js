import { placeOf, searcher } from './search.js'

/**
 * Library pagination, category/section helpers and thumbnail path mapping.
 * Delegates taxonomy (placeOf) and ranked search (searcher) to site/search.js.
 */

export const DEFAULT_PAGE_SIZE = 100

/**
 * Derive the canonical static thumbnail path for a catalog entry.
 * Uses entry.thumbnail if provided, otherwise maps examples/<stem>.glb -> thumbnails/<stem>.webp.
 */
export function thumbnailPathFor(entry) {
  if (typeof entry?.thumbnail === 'string' && entry.thumbnail) return entry.thumbnail
  const path = typeof entry === 'string' ? entry : entry?.path
  if (typeof path !== 'string' || !path) return null
  const file = path.split('/').pop()
  const stem = file.replace(/\.glb$/i, '')
  return stem ? 'thumbnails/' + stem + '.webp' : null
}

/**
 * Prepare a catalog index using site/search.js (placeOf, searcher) so filtering
 * and paginating 1,000+ models stays well under 100 ms.
 */
export function createLibraryIndex(catalogOrSaved) {
  const catalog = Array.isArray(catalogOrSaved)
    ? { saved: catalogOrSaved, recipes: {} }
    : catalogOrSaved
  const saved = catalog.saved ?? []
  const find = searcher(catalog)

  const items = saved.map((entry, index) => {
    const [group, section] = placeOf(entry.kind)
    return {
      entry,
      index,
      group,
      section,
      thumbnail: thumbnailPathFor(entry)
    }
  })

  const byEntry = new Map(items.map(item => [item.entry, item]))
  const categories = [...new Set(items.map(item => item.group))]
  const sectionsByCategory = new Map()
  for (const category of categories) {
    sectionsByCategory.set(
      category,
      [...new Set(items.filter(item => item.group === category).map(item => item.section))]
    )
  }

  function filter({ category = '', subcategory = '', query = '' } = {}) {
    const matched = query.trim() ? find(query) : saved
    const result = []
    for (let i = 0; i < matched.length; i++) {
      const item = byEntry.get(matched[i])
      if (!item) continue
      if (category && item.group !== category) continue
      if (category && subcategory && item.section !== subcategory) continue
      result.push(item)
    }
    return result
  }

  function paginate(filtered, page = 1, pageSize = DEFAULT_PAGE_SIZE) {
    const total = filtered.length
    const pages = Math.max(1, Math.ceil(total / pageSize))
    const current = Math.min(Math.max(1, page), pages)
    const start = (current - 1) * pageSize
    const end = Math.min(start + pageSize, total)
    return {
      items: filtered.slice(start, end),
      page: current,
      pages,
      total,
      start,
      end
    }
  }

  function pageOf(filtered, entry, pageSize = DEFAULT_PAGE_SIZE) {
    const pos = filtered.findIndex(item => item.entry === entry)
    if (pos < 0) return -1
    return Math.floor(pos / pageSize) + 1
  }

  return {
    items,
    categories,
    sectionsFor: category => sectionsByCategory.get(category) ?? [],
    get: entry => byEntry.get(entry),
    filter,
    paginate,
    pageOf
  }
}

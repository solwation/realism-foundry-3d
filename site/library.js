import { placeOf } from './search.js'

/**
 * Library pagination, category/section helpers and thumbnail path mapping.
 * Search, tags, filters and sorting are in site/search.js.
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
 * Prepare a catalog index: the place, thumbnail and page of each entry.
 */
export function createLibraryIndex(catalogOrSaved) {
  const catalog = Array.isArray(catalogOrSaved)
    ? { saved: catalogOrSaved, recipes: {} }
    : catalogOrSaved
  const saved = catalog.saved ?? []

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
    paginate,
    pageOf
  }
}

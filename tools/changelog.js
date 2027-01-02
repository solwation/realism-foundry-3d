// What each release changed, for the studio. tools/build.js writes the list to dist/changelog.json.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'

const empty = { recipes: {}, saved: [] }, same = (a, b) => JSON.stringify(a) === JSON.stringify(b)

/** The release that last changed any of these files. changes holds [version, changed files] for each release, oldest first. */
export const lastChange = (changes, files) => changes.findLast(([, changed]) => files.some(file => changed.includes(file)))?.[0]

/**
 * A version for every sync module and every model. It is the release that last changed its files, so a project
 * has an update when the version is higher than the one in its foundry.lock.json.
 * modules maps a module to its files, kinds lists the models in catalog.json and source reads a file in src.
 */
export function modelVersions(changes, modules, kinds, source) {
  const versions = Object.fromEntries(Object.entries(modules).map(([name, files]) => [name, lastChange(changes, [...files, 'LICENSE'])]))
  // Binary assets affect the version but cannot export a generator. Read shared code only once.
  const code = new Map()
  const models = Object.fromEntries(kinds.map(kind => {
    const declaration = new RegExp(`^export function ${kind}\\b`, 'm')
    const makes = file => {
      if (!/\.[jt]s$/.test(file)) return false
      if (!code.has(file)) code.set(file, source(file))
      return declaration.test(code.get(file))
    }
    const [module] = Object.keys(modules).filter(name => modules[name].some(makes)).sort((a, b) => modules[a].length - modules[b].length)
    if (!module) throw Error('No sync module delivers ' + kind)
    return [kind, { version: versions[module], module }]
  }))
  return { schemaVersion: 1, release: changes.at(-1)[0], models, modules: versions }
}

/** New option names and new choices of an option, as "option" or "option: choice". */
export function additions(before = {}, after = {}) {
  return Object.entries(after).flatMap(([key, p]) => {
    if (!Object.hasOwn(before, key)) return [key]
    const old = before[key].enum ?? []
    return old.length ? (p.enum ?? []).filter(choice => !old.includes(choice)).map(choice => `${key}: ${choice}`) : []
  })
}

/**
 * What one commit did to the models. files are its changed paths, before and after the catalogs around it, and
 * users(file) lists the kinds that a file in src serves. Kinds in `changed` look or work differently. In `shared`
 * only code changed that they have in common with other models.
 * Saved files are checked against their recipes in CI, so a saved file that changed proves that its kind did.
 */
export function effect({ files, before = empty, after = empty, users }) {
  const saved = after.saved.filter(({ path, options }) => files.includes(path) || !same(before.saved.find(entry => entry.path === path)?.options, options))
  const named = new Set([...Object.keys(after.recipes).filter(kind => !same(before.recipes[kind], after.recipes[kind])),
    ...saved.filter(({ path }) => files.includes(path)).map(({ kind }) => kind)])
  const changed = new Set(named), shared = new Set()
  for (const file of files) {
    const kinds = users(file), known = kinds.filter(kind => named.has(kind))
    // A few kinds can be one family, such as adults and children. More have only a tool in common.
    const all = kinds.length === 1 || !known.length && kinds.length < 6
    for (const kind of kinds) if (all) changed.add(kind); else shared.add(kind)
  }
  return { changed: [...changed], shared: [...shared].filter(kind => !changed.has(kind)), saved: saved.map(({ path }) => path) }
}

/**
 * The list for the studio, newest release first. releases holds { version, date, commits: [{ title, files, before,
 * after }], before, after }, oldest first. Kinds and saved models that have left the catalog are left out.
 */
export function changelog(releases, users, { recipes, saved }) {
  const kinds = list => list.filter(kind => Object.hasOwn(recipes, kind)), paths = new Set(saved.map(({ path }) => path))
  return releases.map(({ version, date, commits, before = empty, after = empty }) => {
    const added = Object.keys(recipes).flatMap(kind => before.recipes[kind] && after.recipes[kind] ?
      [[kind, additions(before.recipes[kind].parameters, after.recipes[kind].parameters)]].filter(([, list]) => list.length) : [])
    return {
      version, date,
      kinds: kinds(Object.keys(after.recipes).filter(kind => !before.recipes[kind])),
      models: after.saved.filter(({ path }) => paths.has(path) && !before.saved.some(entry => entry.path === path)).map(({ path }) => path),
      added: Object.fromEntries(added),
      changes: commits.map(({ title, ...commit }) => {
        const { changed, shared, saved: models } = effect({ ...commit, users })
        return { title, changed: kinds(changed), shared: kinds(shared), models: models.filter(path => paths.has(path)) }
      })
    }
  }).reverse()
}

/** Reads the releases from the tags of this clone. Without tags there are none, as in a shallow clone or a copy. */
export function readReleases() {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 2**28, stdio: ['ignore', 'pipe', 'ignore'] })
  const catalogs = new Map(), catalogAt = ref => {
    if (!catalogs.has(ref)) catalogs.set(ref, git('ls-tree', '--name-only', ref, 'catalog.json') ? JSON.parse(git('show', ref + ':catalog.json')) : empty)
    return { recipes: {}, saved: [], ...catalogs.get(ref) }
  }
  let tags
  try {
    if (!existsSync('.git')) return []
    tags = git('tag', '-l', 'v*', '--merged', 'HEAD', '--sort=v:refname').split('\n').filter(Boolean)
  } catch { return [] }
  return tags.map((tag, i) => {
    const last = tags[i - 1], before = last ? catalogAt(last) : empty, after = catalogAt(tag)
    const commits = git('log', '--first-parent', '--no-renames', '--name-only', '--format=%x00%H%x01%P%x01%s%x01', last ? last + '..' + tag : tag, '--', 'src', 'examples', 'catalog.json', 'LICENSE')
      .split('\0').filter(Boolean).map(text => {
        const [hash, parents, title, files] = text.split('\x01'), paths = files.trim().split('\n').filter(Boolean)
        const around = paths.includes('catalog.json') ? { before: parents ? catalogAt(parents.split(' ')[0]) : empty, after: catalogAt(hash) } : { before: after, after }
        return { title, files: paths, ...around }
      })
    return { version: tag.slice(1), date: new Date(git('log', '-1', '--format=%cI', tag).trim()).toISOString().slice(0, 10), before, after, commits }
  })
}

/** The kinds that each file in src serves today. */
export function usersOf(catalog) {
  const modules = JSON.parse(execFileSync(process.execPath, ['tools/sync.js', 'modules'], { encoding: 'utf8' }))
  const { models } = modelVersions([['0', Object.values(modules).flat()]], modules, Object.keys(catalog.recipes), file => readFileSync('src/' + file, 'utf8'))
  const users = Map.groupBy(Object.entries(models).flatMap(([kind, { module }]) => modules[module].map(file => ['src/' + file, kind])), ([file]) => file)
  return file => (users.get(file) ?? []).map(([, kind]) => kind)
}

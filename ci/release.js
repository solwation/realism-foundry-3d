// node ci/release.js [notes file] [model versions file]
// What a green push to main releases: prints the new version, or nothing when no project would get anything new.
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const parts = version => version.split('.').map(Number)
const newer = (a, b) => { const i = a.findIndex((n, k) => n !== b[k]); return i >= 0 && a[i] > b[i] }

/** The version in package.json when someone has raised it above the last release, otherwise the next patch. */
export function nextVersion(last, declared) {
  if (!last || newer(parts(declared), parts(last))) return declared
  const [major, minor, patch] = parts(last)
  return [major, minor, patch + 1].join('.')
}

/** Each commit's own words, newest first, without its trailers. */
export function releaseNotes(commits) {
  return commits.map(message => {
    const [title, ...body] = message.trim().split('\n')
    const text = body.filter(line => !/^(Co-Authored-By|Claude-Session|Signed-off-by): |^(Fixes|Closes|Refs) #\d+$/i.test(line)).join('\n')
    return ['## ' + title, text.replace(/\n{3,}/g, '\n\n').trim()].filter(Boolean).join('\n\n')
  }).join('\n\n') + '\n'
}

/** The release that last changed any of these files. changes holds [version, changed files] for each release, oldest first. */
export const lastChange = (changes, files) => changes.findLast(([, changed]) => files.some(file => changed.includes(file)))?.[0]

/**
 * A version for every sync module and every model. It is the release that last changed its files, so a project
 * has an update when the version is higher than the one in its foundry.lock.json.
 * modules maps a module to its files, kinds lists the models in catalog.json and source reads a file in src.
 */
export function modelVersions(changes, modules, kinds, source) {
  const versions = Object.fromEntries(Object.entries(modules).map(([name, files]) => [name, lastChange(changes, [...files, 'LICENSE'])]))
  const models = Object.fromEntries(kinds.map(kind => {
    const makes = file => new RegExp(`^export function ${kind}\\b`, 'm').test(source(file))
    const [module] = Object.keys(modules).filter(name => modules[name].some(makes)).sort((a, b) => modules[a].length - modules[b].length)
    if (!module) throw Error('No sync module delivers ' + kind)
    return [kind, { version: versions[module], module }]
  }))
  return { schemaVersion: 1, release: changes.at(-1)[0], models, modules: versions }
}

/** The first line of the notes: what a project may have to update. */
export function changedLine({ release, models, modules }) {
  const names = Object.keys(models).filter(kind => models[kind].version === release)
  const rest = Object.keys(modules).filter(name => modules[name] === release && !names.includes(name) && !names.some(kind => models[kind].module === name))
  return names.length + rest.length ? 'Changed models: ' + (names.join(', ') || 'none') + '.' + (rest.length ? ' Other changed modules: ' + rest.join(', ') + '.' : '') : 'No model changed.'
}

/** Files a project installs or that shape what it installs. */
const SHIPPED = ['src', 'tools', 'catalog.json', 'examples', 'LICENSE']

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  const tags = git('tag', '-l', 'v*', '--merged', 'HEAD', '--sort=v:refname').split('\n').filter(Boolean), tag = tags.at(-1)
  if (!tag || git('diff', '--name-only', tag, 'HEAD', '--', ...SHIPPED)) {
    const version = nextVersion(tag?.slice(1), JSON.parse(readFileSync('package.json', 'utf8')).version)
    const [, , notes, versions] = process.argv, commits = git('log', '--no-merges', '--format=%B%x00', tag ? tag + '..HEAD' : 'HEAD', '--', ...SHIPPED).split('\0').filter(text => text.trim())
    const refs = [...tags, 'HEAD'], names = text => text.split('\n').map(path => path.replace(/^src\//, ''))
    const changes = refs.map((ref, i) => [ref === 'HEAD' ? version : ref.slice(1),
      names(i ? git('diff', '--name-only', '--no-renames', refs[i - 1], ref, '--', 'src', 'LICENSE') : git('ls-tree', '-r', '--name-only', ref, 'src', 'LICENSE'))])
    const modules = JSON.parse(execFileSync(process.execPath, ['tools/sync.js', 'modules'], { encoding: 'utf8' }))
    const kinds = Object.keys(JSON.parse(readFileSync('catalog.json', 'utf8')).recipes)
    const list = modelVersions(changes, modules, kinds, file => readFileSync('src/' + file, 'utf8'))
    if (notes) writeFileSync(notes, changedLine(list) + '\n\n' + releaseNotes(commits))
    if (versions) writeFileSync(versions, JSON.stringify(list, null, 2) + '\n')
    console.log(version)
  }
}

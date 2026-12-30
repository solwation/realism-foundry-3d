// node ci/release.js [notes file]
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

/** Files a project installs or that shape what it installs. */
const SHIPPED = ['src', 'tools', 'catalog.json', 'examples', 'LICENSE']

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim()
  const tag = git('tag', '-l', 'v*', '--merged', 'HEAD', '--sort=-v:refname').split('\n')[0]
  if (!tag || git('diff', '--name-only', tag, 'HEAD', '--', ...SHIPPED)) {
    const commits = git('log', '--no-merges', '--format=%B%x00', tag ? tag + '..HEAD' : 'HEAD', '--', ...SHIPPED).split('\0').filter(text => text.trim())
    if (process.argv[2]) writeFileSync(process.argv[2], releaseNotes(commits))
    console.log(nextVersion(tag.slice(1), JSON.parse(readFileSync('package.json', 'utf8')).version))
  }
}

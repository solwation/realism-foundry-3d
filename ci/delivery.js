// Run inside the shared Pages lock, with a full checkout of the tested SHA.
import { execFileSync, spawnSync } from 'node:child_process'
import { appendFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const { GITHUB_REF, GITHUB_SHA, GITHUB_REPOSITORY, GITHUB_OUTPUT } = process.env

function ancestor(cwd, from, to) {
  const { status } = spawnSync('git', ['merge-base', '--is-ancestor', from, to], { cwd })
  if (status === 0 || status === 1) return status === 0
  throw new Error(`Could not compare ${from} to ${to}`)
}

function deployments(path, filter) {
  const result = execFileSync('gh', ['api', '--paginate', `repos/${GITHUB_REPOSITORY}/deployments${path}`, '--jq', filter], { encoding: 'utf8' }).trim()
  return result ? result.split('\n') : []
}

function lastSite(query) {
  // The publish job itself can already have a pending deployment. A later
  // "inactive" status also doesn't erase an earlier successful publication.
  const history = query('?environment=github-pages&per_page=100', '.[] | [.id,.sha] | @tsv')
  history.sort((a, b) => parseInt(b, 10) - parseInt(a, 10))
  for (const row of history) {
    if (!/^\d+\t[0-9a-f]{40}$/.test(row)) throw new Error('Invalid Pages deployment')
    const [id, sha] = row.split('\t')
    const states = query(`/${id}/statuses?per_page=100`, '.[].state')
    if (states.includes('success')) return sha
  }
}

export function canDeliver(phase, ref, sha, cwd, query) {
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim()
  if (!['release', 'publish'].includes(phase) || ref !== 'refs/heads/main' ||
      git('rev-parse', 'HEAD') !== sha || !ancestor(cwd, 'HEAD', 'refs/remotes/origin/main')) {
    throw new Error('Expected the tested revision on main')
  }

  // Unlike release notes, this comparison must see tags outside HEAD's history.
  const tag = git('tag', '-l', 'v*', '--sort=-v:refname').split('\n')[0]
  const site = lastSite(query)
  let ready = true
  for (const boundary of [tag && 'refs/tags/' + tag, site].filter(Boolean)) {
    if (ancestor(cwd, boundary, 'HEAD')) continue
    if (!ancestor(cwd, 'HEAD', boundary)) throw new Error(`Tested revision diverged from ${boundary}`)
    // A retried environment job must not record a successful deployment when skipped.
    if (phase === 'publish') throw new Error(`Refusing to roll Pages back behind ${boundary}`)
    console.log(`Skipping ${sha} because ${boundary} is newer`)
    ready = false
  }
  return ready
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const phase = process.argv[2]
  const ready = canDeliver(phase, GITHUB_REF, GITHUB_SHA, process.cwd(), deployments)
  if (phase === 'release') appendFileSync(GITHUB_OUTPUT, `ready=${ready}\n`)
}

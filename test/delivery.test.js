import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { canDeliver } from '../ci/delivery.js'

test('only tested revisions that move release and Pages history forward can publish', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'delivery-'))
  t.after(() => rmSync(cwd, { force: true, recursive: true }))
  const git = (...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.org',
    '-c', 'commit.gpgSign=false', '-c', 'tag.gpgSign=false', ...args], { cwd, encoding: 'utf8' }).trim()
  git('init', '-q', '-b', 'main')
  function commit(title) {
    git('commit', '-q', '--allow-empty', '-m', title)
    return git('rev-parse', 'HEAD')
  }
  const first = commit('Released')
  const tested = commit('Checks started')
  const latest = commit('Pushed while running')
  git('update-ref', 'refs/remotes/origin/main', latest)
  git('checkout', '-q', '--detach', first)
  const side = commit('Different branch')
  git('checkout', '-q', '--detach', tested)

  const main = 'refs/heads/main'
  const check = (phase, query = () => []) => canDeliver(phase, main, tested, cwd, query)
  assert.equal(check('release'), true)
  git('tag', 'v1.0.0', first)
  assert.equal(check('release'), true)
  assert.equal(check('publish'), true)
  assert.throws(() => canDeliver('release', main, latest, cwd), /tested revision/)
  assert.throws(() => canDeliver('release', 'refs/heads/other', tested, cwd), /tested revision/)
  assert.throws(() => canDeliver('release', main, tested, cwd, () => { throw new Error('API down') }), /API down/)
  assert.throws(() => check('release', () => ['bad data']), /Invalid Pages/)

  // A Pages-only change at a later revision still rules out an older retry.
  const site = sha => path => {
    if (path === '?environment=github-pages&per_page=100') {
      return [`1\t${first}`, `2\t${sha}`, `3\t${latest}`, `4\t${tested}`]
    }
    return { 4: ['in_progress'], 3: ['failure'], 2: ['inactive', 'success'], 1: ['success'] }[path.split('/')[1]]
  }
  assert.equal(check('release', site(first)), true)
  assert.equal(check('publish', site(tested)), true)
  assert.equal(check('release', site(latest)), false)
  assert.throws(() => check('publish', site(latest)), /roll Pages back/)
  assert.throws(() => check('release', site(side)), /diverged/)

  // A release may succeed before Pages fails. A retry at that tag is safe.
  git('tag', 'v1.0.1', tested)
  assert.equal(check('release', site(first)), true)
  assert.equal(check('publish', site(first)), true)
  git('tag', 'v1.0.2', latest)
  assert.equal(check('release', site(first)), false)
  assert.throws(() => check('publish', site(first)), /roll Pages back/)
  git('tag', 'v1.0.3', side)
  assert.throws(() => check('release'), /diverged/)
  git('update-ref', 'refs/remotes/origin/main', side)
  assert.throws(() => check('release'), /tested revision/)
})

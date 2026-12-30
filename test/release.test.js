import test from 'node:test'
import assert from 'node:assert/strict'
import { nextVersion, releaseNotes } from '../ci/release.js'

test('a release takes the next patch, or a higher version from package.json', () => {
  assert.equal(nextVersion('0.4.0', '0.4.0'), '0.4.1')
  assert.equal(nextVersion('0.4.9', '0.4.0'), '0.4.10')
  assert.equal(nextVersion('0.4.10', '0.4.9'), '0.4.11')
  assert.equal(nextVersion('0.4.3', '0.5.0'), '0.5.0')
  assert.equal(nextVersion('0.9.3', '1.0.0'), '1.0.0')
  assert.equal(nextVersion('', '0.1.0'), '0.1.0')
})

test('release notes are the commits in their own words, without trailers', () => {
  assert.equal(releaseNotes([
    'Add a spoon (#2)\n\nNew module `spoon`.\n\nMigration: none.\n\nFixes #2\n\nCo-Authored-By: A <a@example.invalid>\nClaude-Session: x\n',
    'Fix the rim (#1)\n'
  ]), '## Add a spoon (#2)\n\nNew module `spoon`.\n\nMigration: none.\n\n## Fix the rim (#1)\n')
})

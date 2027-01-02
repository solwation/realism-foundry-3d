import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import catalog from '../catalog.json' with { type: 'json' }
import { changedLine, nextVersion, releaseNotes } from '../ci/release.js'
import { lastChange, modelVersions } from '../tools/changelog.js'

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

test('a model has the version of the release that last changed one of its files', () => {
  const files = { 'dog.js': 'export function dog() {}', 'cat.js': 'export function cat() {}\nexport function catalogue() {}', 'fur.js': '', 'paint.js': '' }
  const modules = { dog: ['dog.js', 'fur.js'], cat: ['cat.js'], pets: ['dog.js', 'cat.js', 'fur.js'], paint: ['paint.js'] }
  const versions = changes => modelVersions(changes, modules, ['dog', 'cat'], file => files[file])
  const first = ['1.0.0', ['LICENSE', ...Object.keys(files)]]
  const list = versions([first, ['1.1.0', ['cat.js']], ['1.1.1', ['fur.js']], ['1.2.0', ['paint.js']]])
  assert.deepEqual(list, {
    schemaVersion: 1, release: '1.2.0',
    models: { dog: { version: '1.1.1', module: 'dog' }, cat: { version: '1.1.0', module: 'cat' } },
    modules: { dog: '1.1.1', cat: '1.1.0', pets: '1.1.1', paint: '1.2.0' }
  })
  assert.equal(changedLine(list), 'Changed models: none. Other changed modules: paint.')
  assert.equal(changedLine(versions([first, ['1.1.0', ['fur.js']]])), 'Changed models: dog. Other changed modules: pets.')
  assert.equal(changedLine(versions([first, ['1.0.1', []]])), 'No model changed.')
  assert.equal(lastChange([first, ['1.0.1', ['LICENSE']]], ['paint.js', 'LICENSE']), '1.0.1')
  assert.throws(() => modelVersions([first], modules, ['bird'], file => files[file]), /No sync module delivers bird/)
})

test('every model in the catalog gets a version', () => {
  const modules = JSON.parse(execFileSync(process.execPath, ['tools/sync.js', 'modules'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }))
  const changes = [['1.0.0', Object.values(modules).flat()]], kinds = Object.keys(catalog.recipes)
  const { models } = modelVersions(changes, modules, kinds, file => readFileSync(new URL('../src/' + file, import.meta.url), 'utf8'))
  assert.deepEqual(Object.keys(models), kinds)
  for (const kind of kinds) assert.equal(models[kind].version, '1.0.0')
})

test('audio files version the selected voice without being read as source code', () => {
  const modules = { people: ['person.js'], voice: ['voices.js', 'hi.mp3'] }
  const changes = [['1.0.0', ['LICENSE']], ['1.0.1', ['hi.mp3']]]
  const result = modelVersions(changes, modules, ['adult', 'child'], file => {
    assert.ok(file.endsWith('.js'))
    return file === 'person.js' ? 'export function adult() {}\nexport function child() {}' : ''
  })
  assert.deepEqual(result.modules, { people: '1.0.0', voice: '1.0.1' })
})

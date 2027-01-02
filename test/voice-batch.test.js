import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync, execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'

function setup(t) {
  const dir = mkdtempSync(join(tmpdir(), 'speech batch '))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'lines.json')
  function run(rows, name = 'out', source = dir) {
    writeFileSync(file, Buffer.isBuffer(rows) ? rows : JSON.stringify(rows))
    return spawnSync('bash', ['tools/voice.sh', '--batch', file, source, join(dir, name)],
      { encoding: 'utf8', env: { ...process.env, PATH: dir + ':' + process.env.PATH } })
  }
  return { dir, run }
}

const line = { id: 'hello-1', text: 'Hej åäö! $(echo unsafe)' }
const bash = spawnSync('bash', ['--version']).status === 0
test('reject invalid scripts before creating output', { skip: !bash }, t => {
  const { dir, run } = setup(t)
  for (const rows of [[], [line, line], Array(1001).fill(line), Buffer.from([255]),
    Buffer.alloc(1048577), ...[{ id: '../x' }, { id: 'x'.repeat(65) }, { text: ' ' },
      { text: 'a\nb' }, { text: 'x'.repeat(2001) }, { other: true }].map(p => [{ ...line, ...p }])]) {
    const result = run(rows)
    assert.equal(result.status, 1)
    assert.match(result.stderr, /voice batch:/)
    assert.ok(!existsSync(join(dir, 'out')))
  }
})

const audio = bash && ['ffmpeg', 'ffprobe'].every(bin => spawnSync(bin, ['-version']).status === 0)
test('measure encoded WAV and local Piper takes and refuse silent audio or reuse', { skip: !audio }, t => {
  const { dir, run } = setup(t)
  const wav = join(dir, 'hello-1.wav')
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'sine=d=4', wav])
  const result = run([line])
  assert.equal(result.status, 0, result.stderr)
  const path = join(dir, 'out', 'manifest.json')
  const manifest = readFileSync(path, 'utf8')
  const { lines: [take] } = JSON.parse(manifest)
  const data = readFileSync(join(dir, 'out', 'hello-1.mp3'))
  assert.equal(take.bytes, data.length)
  assert.equal(take.sha256, createHash('sha256').update(data).digest('hex'))
  assert.ok(Math.abs(take.lufs + 19) <= 2 && take.dBTP <= -1)
  assert.match(run([line]).stderr, /EEXIST/)
  assert.equal(readFileSync(path, 'utf8'), manifest)
  assert.notEqual(spawnSync('bash', ['tools/voice.sh', wav, join(dir, 'out', take.file)]).status, 0)

  const model = join(dir, 'local.onnx')
  writeFileSync(model, '')
  writeFileSync(model + '.json', '{}')
  writeFileSync(join(dir, 'piper'), `#!/bin/bash
set -eu
cat > "$(dirname "$2")/received"
cp "$(dirname "\$2")/hello-1.wav" "\${!#}"
`, { mode: 0o700 })
  const speech = run([line, { id: 'second', text: line.text }], 'spoken', model)
  assert.equal(speech.status, 0, speech.stderr)
  assert.equal(readFileSync(join(dir, 'received'), 'utf8'), line.text + '\n')
  assert.ok(existsSync(join(dir, 'spoken', 'second.mp3')))

  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'anullsrc', '-t', '4', join(dir, 'silent.wav')])
  assert.match(run([{ ...line, id: 'silent' }], 'bad').stderr, /silent: Check levels/)
  assert.ok(!existsSync(join(dir, 'bad', 'manifest.json')))
})

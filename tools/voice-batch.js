import { execFileSync, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const encoder = fileURLToPath(new URL('./voice.sh', import.meta.url))
const hash = data => createHash('sha256').update(data).digest('hex')

function script(file) {
  if (statSync(file).size > 1024 * 1024) throw Error('Script exceeds 1 MiB')
  const rows = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(readFileSync(file)))
  if (!Array.isArray(rows) || !rows.length || rows.length > 1000)
    throw Error('Expected 1–1000 script entries')
  const ids = new Set()
  for (const [i, row] of rows.entries()) {
    const { id, text } = row ?? {}
    if (typeof id !== 'string' || !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(id) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/.test(id) || ids.has(id))
      throw Error('Invalid or duplicate ID at entry ' + (i + 1))
    ids.add(id)
    if (Object.keys(row).length !== 2 || typeof text !== 'string' || !text.trim() ||
        !text.isWellFormed() || text.length > 2000 || /[\x00-\x1f]/.test(text))
      throw Error('Expected only id and single-line text (1–2000 characters) for ' + id)
  }
  return rows
}

function check(file) {
  const { streams } = JSON.parse(execFileSync('ffprobe', [
    '-v', 'error', '-show_streams', '-of', 'json', file
  ]))
  const stream = streams[0]
  if (streams.length !== 1 || stream.codec_name !== 'mp3' || stream.channels !== 1 ||
      +stream.sample_rate !== 24000 || +stream.bit_rate !== 64000)
    throw Error('Expected mono 24 kHz 64 kb/s MP3')
  // loudnorm reports the decoded input before applying its own correction.
  const log = spawnSync('ffmpeg', ['-nostdin', '-hide_banner', '-nostats', '-i', file,
    '-af', 'loudnorm=print_format=json', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] })
  if (log.error || log.status !== 0) throw log.error ?? Error(log.stderr.toString())
  const report = log.stderr.toString()
  const stats = JSON.parse(report.slice(report.lastIndexOf('{'), report.lastIndexOf('}') + 1))
  const lufs = Number(stats.input_i), dBTP = Number(stats.input_tp)
  if (!(Math.abs(lufs + 19) <= 2 && Number.isFinite(dBTP) && dBTP <= -1))
    throw Error('Check levels (' + stats.input_i + ' LUFS, ' + stats.input_tp + ' dBTP)')
  return { lufs, dBTP }
}

function batch(args) {
  if (args.length !== 3) throw Error('Usage: voice.sh --batch script.json model.onnx|wav-directory new-directory')
  const [file, source, out] = args.map(a => resolve(a))
  const rows = script(file)
  const model = source.endsWith('.onnx') && statSync(source).isFile()
  if (!model && !statSync(source).isDirectory()) throw Error('Expected local ONNX model or WAV directory')
  const recipe = { encoderSha256: hash(readFileSync(encoder)), format: 'MP3 mono 24000 Hz 64000 bps',
    filter: 'highpass=f=82,acompressor=ratio=2,loudnorm=I=-19:TP=-2:LRA=7',
    source: model ? 'piper' : 'wav' }
  if (model) {
    recipe.piper = { noise_scale: 0.49, noise_w: 0.43, length_scale: 0.96, sentence_silence: 0.15 }
    recipe.modelSha256 = hash(readFileSync(source))
    recipe.configSha256 = hash(readFileSync(source + '.json'))
  }
  mkdirSync(out, { mode: 0o700 })
  const lines = []
  for (const { id, text } of rows) {
    try {
      const input = model ? source : join(source, id + '.wav')
      const file = id + '.mp3'
      const output = join(out, file)
      if (!statSync(input).isFile()) throw Error('Expected regular input file')
      const inputSha256 = hash(model ? text : readFileSync(input))
      execFileSync('bash', [encoder, input, output], { input: model ? text + '\n' : '' })
      const levels = check(output)
      const data = readFileSync(output)
      lines.push({ id, file, inputSha256, sha256: hash(data), bytes: data.length, ...levels })
    } catch (error) {
      throw Error(id + ': ' + error.message)
    }
  }
  writeFileSync(join(out, 'manifest.json'), JSON.stringify({ recipe, lines }, null, 2) + '\n', { flag: 'wx' })
}

try {
  batch(process.argv.slice(2))
} catch (error) {
  console.error('voice batch: ' + error.message)
  process.exitCode = 1
}

import { t, decimal, phrases } from './words.js'
import { effects } from './effects.js'
import { voices } from '../src/voices.js'
import { voiceRecipe, voiceSettings, voiceRoom } from '../src/voice-shape.js'
import { createVoicePlayer } from '../src/voice-player.js'
import { waveFile, saveAudioFile } from './audio-file.js'

const labels = () => ({
  pitch: t('Pitch (semitones)'), size: t('Speaker size'), pace: t('Pace'),
  warmth: t('Warmth'), strength: t('Strength'), room: t('Room')
})
const describe = voice => phrases.has(voice.description) ? t(voice.description) : voice.description
const lower = text => text.toLocaleLowerCase('sv-SE')
const source = take => './src/' + take.file + '?v=' + take.sha256.slice(0, 12)
const gain = .38

function playerFor(context) {
  const output = context.createGain()
  output.gain.value = gain
  output.connect(context.destination)
  return createVoicePlayer(context, { limit: 1, output })
}

// Prepare the dry turn once at the export rate. Then render the same room and bus as playback.
async function render(take, settings, signal) {
  const rate = 24000
  const decoder = createVoicePlayer(new OfflineAudioContext(1, 1, rate))
  const dry = await decoder.prepare(source(take), settings, signal)
  const tail = voiceRoom(rate, settings.room)?.sides[0].length ?? 0
  const context = new OfflineAudioContext(tail ? 2 : 1, dry.length + tail, rate)
  const player = playerFor(context)
  try {
    const turn = player.play(dry, { room: settings.room })
    if (turn.state !== 'playing') throw turn.error
    const buffer = await context.startRendering()
    signal.throwIfAborted()
    return waveFile(buffer)
  } finally { player.close() }
}

export function sounds($, mount) {
  const speaker = $('speaker'), line = $('line'), search = $('voice-search'), status = $('voice-status')
  const play = $('voice-play'), wave = $('voice-wave'), fields = $('voice-fields')
  const life = new AbortController()
  const listen = (element, type, fn) => element.addEventListener(type, fn, { signal: life.signal })
  let context, player, action, frame, mouth, voice, take, settings
  let effectMode = false, playing
  const panel = effects($, listen, stop)
  function mode(enabled) {
    stop()
    effectMode = enabled
    $('stage').classList.toggle('effects', enabled)
    $('effect-preview').hidden = $('effect-options').hidden = !enabled
    $('show-effects').ariaPressed = String(enabled)
    $('show-voices').ariaPressed = String(!enabled)
    search.hidden = enabled
    if (enabled) {
      $('voice-choices').hidden = $('voice-options').hidden = true
      play.disabled = $('sound-actions').hidden = false
      panel.reset()
    } else {
      panel.close()
      choose()
    }
  }
  listen($('show-effects'), 'click', () => { if (!effectMode) mode(true) })
  listen($('show-voices'), 'click', () => { if (effectMode) mode(false) })
  listen($('effect-reset'), 'click', () => { $('effect-seed').value = 1; panel.reset() })
  function stop() {
    if (action) mouth?.(0)
    action?.abort()
    action = null
    playing?.stop()
    playing = null
    player?.stop()
    cancelAnimationFrame(frame)
    status.textContent = ''
    play.textContent = t('Play')
    wave.disabled = false
  }
  function begin() {
    stop()
    action = new AbortController()
    play.textContent = t('Stop')
    return action.signal
  }
  function fail(signal) {
    if (signal.aborted) return
    stop()
    status.textContent = t('Could not play or save the recording. Try again.')
  }
  listen(play, 'click', async () => {
    if (action) return stop()
    const signal = begin()
    try {
      context ??= new AudioContext()
      await context.resume()
      if (signal.aborted) return
      if (effectMode) {
        const rendered = await panel.ready()
        if (signal.aborted) return
        if (!rendered) return fail(signal)
        playing = context.createBufferSource()
        playing.buffer = rendered.buffer
        const volume = context.createGain()
        volume.gain.value = gain
        playing.connect(volume).connect(context.destination)
        playing.onended = () => {
          volume.disconnect()
          if (!signal.aborted) { playing = null; stop() }
        }
        playing.start()
        return
      }
      player ??= playerFor(context)
      const turn = player.play(source(take), { ...settings, signal })
      function animate() {
        if (turn.state === 'playing') mouth(turn.speech())
        frame = requestAnimationFrame(animate)
      }
      animate()
      const result = await turn.ended
      if (signal.aborted) return
      if (result !== 'ended') return fail(signal)
      cancelAnimationFrame(frame)
      mouth(0)
      action = null
      play.textContent = t('Play')
    } catch { fail(signal) }
  })
  listen(wave, 'click', async () => {
    const signal = begin()
    wave.disabled = true
    status.textContent = t('Preparing WAV…')
    try {
      if (effectMode) {
        const rendered = await panel.ready()
        if (signal.aborted) return
        if (!rendered) return fail(signal)
        saveAudioFile(waveFile(rendered.buffer), panel.recipe().kind + '.wav')
        return stop()
      }
      const file = await render(take, { ...settings }, signal)
      if (signal.aborted) return
      saveAudioFile(file, take.file.replace(/\.mp3$/, '.wav'))
      stop()
    } catch { fail(signal) }
  })
  listen($('voice-json'), 'click', () => {
    if (effectMode) {
      const recipe = panel.recipe()
      return saveAudioFile(new Blob([JSON.stringify(recipe, null, 2) + '\n'], { type: 'application/json' }), recipe.kind + '.json')
    }
    const recipe = { speaker: voice.id, language: voice.language, module: voice.module, take, recording: voice.recipe,
      licence: voice.licence, settings, gain }
    saveAudioFile(new Blob([JSON.stringify(recipe, null, 2) + '\n'], { type: 'application/json' }), take.file.replace(/\.mp3$/, '.json'))
  })

  const names = labels()
  function reset() {
    stop()
    settings = voiceRecipe(voice.settings)
    fields.replaceChildren()
    for (const [key, { min, max }] of Object.entries(voiceSettings)) {
      const label = document.createElement('label'), slider = document.createElement('input'), box = document.createElement('input')
      label.textContent = names[key]
      label.htmlFor = 'voice-' + key
      slider.id = label.htmlFor
      slider.type = 'range'
      box.type = 'number'
      box.setAttribute('aria-label', names[key])
      for (const field of [slider, box]) {
        Object.assign(field, { min, max, step: key === 'pitch' ? .1 : .01, value: settings[key] })
        field.oninput = () => {
          stop()
          if (!field.validity.valid || field.value === '') return
          settings[key] = field.valueAsNumber
          const other = field === box ? slider : box
          other.value = field.value
        }
        field.onchange = () => { field.value = settings[key] }
      }
      fields.append(label, slider, box)
    }
  }
  function choose() {
    stop()
    const query = lower(search.value.trim())
    const matches = voice => lower([voice.id, describe(voice), voice.description].join(' ')).includes(query)
      ? voice.takes : voice.takes.filter(take => lower(take.text).includes(query))
    const found = voices.filter(v => matches(v).length)
    const previous = speaker.value
    speaker.replaceChildren(...found.map(v => new Option(v.id + ' · ' + describe(v), v.id)))
    if (found.some(v => v.id === previous)) speaker.value = previous
    const selected = found.find(v => v.id === speaker.value)
    play.disabled = $('sound-actions').hidden = $('voice-choices').hidden = $('voice-options').hidden = !selected
    if (!selected) {
      status.textContent = t('No voice or line found.')
      return
    }
    const changed = selected !== voice
    if (changed) {
      voice = selected
      mouth = mount(voice)
      reset()
    }
    const lines = matches(voice), last = line.value
    line.replaceChildren(...lines.map(take => new Option(take.text, take.id)))
    if (lines.some(take => take.id === last)) line.value = last
    selectLine()
  }
  function selectLine() {
    stop()
    take = voice.takes.find(take => take.id === line.value)
    $('take-info').textContent = [voice.recipe.source, voice.licence, decimal(Math.ceil(take.bytes / 100) / 10) + ' kB'].join(' · ')
  }
  listen(search, 'input', choose)
  listen(speaker, 'change', choose)
  listen(line, 'change', selectLine)
  listen($('voice-reset'), 'click', reset)
  listen(document, 'visibilitychange', () => { if (document.hidden) stop() })
  listen(window, 'pagehide', stop)
  listen($('stage').querySelector('canvas'), 'webglcontextlost', stop)
  search.value = ''
  mode(false)
  return () => {
    stop()
    panel.close()
    $('effect-preview').hidden = true
    $('stage').classList.remove('effects')
    life.abort()
    fields.replaceChildren()
    player?.close()
    context?.close()
  }
}

import { calls, doorShut, shorts as moments, stepSurfaces } from './short-sounds.js'
import { chunk, cyclic, each, Filter, glug, lerp, puff, ring, room, sawWave, seeded, smooth, soften, squareWave, TAU } from './sound-parts.js'
import { brittle, homely, paperMoves } from './home-sounds.js'
import { alarm, bangs, engine, fire, fireworkStages, machineLoop, machines } from './machine-sounds.js'
import { drain, never } from './steps.js'
import { billiardContacts, humLoop, magazineMoves, sabreHum, toys } from './toy-sounds.js'
import { runningWater, waterFlows, waterLoop, waters } from './water-sounds.js'

// Synthesised sounds from settings and a seed. The same settings and seed always give the same samples. The host decides
// where a sound comes from, when it is heard and how loud. Nothing here needs Web Audio, a network or a recording.

export { doorShut, seeded }
const shorts = { ...moments, ...toys, ...waters, ...homely, ...bangs }
/** Samples per second of sounds close by, and of a room or weather, which hold nothing higher. */
const near = 24000, far = 12000

// One phrase at a time. Season, perches, distance and how many birds may call belong to the host.
const birdVoices = {
  // Centre frequency, Q, level and waveform.
  blackbird: [2200, .8, .2, 'sine'], greatTit: [3500, 1.2, .2, 'sine'],
  chaffinch: [4200, 1, .2, 'triangle'], robin: [5000, 1.5, .2, 'sine'],
  'gull-call': [1600, 1.3, .3, 'gull'], 'gull-laugh': [1600, 1.3, .3, 'gull'], 'gull-alarm': [1500, 1.3, .4, 'gull'],
  jackdaw: [2200, 1.3, .32, 'jackdaw'], crow: [1480, 1.2, .32, 'crow'], magpie: [2950, 1.8, .35, 'square']
}

function birdPhrase(call, random) {
  const notes = [], range = (a, b) => a + random() * (b - a)
  const count = (min, choices) => min + Math.floor(random() * choices)
  let seconds = 0
  function note(duration, from, to, gain, gap) {
    notes.push({ start: seconds + .02, duration, from, to, gain })
    seconds += duration + gap
  }
  if (call === 'robin') {
    // Keep Lunden's four draws per note so each seed still fits its original slot.
    const register = random(), length = count(6, 4)
    const highStart = register < .15 ? length : Math.floor(register * (length - 3))
    const highEnd = highStart + (register < .45 ? 2 : 3)
    let f = 3800 + register * 900
    for (let i = 0; i < length; i++) {
      const high = i >= highStart && i < highEnd
      if (i === highStart) f = 7300 + register * 900
      if (i === highEnd) f = 2400 + register * 700
      const to = high ? range(5900, 8300) : range(2650, 4800)
      note(range(.06, .14), f, to, range(.74, 1.34), range(.03, .09))
      f = to
    }
  } else if (call === 'blackbird') {
    let f = range(1500, 2300)
    const ornament = seeded(Math.floor(f * 10000))
    for (let n = count(3, 3); n > 0; n--) {
      const to = Math.min(3000, Math.max(1300, f * range(.8, 1.3)))
      // Preserve the host's four draws and total slot, including its breath.
      const duration = range(.25, .65), gain = range(.75, 1), gap = range(.08, .25)
      const pieces = duration < .32 ? 1 : duration > .51 ? 3 : 2
      const end = seconds + duration + gap
      for (let left = pieces; left; left--) {
        const rest = left === 1 ? gap * .65 : .01 + .046 * ornament()
        const slot = (end - seconds) / left * (left === 1 ? 1 : .68 + .46 * ornament())
        const target = left === 1 ? to : 1550 + 1360 * ornament()
        note(slot - rest, f, target, gain * (.72 + .25 * ornament()), rest)
        f = target
      }
    }
    if (random() < .5) {
      // A soft, hurried twitter fits the last 320 ms.
      const end = seconds + .32
      for (let n = count(3, 3); n > 0; n--) {
        const slot = (end - seconds) / n * (n === 1 ? 1 : range(.74, 1.18))
        const high = range(4100, 4900), low = range(3000, 3750)
        const duration = slot * range(.54, .88)
        note(duration, n % 2 ? high : low, n % 2 ? low : high, range(.34, .6), slot - duration)
      }
    }
  } else if (call === 'greatTit') {
    const hi = range(4070, 4590), lo = hi * range(.78, .85)
    for (let n = count(3, 3); n > 0; n--) {
      // Keep the 480 ms pair, giving the leading whistle more of the breath.
      const lead = range(.13, .155), reply = range(.08, .1)
      note(lead, hi, hi * range(.982, 1.01), range(.84, .96), .21 - lead)
      note(reply, lo, lo * range(.975, 1.01), range(.86, 1), .27 - reply)
    }
  } else if (call === 'chaffinch') {
    // Fit a shortened, accelerating run before the flourish. Keep the
    // original reservation for this seed, including the final accent.
    const high = range(4100, 4650), span = count(9, 5) * .06
    const length = Math.round(span / .091)
    for (let i = 0; i < length; i++) {
      const u = i / length, next = (i + 1) / length
      const slot = span * next * (1.22 - .22 * next) - seconds
      const f = high * (1 - .2 * u) * range(.97, 1.03)
      const duration = slot * range(.59, .77)
      note(duration, f, f * range(.72, .87), range(.69, .93), slot - duration)
    }
    // A rising whistle, a quick turn down and a separate final accent.
    const top = range(4420, 5270)
    note(.09, range(2250, 2750), top, .97, .024)
    note(.047, top, range(2450, 3050), .87, .014)
    note(.085, range(3820, 4370), range(3940, 4710), .94, 0)
  } else if (call === 'gull-alarm' || call === 'gull-laugh') {
    // Rephrase the flock without changing the host's reservation for this seed.
    const alarm = call === 'gull-alarm'
    const register = alarm ? 1 : range(.95, 1.05)
    const span = alarm ? count(6, 4) * .27 : count(5, 3) * .2
    const n = Math.round(span / (alarm ? .49 : .32)), step = span / n
    for (let i = 0; i < n; i++) {
      const dt = i === n - 1 ? span - seconds : step * range(.88, 1.12)
      const length = dt * (alarm ? range(.57, .71) : range(.64, .79))
      const high = register * (alarm ? range(1270, 1440) : range(1300, 1420) * (1 - .021 * i))
      note(length, high, high * (alarm ? range(.68, .81) : range(.83, .92)), range(.83, 1), dt - length)
    }
  } else if (call === 'gull-call') {
    const span = .14 + range(.45, .65)
    const length = span * .61
    note(length, range(1240, 1440), range(855, 995), 1, span - length)
  } else if (call === 'jackdaw') {
    for (let n = count(1, 3), f = range(2080, 2500); n > 0; n--) {
      note(range(.07, .11), f, f * range(.66, .8), range(.8, 1), range(.12, .3))
    }
  } else if (call === 'crow') {
    for (let n = count(2, 2), f = range(480, 600); n > 0; n--) {
      note(range(.25, .4), f, f * range(.75, .9), range(.8, 1), range(.2, .4))
    }
  } else {
    const length = count(5, 4), centre = range(2700, 3100)
    for (let i = 0; i < length; i++) {
      const f = centre * range(.94, 1.08)
      note(range(.052, .068), f, f * range(.8, .96), range(.6, .9), 0)
      // Let the chatter bunch and spread inside the original phrase slot.
      seconds = (i + 1) * .095 + (i + 1 < length ? range(-.011, .011) : 0)
    }
  }
  return { notes, seconds: seconds + .07 }
}

function* bird({ call }, random, rate, spent) {
  const { notes, seconds } = birdPhrase(call, random)
  const samples = new Float32Array(Math.round(seconds * rate))
  const [hz, q, level, wave] = birdVoices[call]
  for (const { start, duration, from, to, gain } of notes) {
    const offset = Math.round(start * rate), attack = Math.min(.012, duration * .3)
    const filter = new Filter(rate, 'bandpass', hz, q)
    const corvid = call === 'magpie' || call === 'crow' || call === 'jackdaw'
    const harmonics = Math.floor(rate / (2 * Math.max(from, to) * (corvid ? 1.12 : 1)))
    const gull = wave === 'gull', alarm = call === 'gull-alarm', laugh = call === 'gull-laugh'
    const ceiling = alarm ? .26 : .195
    const turnAt = alarm ? .22 + .245 * random() : .24
    const fall = alarm ? .23 : laugh ? .69 : .48
    const shake = corvid ? 32 + 28 * random() : gull ? 62 + 35 * random() : 0
    const bend = call === 'blackbird' ? (random() - .5) * 840 : 0
    let phase = 0, rasp = 0
    yield* each(Math.round(duration * rate), i => {
      const t = i / rate
      let envelope = t < attack ? t / attack : (duration - t) / (duration - attack)
      let x = Math.sin(phase)
      if (wave === 'square') x = squareWave(phase, harmonics)
      if (wave === 'triangle') x = 8 / Math.PI ** 2 * (x - (harmonics >= 3 ? Math.sin(3 * phase) / 9 : 0))
      let pitch = lerp(from, to, t / duration)
      if (call === 'greatTit') {
        const u = t / duration, arch = Math.sin(Math.PI * u)
        const lead = duration > .12
        pitch *= 1 + (lead ? -.045 : .039) * arch + .01 * Math.sin(TAU * 3 * u)
        pitch *= 1 - (lead ? .11 + (.94 - gain) : .06) * (1 - smooth(u / .22))
        x += .14 * Math.sin(2 * phase)
        envelope = .78 * smooth(u / .14) * smooth((1 - u) / .45)
      } else if (call === 'chaffinch') {
        const u = t / duration
        pitch += (from > to ? 435 : -325) * Math.sin(TAU * u) + 145 * Math.sin(2 * TAU * u)
        envelope = .78 * smooth(u / .14) * smooth((1 - u) / .6)
      } else if (call === 'blackbird') {
        const u = t / duration, arch = Math.sin(Math.PI * u)
        pitch += bend * arch + 65 * Math.sin(4 * Math.PI * u) * arch
        envelope = Math.min(1, t / attack) * Math.min(1, (1 - u) * 2.4)
        x = .94 * x + .13 * Math.sin(2 * phase)
      } else if (gull) {
        const u = t / duration, air = 2 * random() - 1
        const flutter = Math.sin(TAU * shake * t)
        const rise = smooth(u / (laugh ? .1 : .21))
        const turn = smooth((u - turnAt) / fall)
        pitch = lerp(from * lerp(laugh ? .94 : .8, 1, rise), to, turn)
        pitch *= 1 + .023 * flutter + .064 * air
        // The alarm breaks into a rough tail. The laughing run
        // carries a stronger second harmonic right from the start.
        const split = alarm ? smooth((u - .27) / .32) : 0
        const upper = Math.sin(2 * phase), rough = Math.sin(1.5 * phase)
        x = (.64 - .19 * split) * x + (laugh ? .87 : .52) * upper + .25 * Math.sin(3 * phase)
        x += (.12 + .28 * split) * rough + (.22 + .26 * split) * air
        const release = smooth((1 - u) / (laugh ? .26 : .4))
        envelope = smooth(u / .14) * release * (.89 + .11 * flutter)
        envelope *= alarm ? .80 : laugh ? .475 : .92
      } else if (corvid) {
        const flutter = Math.sin(TAU * shake * t)
        const air = 2 * random() - 1
        const u = t / duration
        if (wave === 'crow') {
          // A voiced caw swells and frays as it falls. Correlated noise
          // makes neighbouring cycles uneven without another random stream.
          rasp += .12 * (air - rasp)
          pitch *= .89 + .17 * Math.sin(Math.PI * u) + .002 * (shake - 45) + .8 * rasp + .024 * flutter
          x = .18 * x + .24 * Math.sin(2 * phase) + .3 * Math.sin(3 * phase)
          x += .16 * Math.sin(4 * phase) + (.45 + .24 * u) * air
          envelope = .92 * smooth(u / (.05 + .002 * shake)) * smooth((1 - u) / (.14 + .006 * shake)) * (.89 + .11 * flutter)
        } else if (wave === 'jackdaw') {
          // The jackdaw's noisy onset gives way to a short arched vowel.
          pitch *= .93 + .0045 * shake * Math.sin(Math.PI * u) + .245 * air
          x = .36 * x + .22 * Math.sin(.5 * phase) + .22 * Math.sin(2 * phase) + (.34 + .45 * (1 - u)) * air
          envelope = .92 * smooth(u / .09) * smooth((1 - u) / .64)
        } else {
          pitch *= 1 + .05 * flutter
          x = .77 * x + .64 * air
        }
      }
      const value = filter.step(x) * envelope * gain * level * .8
      samples[offset + i] = gull && !laugh ? ceiling * Math.tanh(value / ceiling) : value
      phase += TAU * pitch / rate
    }, spent)
  }
  return { channels: [samples] }
}

// The open-air presets are snapshots of the listener's surroundings. Position and indoor damping stay in the host.
const rainBands = {
  roof: [450, .9, 3], metal: [3300, 6, 2], leaves: [4800, .7, 1.3], water: [1800, .5, 1.1]
}

function* outdoors(samples, rate, random, spent, rain, wind, setting) {
  // Render the 7 kHz rain filters at twice the delivery rate, then remove the top octave before decimation.
  const hz = rate * 2, n = samples.length * 2, warm = 4800
  const [centre, q, weight] = rainBands[setting] ?? [0, 1, 0]
  const band = weight && new Filter(hz, 'bandpass', centre, q)
  const high = new Filter(hz, 'highpass', 400, 10 ** .05)
  const base = new Filter(hz, 'lowpass', setting === 'grass' ? 4500 : 7000, 10 ** .05)
  // Keep grass softer than paving after the high end of both is removed.
  const rainGain = rain * .07 * (setting === 'grass' ? .86 : 1)
  const rainLow = new Filter(hz, 'lowpass', 6500, 10 ** .05)
  const body = new Filter(hz), branches = new Filter(hz)
  const leafy = setting === 'leaves', bare = setting === 'branches'
  const phase = random() * TAU
  let gain, rustle
  // Eighth-order Butterworth. Run the end of the same noise through every filter before writing the first sample.
  const low = Array.from({ length: 4 }, (_, i) => new Filter(hz, 'lowpass', 5100, .5 / Math.cos((2 * i + 1) * Math.PI / 16)))
  const tail = Float32Array.from({ length: 2 * warm }, () => random() * 2 - 1)
  yield* each(n + warm, i => {
    const j = (i + n - warm) % n, k = 2 * (j - n + warm)
    const wet = k < 0 ? random() * 2 - 1 : tail[k]
    const air = k < 0 ? random() * 2 - 1 : tail[k + 1]
    let x = 0
    if (rain) {
      const hiss = base.step(high.step(wet))
      x = rainGain * rainLow.step(band ? .55 * hiss + weight * band.step(wet) : hiss)
    }
    if (wind) {
      if (j % 48 === 0) {
        // Whole cycles across the loop, close to the original 0.07 and 0.19 Hz.
        const t = TAU * j / n
        const gust = .6 * (.4 + .6 * wind) * Math.sin(2 * t + phase) * Math.sin(4 * t + 1.3)
        const s = Math.min(1, wind * (1 + .6 * gust))
        gain = (.02 + .2 * s ** 1.3) * smooth(s / .05)
        body.set('lowpass', 180 + 920 * s, 10 ** ((.7 + 6.3 * smooth((s - .45) / .35)) / 20))
        if (leafy) {
          rustle = .05 * smooth((s - .05) / .35) * (.5 + s)
          branches.set('bandpass', 3200 + 800 * s, .8)
        } else if (bare) {
          rustle = .06 * smooth((s - .2) / .5) * (.5 + s)
          branches.set('bandpass', 1000 + 1400 * s, 2 + 6 * s)
        }
      }
      x += gain * body.step(air)
      if (leafy || bare) x += rustle * branches.step(air)
    }
    for (const filter of low) x = filter.step(x)
    if (i >= warm && j % 2 === 0) samples[j / 2] = .8 * x
  }, spent)
  return { channels: [samples] }
}

// Twenty seconds hold seven turns of the spray arm and whole cycles of the motors.
// Hosts can start and stop a steady loop independently of a catch, pop or alert.
function* kitchen({ appliance }, random, rate, spent) {
  const n = rate * sounds.kitchen.length, samples = new Float32Array(n)
  const dishwasher = appliance === 'dishwasher', microwave = appliance === 'microwave'
  const hob = appliance === 'hob', toaster = appliance === 'toaster'
  const hood = appliance === 'hood'
  const motor = dishwasher || microwave
  const filter = dishwasher ? new Filter(rate, 'lowpass', 395, .9) : hob ? new Filter(rate, 'bandpass', 1650, .85)
    : toaster ? new Filter(rate, 'bandpass', 180, 3) : new Filter(rate, 'lowpass', hood ? 510 : 700, hood ? .85 : 10 ** .05)
  const period = hood ? rate : rate / (dishwasher ? 96 : 100)
  const phase = random() * TAU
  let cycle
  if (motor) {
    cycle = Float32Array.from({ length: period }, (_, i) => {
      const angle = phase + TAU * i / period
      return sawWave(angle, period / 2 - 1) - (microwave ? .25 * Math.sin(2 * angle) : 0)
    })
    const low = new Filter(rate, 'lowpass', dishwasher ? 260 : 420, 10 ** .05)
    yield* cyclic(cycle, rate, v => low.step(v), .01, spent)
  } else if (hood) {
    // One second contains whole cycles of the mains hum and blade tone.
    cycle = new Float32Array(period)
    yield* each(period, i => {
      const t = i / rate
      cycle[i] = .01 * Math.sin(TAU * 100 * t + phase) + .006 * Math.sin(TAU * 143 * t)
    }, spent)
  }
  yield* each(n, i => { samples[i] = random() * 2 - 1 }, spent)
  yield* cyclic(samples, rate, x => filter.step(x), .2, spent)
  yield* each(n, i => {
    const t = i / rate, x = samples[i]
    if (dishwasher) samples[i] = .48 * (.048 * cycle[i % period] + x * (.146 + .08 * Math.sin(TAU * .35 * t)))
    else if (microwave) {
      // The transformer stays locked to mains frequency. The fan and turntable drift against it.
      const hum = .014 * cycle[i % period]
      const fan = .023 * x + .0045 * Math.sin(TAU * 149.7 * t + phase)
      samples[i] = hum + fan * (1 + .21 * Math.sin(TAU * .2 * t))
    } else if (hob) {
      // A faint cookware whistle rides above the buzz and the intermittent high frequencies.
      const buzz = Math.sin(TAU * 100 * t + phase)
      const whine = Math.sin(TAU * 1180 * t + phase)
      samples[i] = .005 * buzz + .003 * whine + .0135 * x * (1 + .68 * buzz + .25 * Math.sin(TAU * .65 * t))
    } else if (hood) samples[i] = .073 * x + cycle[i % period]
    else samples[i] = .02 * x
  }, spent)
  if (dishwasher) {
    // Water strikes the load in short clusters behind the insulated door.
    for (let t = .03; t < sounds.kitchen.length - .3; t += .06 + .29 * random()) {
      const level = .022 + .027 * random()
      for (let j = 0; j < 2; j++) {
        glug(samples, rate, t + .1 * random(), 165 + 490 * random(), level * random(), .006 + .007 * random())
      }
      if (spent()) yield
    }
  }
  if (toaster) {
    const { noise } = calls(samples, rate, random, 0, .4)
    for (let t = 0; t < sounds.kitchen.length; t += .5) {
      // The escapement catches on alternate sides, then the case rings briefly.
      noise(t, .012, 4000, 1, .041, .001, 'highpass')
      noise(t + .006, .012, 3600, 1, .052, .001)
      ring(samples, rate, t, Number.isInteger(t) ? 3140 : 2810, .011, .009)
      ring(samples, rate, t + .003, 1500, .008, .005)
    }
  }
  return { channels: [samples] }
}

function* brew({ seconds }, random, rate, spent) {
  const samples = new Float32Array(Math.round(seconds * rate))
  const heater = new Filter(rate, 'lowpass', 820, .9), spray = new Filter(rate, 'bandpass', 4300, 1.2)
  const hum = 347 + 10 * random(), { noise } = calls(samples, rate, random, 0)
  // Coffee reaches the jug after the filter fills. A thin stream breaks into drops.
  for (let t = 2.5; t < seconds - .5; t += .018 + random() * .085) {
    const hz = 810 + 1650 * random()
    noise(t, .027, hz, 3, .04 + .14 * random(), .001)
    glug(samples, rate, t, hz, .025 * random(), .003)
    if (spent()) yield
  }
  // Each charge of water rises through the tube in a short burst.
  let phase = 0, speed = 0, strength = 0
  yield* each(samples.length, i => {
    const t = i / rate
    if (phase <= 0) {
      phase += 1
      speed = (.9 + random() * 1.5) / rate
      strength = .28 + .58 * random()
      if (t > .5 && t < seconds - .5) {
        for (let j = 0; j < 4; j++) glug(samples, rate, t + .032 * j, 125 + 155 * random(), .035, .012)
      }
    }
    phase -= speed
    const surge = 1 - 4 * phase * (1 - phase)
    const x = random() * 2 - 1
    const rumble = .05 * heater.step(x) + .008 * Math.sin(TAU * hum * t)
    const flow = smooth((t - 2.5) / .45) * .011 * spray.step(x)
    const envelope = smooth(t / 1.5) * smooth((seconds - t) / .9)
    samples[i] = envelope * (samples[i] + (.64 + strength * surge) * (rumble + flow))
  }, spent)
  return { channels: [samples] }
}

const between = (min, max, usual, unit) => ({ min, max, default: usual, unit })
const short = (length, settings = {}) => ({ length, rate: near, settings })
/** What breaks, hisses or crackles keeps its highs in a sheet. */
const crisp = (length, settings) => ({ ...short(length, settings), crisp: true })
const pitched = length => short(length, { pitch: between(.7, 1.4, 1, 'ratio') })
const catVoice = { pitch: between(.7, 1.4, 1, 'ratio'), voice: { choices: ['ordinary', 'kitten', 'rasp', 'trill'], default: 'ordinary' } }
const running = (usual, max) => ({ length: null, rate: near, settings: { seconds: between(.5, max, usual, 's') } })

/** Every sound, with its settings. `length` is in seconds, and `null` where settings or the seed decide it. `loops` may go round for ever. */
export const sounds = {
  /** A drink poured: the stream, its glugs and the glass that fills. */
  pour: {
    length: null, rate: near, loops: true,
    settings: {
      /** A tap streams, a can or a bottle glugs, and a measure of spirit is a thin stream. */
      vessel: { choices: ['tap', 'can', 'bottle', 'measure'], default: 'tap' },
      /** Until the glass is full. A full glass follows, to loop if the stream goes on. */
      seconds: between(.3, 60, 3, 's'),
      /** Whether the drink is carbonated. */
      fizz: { choices: [false, true], default: true }
    }
  },
  /** The head of a beer as it settles. */
  fizz: { length: 3.6, rate: near, settings: { amount: between(.2, 2, 1, 'ratio') } },
  /** Fine spray inside an upturned glass. */
  rinse: { length: null, rate: near, settings: { seconds: between(.2, 5, .6, 's') } },
  /** A room full of people too far off to be understood. In stereo. */
  murmur: {
    length: null, rate: far, loops: true,
    settings: {
      people: { ...between(1, 12, 8, 'people'), step: 1 },
      /** Under some 20 seconds one hears that it comes back. */
      seconds: between(5, 60, 26, 's'),
      /** Somebody laughs now and then. */
      laughter: { choices: [false, true], default: true }
    }
  },
  /** Glasses that touch now and then, far off in a room. In stereo. */
  glasses: { length: 37.3, rate: far, loops: true, settings: {} },
  /** Rain and wind at a window or in the open. */
  weather: {
    length: 23, rate: far, loops: true,
    settings: {
      /** From none, by drizzle at .25, to a downpour. */
      rain: between(0, 1, .6, 'ratio'),
      wind: between(0, 1, .3, 'ratio'),
      setting: { choices: ['window', 'pavement', 'grass', ...Object.keys(rainBands), 'branches'], default: 'window' }
    }
  },
  step: short(.24, { surface: { choices: stepSurfaces, default: 'boards' } }),
  glass: short(.2), vessel: short(.22), 'lever-open': short(.3), 'lever-close': short(.34),
  'cap-pop': short(.24), 'tab-hiss': short(.32), creak: short(.34), door: short(1.1, {
    cue: { choices: ['street', 'swing-open', 'swing-shut', 'slide', 'wardrobe', 'cupboard-open', 'cupboard-shut'], default: 'street' },
    travelSeconds: between(.2, 2, .5, 's')
  }),
  'fridge-open': short(.6), 'fridge-shut': short(.5), 'lift-bottle': short(.3), 'lift-can': short(.2),
  clink: crisp(.34), stopper: short(.2), ice: crisp(.24), cork: short(.3), sigh: short(.7), shake: crisp(.16), spoon: short(.14),
  bell: short(1.6, { note: between(1000, 3000, 2090, 'Hz') }),
  woof: pitched(.3),
  kitchen: {
    length: 20, rate: near, loops: true,
    settings: { appliance: { choices: ['dishwasher', 'hob', 'hood', 'microwave', 'toaster'], default: 'dishwasher' } }
  },
  brew: { length: null, rate: near, settings: { seconds: between(4, 60, 18, 's') } },
  'kitchen-cue': short(.9, { cue: {
    choices: ['toaster-pop', 'toaster-down', 'microwave-ding', 'microwave-open', 'microwave-shut',
      'oven-open', 'oven-shut', 'fridge-beep', 'fryer-beep'], default: 'toaster-pop'
  } }),
  bird: { length: null, rate: near, settings: { call: { choices: Object.keys(birdVoices), default: 'blackbird' } } },
  'duck-call': short(.96, { pitch: between(.7, 1.4, 1, 'ratio'), voice: { choices: ['female', 'male'], default: 'female' } }),
  'duck-wings': short(.63, { water: { choices: [false, true], default: false } }),
  'cat-meow': short(1.32, catVoice), 'cat-purr': short(null, { ...catVoice, seconds: between(.5, 15, 4, 's') }),
  'cat-chatter': pitched(.74), 'cat-hiss': pitched(1),
  'pony-snort': pitched(.55), 'pony-nicker': pitched(.85), 'pony-whinny': pitched(1.1),
  'pony-step': pitched(.18), 'pony-shuffle': short(.5), 'pony-tear': short(.16),
  'sabre-on': crisp(.42), 'sabre-off': short(.36), 'sabre-swing': short(.34, { speed: between(0, 1, .5, 'ratio') }), 'sabre-sizzle': crisp(.5),
  /** A lit blade at one speed. Fade between two, or change the rate of playback, as it moves. */
  'sabre-hum': { length: humLoop, rate: far, loops: true, settings: { speed: between(0, 1, 0, 'ratio') } },
  'blaster-shot': short(.28), 'blaster-magazine': short(.24, { move: { choices: magazineMoves, default: 'in' } }),
  'ball-bounce': short(.2, { force: between(.05, 1, 1, 'ratio') }), 'net-swish': crisp(.4),
  billiard: short(.18, { contact: { choices: billiardContacts, default: 'ball' }, force: between(.25, 1, 1, 'ratio') }),
  'toy-squeak': pitched(.48), 'toy-plush': short(.22),
  'water-run': { length: waterLoop, rate: near, loops: true, settings: { flow: { choices: waterFlows, default: 'tap' } } },
  'hand-wash': short(null, { seconds: between(.5, 15, 2, 's') }), 'towel-rub': short(null, { seconds: between(.5, 15, 1.5, 's') }),
  flush: short(null, { seconds: between(4, 20, 6, 's') }), splash: short(.78),
  'swim-stroke': short(.48, { under: { choices: [false, true], default: false } }), bubbles: short(1.2, { count: { ...between(1, 12, 4, 'bubbles'), step: 1 } }),
  heartbeat: short(.4, { strain: between(0, 1, 0, 'ratio') }), gasp: short(1.42), 'last-breath': short(1.38),
  'mussel-knock': short(.22, { crack: { choices: [false, true], default: false } }), gulp: short(.34),
  bite: crisp(.82, { crunch: between(.4, 1.5, 1, 'ratio') }), chop: short(.15), 'scoop-grounds': crisp(.52), 'pour-frozen': crisp(.84),
  shatter: crisp(.75, { material: { choices: brittle, default: 'glass' } }), paper: crisp(.68, { move: { choices: paperMoves, default: 'rustle' } }),
  crayon: crisp(.18, { speed: between(0, 1, .5, 'ratio') }), cushion: short(.46), spray: crisp(.36), splat: short(.18),
  landing: short(.4, { force: between(0, 1, .5, 'ratio') }), dig: short(.56), 'hedgehog-snuffle': short(1.06), 'squirrel-chirp': { ...pitched(.27), crisp: true },
  /** What runs, at one speed. Fade between two, or change the rate of playback, as it changes. */
  machine: { length: machineLoop, rate: near, loops: true, settings: { machine: { choices: machines, default: 'vacuum' }, speed: between(0, 1, 1, 'ratio') } },
  fire: { length: machineLoop, rate: far, loops: true, settings: {} }, 'smoke-alarm': { length: machineLoop, rate: near, loops: true, settings: {} },
  'vacuum-slurp': short(.15), 'lift-chime': short(1, { direction: { choices: ['up', 'down', 'passing'], default: 'up' } }),
  'fire-catch': short(.76), 'fire-crackle': crisp(.2), 'fuse-buzz': crisp(null, { seconds: between(1, 20, 3, 's') }), 'fuse-blow': crisp(1.02), breaker: crisp(.24),
  firework: crisp(1.9, { stage: { choices: fireworkStages, default: 'bang' } }), thunder: crisp(8.6, { near: between(0, 1, .5, 'ratio') }),
  tick: short(.09), grind: running(1.9, 15), espresso: running(3.2, 40), 'milk-steam': running(2.8, 30)
}

/** The settings of a sound with the defaults filled in. Throws for an unknown sound, name or choice and for a number out of bounds. */
export function soundRecipe(kind, options = {}) {
  if (!Object.hasOwn(sounds, kind)) throw Error('Unknown sound: ' + kind)
  const { settings } = sounds[kind]
  for (const name of Object.keys(options)) if (!Object.hasOwn(settings, name)) throw Error(`Unknown setting for ${kind}: ${name}`)
  return Object.fromEntries(Object.entries(settings).map(([name, { min, max, step, choices, default: usual }]) => {
    const value = options[name] ?? usual
    if (choices) { if (!choices.includes(value)) throw Error(`${name} must be one of ${choices.join(', ')}`) }
    else if (typeof value !== 'number' || !(value >= min && value <= max) || (step && value % step)) throw Error(`${name} must be ${step ? 'a whole number ' : ''}from ${min} to ${max}`)
    return [name, value]
  }))
}

/** Hiss at `level(t)` and `pops(t)` small bubbles a second, from one second to another. */
function* bubbles(samples, rate, random, from, to, level, pops, spent) {
  const hiss = new Filter(rate, 'bandpass', 2600, .8), end = Math.min(samples.length, Math.round(to * rate))
  for (let i = Math.round(from * rate); i < end; i++) {
    samples[i] += hiss.step(random() * 2 - 1) * level(i / rate)
    if (i % chunk === chunk - 1 && spent()) yield
  }
  for (let at = from, popped = 0; ; popped++) {
    at += -Math.log(1 - random()) / Math.max(.5, pops(at))
    if (at >= to - .01) break
    const size = .004 + random() * .01
    ring(samples, rate, at, 1400 + random() * 3000, .0012 + size * .08, size)
    if (popped % 16 === 15 && spent()) yield
  }
}

// How long a full glass is heard before it loops, and how long the two ends lie over each other, in seconds.
const full = 1.2, seam = .06

const makers = {
  kitchen, brew,
  bird, 'sabre-hum': sabreHum, 'water-run': runningWater, machine: engine, fire, 'smoke-alarm': alarm,
  *pour({ vessel, seconds, fizz }, random, rate, spent) {
    const loopStart = seconds + seam, loopEnd = loopStart + full, samples = new Float32Array(Math.round(loopEnd * rate))
    const fill = t => Math.min(1, t / seconds), glugs = vessel !== 'tap'
    const thin = vessel === 'measure', bottle = vessel === 'bottle', can = vessel === 'can'
    // The stream swells after every glug.
    const surge = new Float32Array(samples.length)
    if (bottle || can) {
      // A can has a lighter, more frequent burble. Both streams carry smaller bubbles.
      for (let at = .04; at < loopEnd - .04; at += .038 + (can ? .1 : .19) * random() ** 2) {
        const strength = (.28 + .72 * random()) * (can ? smooth(at / .18) : 1)
        if (can) {
          const hz = lerp(970, 680, fill(at)) * (.84 + .32 * random())
          ring(samples, rate, at, hz, .009 + .014 * random(), .24 * strength * (1 - .7 * fill(at)), .002)
        } else glug(samples, rate, at, 90 + 145 * random(), .34 * strength, .009 + .012 * random())
        const count = 6 + Math.floor(16 * random())
        const level = can ? .32 * (1 - .8 * fill(at)) : .5 * (1 - .55 * fill(at))
        for (let j = 0; j < count; j++) {
          const hz = can ? 850 + 6400 * random() ** 2 : (650 + 4850 * random() ** 2) * (.8 + .4 * fill(at))
          ring(samples, rate, at + .18 * random(), hz, .001 + .005 * random(), level * strength * random())
        }
        const offset = Math.round(at * rate)
        for (let i = 0; i < .23 * rate && offset + i < surge.length; i++) {
          const t = i / rate
          surge[offset + i] += strength * (1 - Math.exp(-t / .006)) * Math.exp(-t / .06)
        }
        if (spent()) yield
      }
    } else {
      // A stream strikes the glass in small clusters. The measure breaks into sparse drops.
      for (let at = .028; at < loopEnd; at += (thin ? .043 : .018) + random() * (thin ? .1 : .045)) {
        const strength = .4 + .6 * random()
        const hz = thin ? 380 + 540 * random() : 510 + 125 * Math.sin(9 * fill(at)) + 430 * random()
        ring(samples, rate, at, hz, thin ? .011 : .008, (thin ? .1 : .16 * (1 - .5 * fill(at))) * strength, .0015)
        for (let j = 0; j < 5; j++) {
          const splash = 1000 + 3300 * random() ** 2
          ring(samples, rate, at + .042 * random(), splash, .002 + .004 * random(), .105 * strength * random())
        }
        if (spent()) yield
      }
    }
    // The splash, and the air in the glass, which rings higher as it shrinks. Bottle spray reaches above the muffled stream.
    const splash = new Filter(rate), cavity = new Filter(rate), body = new Filter(rate, 'lowpass', bottle ? 270 : 700, .6)
    const froth = can && fizz && new Filter(rate, 'bandpass', 6800, .8)
    const spray = bottle && new Filter(rate, 'bandpass', 3000, 1)
    const wet = new Filter(rate, 'lowpass', 2400), wetter = new Filter(rate, 'lowpass', 2400)
    const drift = random() * TAU
    yield* each(samples.length, i => {
      const t = i / rate, p = fill(t)
      if (i % 64 === 0) {
        const higher = thin ? 2 : glugs ? 1 : 1.12
        splash.set('bandpass', can ? 1550 : higher * lerp(430, 1000, p), .9)
        cavity.set('bandpass', can ? lerp(650, 950, p) : higher * lerp(330, 820, p), 6)
      }
      const x = random() * 2 - 1
      const flow = can ? .45 + .75 * Math.min(1, surge[i]) : thin ? .45 :
        1 + .05 * Math.sin(TAU * 1.3 * t + drift) + .03 * Math.sin(TAU * 2.9 * t)
      const water = .11 * splash.step(x) + .05 * cavity.step(x) + (bottle ? .2 : glugs ? .05 : .075) * body.step(x)
      if (can) {
        samples[i] += smooth(t / .12) * flow * (water + (froth ? (.02 + .08 * p) * froth.step(x) : 0))
      } else if (bottle) {
        samples[i] += smooth(t / .08) * (.4 + 1.1 * Math.min(1, surge[i])) * (water + .073 * spray.step(x))
      } else samples[i] += smooth(t / .12) * flow * (thin ? .74 : 1.3) * wetter.step(wet.step(water))
    }, spent)
    if (fizz) {
      const [start, end] = can ? [.033, .087] : glugs ? [.008, .03] : [.012, .04]
      yield* bubbles(samples, rate, random, .1, loopEnd, t => lerp(start, end, fill(t)), t => lerp(15, 55, fill(t)), spent)
    }
    // Keep the high crackle of a carbonated can above the softer stream.
    if (froth) {
      for (let at = .09; at < loopEnd; at += .001 + .008 * random()) {
        ring(samples, rate, at, 4000 + 5200 * random(), .00055, .44 * random() ** 2 * fill(at), .00008)
        if (spent()) yield
      }
    } else yield* soften(samples, rate, spent)
    // The end fades into what comes before the loop, so the loop has no seam.
    const fade = Math.round(seam * rate), end = samples.length, start = Math.round(loopStart * rate)
    for (let i = 0; i < fade; i++) {
      const w = i / fade * Math.PI / 2
      samples[end - fade + i] = samples[end - fade + i] * Math.cos(w) + samples[start - fade + i] * Math.sin(w)
    }
    return { channels: [samples], loop: [loopStart, loopEnd] }
  },

  *fizz({ amount }, random, rate, spent) {
    const seconds = sounds.fizz.length, samples = new Float32Array(Math.round(seconds * rate))
    // The head keeps breaking up after the stream stops. Many tiny bursts sit
    // under the scattered louder ones, with more air trapped at the start.
    const film = new Filter(rate, 'bandpass', 3700, .55), low = new Filter(rate, 'bandpass', 1100, .54)
    for (let i = 0; i < samples.length; i++) {
      const t = i / rate, strength = Math.exp(-t / 4.5)
      const burst = random() < 1400 * strength / rate ? (random() * 2 - 1) ** 3 : 0
      const air = .0125 * (random() * 2 - 1) + .121 * burst
      const gain = amount * strength * smooth(t / .06) * smooth((seconds - t) / .5)
      samples[i] = gain * (.24 * film.step(air) + .235 * low.step(air) + .095 * air)
      if (i % chunk === chunk - 1 && spent()) yield
    }
    return { channels: [samples] }
  },

  *rinse({ seconds }, random, rate, spent) {
    // The water off the glass as it is lifted.
    const tail = .15, samples = new Float32Array(Math.round((seconds + tail) * rate))
    const spray = new Filter(rate, 'bandpass', 5600, .85), glass = new Filter(rate, 'bandpass', 1100, 3), spatter = new Filter(rate, 'lowpass', 1600)
    // The jets hit different parts of the glass as it turns.
    const interval = Math.round(rate * .02)
    let strength = 1, target = 1
    yield* each(samples.length, i => {
      const t = i / rate, envelope = smooth(t / .02) * smooth((seconds + .012 - t) / .025)
      if (i % interval === 0) target = .72 + .56 * random()
      strength += (target - strength) * .006
      const x = random() * 2 - 1
      samples[i] = envelope * strength * (.043 * spray.step(x) + .043 * glass.step(x) + .034 * spatter.step(random() * 2 - 1))
    }, spent)
    // The valve shuts at lift. Only water already on the glass can fall after that.
    for (let at = .016; at < seconds; at += .004 + .014 * random()) {
      ring(samples, rate, at, 720 + 2750 * random() ** 2, .002 + .004 * random(), .068 * random())
      if (spent()) yield
    }
    for (let delay = 0; delay < .1; delay += .001 + (.006 + delay * .12) * random()) {
      const level = .115 * (1 - delay / .11)
      const hz = 850 + 3100 * random()
      puff(samples, rate, random, seconds + delay, hz, 2, .006, level, .039)
      ring(samples, rate, seconds + delay, hz, .0035, .15 * level)
      if (spent()) yield
    }
    return { channels: [samples] }
  },

  *murmur({ people, seconds, laughter }, random, rate, spent) {
    const n = Math.round(seconds * rate), out = [new Float32Array(n), new Float32Array(n)], guests = []
    for (let g = 0; g < people; g++) {
      const woman = g % 2 === 1, pan = (people > 1 ? g / (people - 1) : .5) * 1.5 - .75 + (random() - .5) * .2, close = .55 + random() * .45
      const voice = {
        base: woman ? 180 + random() * 50 : 98 + random() * 36, formant: woman ? 1.16 : 1,
        left: close * Math.cos((pan + 1) * Math.PI / 4), right: close * Math.sin((pan + 1) * Math.PI / 4),
        phase: 0, f1: 500, f2: 1400, y: new Float64Array(4)
      }
      guests.push(voice)
      const offset = Math.floor(random() * n)
      for (let at = 0; at < n - .8 * rate;) {
        const phrase = Math.min(Math.floor((1.2 + random() * 2.6) * rate), n - Math.floor(.4 * rate) - at)
        yield* babble(out, rate, voice, random, offset + at, phrase, false, spent)
        at += phrase + Math.floor((random() < .25 ? 2.5 + random() * 4 : .3 + random() * 1.4) * rate)
      }
    }
    if (laughter) for (let at = random() * 4; at < seconds - 1; at += 6 + random() * 8) {
      yield* babble(out, rate, guests[Math.floor(random() * guests.length)], random, Math.floor(at * rate), Math.floor((.6 + random() * .45) * rate), true, spent)
    }
    // Far off, in a soft room, and slowly louder and quieter.
    const swell = random() * TAU
    for (const [c, channel] of out.entries()) {
      const high = new Filter(rate, 'highpass', 140), low = new Filter(rate, 'lowpass', 3500, .7), lower = new Filter(rate, 'lowpass', 4400)
      yield* cyclic(channel, rate, x => lower.step(low.step(high.step(x))), .1, spent)
      yield* each(n, i => { channel[i] *= .85 + .15 * Math.sin(TAU * i / n + swell) }, spent)
      const walls = room(rate, c ? [31.7, 37.9, 42.3, 46.1] : [29.7, 35.3, 40.9, 44.3], .69, .35), dry = channel.slice()
      yield* cyclic(channel, rate, walls, 2, spent)
      yield* each(n, i => { channel[i] = .65 * dry[i] + 1.15 * channel[i] }, spent)
    }
    // Always as loud, unless a laugh would then stand out too much.
    let energy = 0, peak = 0
    for (const channel of out) yield* each(n, i => {
      const x = channel[i]
      energy += x * x
      peak = Math.max(peak, Math.abs(x))
    }, spent)
    const gain = Math.min(.06 / (Math.sqrt(energy / (2 * n)) || 1), .45 / (peak || 1))
    for (const channel of out) yield* each(n, i => { channel[i] *= gain }, spent)
    return { channels: out }
  },

  *glasses(_, random, rate, spent) {
    const n = Math.round(sounds.glasses.length * rate), out = [new Float32Array(n), new Float32Array(n)]
    // Rotate a single touch, a rebound and a small cluster through the room.
    const first = Math.floor(3 * random())
    for (const [index, centre] of [3.51, 17.2, 29.4].entries()) {
      const pan = .08 + .84 * random(), count = 1 + (index + first) % 3
      const pitch = 2050 + 1810 * random(), decay = .045 + .075 * random()
      let at = centre + 3 * random() - 1.5
      for (let hit = 0; hit < count; hit++) {
        const level = hit ? .3 + .52 * random() : 1
        const hz = pitch * (.98 + .04 * random())
        const other = hz * (.73 + .18 * random())
        const impact = random() * 0x100000000
        for (const [c, channel] of out.entries()) {
          const gain = level * (c ? pan : 1 - pan)
          ring(channel, rate, at, hz, decay, .215 * gain)
          ring(channel, rate, at, hz * 1.042, decay * .71, .14 * gain, .0004)
          ring(channel, rate, at, other, decay * .58, .15 * gain)
          ring(channel, rate, at, hz * .43, .022, .105 * gain)
          puff(channel, rate, seeded(impact), at, 3350, 1, .006, .56 * gain, .035)
          // A faint return from the opposite side of the room.
          ring(channel, rate, at + (c ? .021 : .016), hz, decay * .74, .037 * (level - gain))
        }
        at += .032 + .23 * random() ** 2
        if (spent()) yield
      }
    }
    return { channels: out }
  },

  *weather({ rain, wind, setting }, random, rate, spent) {
    const seconds = sounds.weather.length, samples = new Float32Array(seconds * rate)
    if (setting !== 'window') return yield* outdoors(samples, rate, random, spent, rain, wind, setting)
    // Drops on the glass: more of them in harder rain, and larger.
    if (rain) for (let at = random() / 40; at < seconds; at += (.1 + random() * 1.8) / (20 + 80 * rain)) {
      const drop = new Filter(rate, 'bandpass', 750 + 1800 * random(), 2 + 3 * random())
      const start = Math.floor(at * rate), decay = .003 + random() * .009, size = (.1 + .55 * random() ** 2) * Math.sqrt(rain)
      for (let i = 0; i < rate * decay * 6; i++) samples[(start + i) % samples.length] += size * drop.step(random() * 2 - 1) * Math.exp(-i / (rate * decay))
      if (spent()) yield
    }
    // The spray far off, and the wind in uneven gusts. All of it meets itself at the seam.
    const air = new Filter(rate, 'bandpass', 240, 1.3), phase = random() * TAU
    let gust = 0
    yield* each(samples.length, i => {
      if (i % 48 === 0) {
        const t = TAU * i / samples.length
        gust = .55 + .3 * Math.sin(4 * t + phase) + .15 * Math.sin(7 * t)
        air.set('bandpass', 165 + 205 * gust, 1.3)
      }
      const spray = rain * .085 * (random() * 2 - 1)
      samples[i] += spray + wind ** 2 * .52 * gust * air.step(random() * 2 - 1)
    }, spent)
    const glass = new Filter(rate, 'lowpass', 1850)
    yield* cyclic(samples, rate, x => glass.step(x), .03, spent)
    return { channels: [samples] }
  }
}

// Tables keep the many voices free of sines. A round pulse of the throat over 40% of its time, and a syllable's swell and fall.
const table = 1024
const throat = Float32Array.from({ length: table }, (_, i) => (i < .4 * table ? (1 - Math.cos(TAU * i / (.4 * table))) / 2 : 0) - .2)
// Emphasise changes in airflow to excite the higher vowel resonances.
const pulse = throat.map((x, i) => x - .85 * throat[(i + table - 33) % table])
const syllables = Float32Array.from({ length: table + 1 }, (_, i) => Math.sin(Math.PI * i / table) ** .9)

/** A phrase that means nothing, or a laugh, from sample `start` and round the end of the loop. */
function* babble([left, right], rate, voice, random, start, length, laugh, spent) {
  const n = left.length, r1 = Math.exp(-Math.PI * 165 / rate), r2 = Math.exp(-Math.PI * 225 / rate), y = voice.y
  for (let i = 0, beat = 0; i < length; beat++) {
    const syllable = Math.floor((laugh ? .15 : .08 + random() * .205) * rate)
    const f1 = (laugh ? 760 : 300 + random() * 430) * voice.formant, f2 = (laugh ? 1250 : 920 + random() * 1320) * voice.formant
    const stress = laugh ? 1 - beat * .08 : .3 + random() * .7, accent = laugh ? 1.45 * (1 - beat * .04) : 1 + (random() - .5) * .25
    // Some syllables start with a short hiss, others with an open vowel.
    const hiss = !laugh && random() < .4, breath = laugh ? .6 : hiss ? .46 : .09
    const attack = hiss ? .18 + .24 * random() : .08, bend = .93 + .14 * random()
    const from1 = voice.f1, from2 = voice.f2, fade = Math.exp(-1 / (.18 * syllable))
    let c1 = 0, c2 = 0, air = breath, previous = 0, pitch = 0
    for (let j = 0; j < syllable && i + j < length; j++) {
      const s = j / syllable
      if (j % 32 === 0) {
        pitch = voice.base * accent * lerp(bend, 1, s) * (laugh ? 1 : lerp(1.1, .88, (i + j) / length)) / rate
        // From the last vowel to this one.
        const glide = smooth(s / .35)
        voice.f1 = lerp(from1, f1, glide)
        voice.f2 = lerp(from2, f2, glide)
        c1 = 2 * r1 * Math.cos(TAU * voice.f1 / rate)
        c2 = 2 * r2 * Math.cos(TAU * voice.f2 / rate)
      }
      voice.phase += pitch
      if (voice.phase >= 1) voice.phase -= 1
      const noise = random() * 2 - 1
      const voiced = smooth(s / attack)
      const index = Math.floor(voice.phase * table)
      const x = voiced * pulse[index] + (.155 + air) * noise
      const friction = hiss ? (noise - .6 * previous) * breath * (1 - voiced) : 0
      previous = noise
      air *= fade
      const y1 = (1 - r1) * x + c1 * y[0] - r1 * r1 * y[1], y2 = (1 - r2) * x + c2 * y[2] - r2 * r2 * y[3]
      y[1] = y[0]; y[0] = y1; y[3] = y[2]; y[2] = y2
      // Taper the last syllable too, even where a phrase ends mid-vowel.
      const edge = Math.min(1, j / (.016 * rate), (length - i - j - 1) / (.01 * rate))
      const vowel = syllables[Math.floor(s * table)] * (y1 + 1.65 * y2)
      const v = edge * stress * (vowel + .135 * friction), at = (start + i + j) % n
      left[at] += v * voice.left
      right[at] += v * voice.right
    }
    i += syllable + (laugh ? Math.floor(.06 * rate) : 0)
    if (spent()) yield
  }
}

/** Silence after each sound of a sheet, in seconds. */
const gap = .03

/**
 * Several short sounds after one another in one buffer: `list` is `[kind, takes, options]` for each. Every take is a little
 * different. `shots[kind]` holds `[start, length]` in seconds for each, to play from the buffer. It pauses wherever
 * `spent()` says that the time is up.
 */
export function* soundSheetSteps(list, seed = 1, spent = never) {
  const random = seeded(seed), shots = {}, plan = []
  let length = gap
  for (const [kind, takes = 1, options] of list) {
    const recipe = soundRecipe(kind, options)
    // Keep the bar sheet unchanged. A long door movement needs room for its end stop and fade.
    const seconds = kind === 'door' && recipe.cue !== 'street' && recipe.cue !== 'cupboard-open'
      ? Math.max(sounds.door.length, recipe.travelSeconds + .22)
      : recipe.seconds ?? sounds[kind].length
    if (!Object.hasOwn(shorts, kind)) throw Error('Not a short sound: ' + kind)
    if (Object.hasOwn(shots, kind)) throw Error('Twice in the list: ' + kind)
    if (!Number.isInteger(takes) || takes < 1) throw Error('takes must be a whole number from 1')
    shots[kind] = []
    for (let i = 0; i < takes; i++) {
      shots[kind].push([length, seconds])
      plan.push({ kind, recipe, at: length, seconds })
      length += seconds + gap
    }
  }
  const rate = near, samples = new Float32Array(Math.round(length * rate)), vary = () => .92 + random() * .16
  for (const { kind, recipe, at } of plan) {
    shorts[kind](samples, rate, random, at, vary, recipe)
    if (spent()) yield
  }
  // Preserve the high partials of the microwave bell and the click of the interior latch.
  const kept = plan.filter(({ kind, recipe }) => sounds[kind].crisp || recipe.cue === 'microwave-ding'
    || (kind === 'door' && recipe.cue !== 'street'))
    .map(({ at, seconds }) => [Math.round(at * rate), samples.slice(Math.round(at * rate), Math.round((at + seconds) * rate))])
  yield* soften(samples, rate, spent)
  for (const [from, take] of kept) samples.set(take, from)
  // Each ends in silence, so that a cut never clicks.
  for (const { at, seconds } of plan) {
    const end = Math.min(samples.length, Math.round((at + seconds + gap) * rate))
    for (let i = Math.round(at * rate); i < end; i++) samples[i] *= smooth((at + seconds - i / rate) / .06)
    if (spent()) yield
  }
  return { samples, rate, shots }
}
/** All of it at once. */
export const soundSheet = (list, seed) => drain(soundSheetSteps(list, seed))

/**
 * One sound: `channels` of samples from -1 to 1, one or two, their `rate`, and `loop`, the seconds between which it may go
 * round, or `null`. It pauses wherever `spent()` says that the time is up.
 */
export function* soundSteps(kind, options = {}, seed = 1, spent = never) {
  const recipe = soundRecipe(kind, options), { rate, loops } = sounds[kind]
  if (Object.hasOwn(shorts, kind)) {
    const { samples, shots: { [kind]: [[at, seconds]] } } = yield* soundSheetSteps([[kind, 1, options]], seed, spent)
    return { channels: [samples.slice(Math.round(at * rate), Math.round((at + seconds) * rate))], rate, loop: null }
  }
  const { channels, loop } = yield* makers[kind](recipe, seeded(seed), rate, spent)
  return { channels, rate, loop: loop ?? (loops ? [0, channels[0].length / rate] : null) }
}
/** All of it at once. */
export const sound = (kind, options, seed) => drain(soundSteps(kind, options, seed))

import { Filter, glug, knock, lerp, machine, puff, rattle, ring, sawWave, seeded, smooth, squareWave, suck, TAU } from './sound-parts.js'

// Sounds that are over in a moment, and the machines of a coffee bar. Each is written into `samples` from `at` seconds.
// `vary()` is a number near 1, so that no two takes of a sound are quite the same.

/** Seconds from the latch of the street door to when it is shut again. */
export const doorShut = .72

// Seconds and Hz. Body and scuff share an attack but decay from different levels.
const ground = {
  wood:   { duration: .18, hz: 86, endHz: 46, body: .18, noise: .11, cutoff: 420 },
  hard:   { duration: .16, hz: 98, endHz: 52, body: .17, noise: .13, cutoff: 700 },
  grass:  { duration: .22, hz: 64, endHz: 36, body: .07, noise: .085, cutoff: 480 },
  gravel: { duration: .20, hz: 76, endHz: 42, body: .09, noise: .12, cutoff: 1050 },
  snow:     { duration: .22, hz: 58, endHz: 34, body: .05, noise: .13, cutoff: 1500, grain: 7 },
  snowCold: { duration: .22, hz: 58, endHz: 34, body: .05, noise: .13, cutoff: 1900, grain: 9, partial: { hz: 2300, endHz: 2700, gain: .018, duration: .14 } },
  wet:      { duration: .24, hz: 90, endHz: 50, body: .12, noise: .17, cutoff: 2200 },
  stair:    { duration: .2, hz: 112, endHz: 70, body: .2, noise: .1, cutoff: 800, partial: { hz: 190, endHz: 170, gain: .06, duration: .22 } },
  leaves:   { duration: .2, hz: 70, endHz: 40, body: .05, noise: .12, cutoff: 3000, grain: 8 },
}
export const stepSurfaces = ['boards', ...Object.keys(ground)]

function contact(samples, rate, random, at, p) {
  const attack = .018, variation = 1 + (2 * random() - 1) * .12
  const start = Math.round(at * rate), end = p.duration + .03
  const hz = p.hz * variation, sweep = Math.log(p.endHz / hz) / p.duration
  // Web Audio lowpass Q is in dB. Filter takes a linear ratio.
  const scuff = new Filter(rate, 'lowpass', p.cutoff, 10 ** (.5 / 20))
  const grain = Array.from({ length: 2 * (p.grain ?? 0) }, (_, i) => i % 2 ? 1 : .12 + .88 * random())
  const envelope = (peak, t) => {
    if (t < attack) return peak * t / attack
    if (t >= p.duration) return .0001 * (end - t) / .03
    return peak * (.0001 / peak) ** ((t - attack) / (p.duration - attack))
  }
  let phase = 0
  for (let i = 0; i < Math.round(end * rate); i++) {
    const t = i / rate
    let noise = scuff.step(2 * random() - 1)
    if (grain.length && t < p.duration) {
      const x = t / p.duration * (grain.length - 1), j = Math.floor(x)
      noise *= lerp(grain[j], grain[j + 1], x - j)
    }
    let y = Math.sin(phase) * envelope(p.body * variation, t) + noise * envelope(p.noise * variation, t)
    phase += TAU * hz * Math.exp(sweep * Math.min(t, p.duration)) / rate
    // A squeak on cold snow or the ring of the stair tread.
    const q = p.partial
    if (q && t < q.duration) {
      const cycles = t * variation * lerp(q.hz, q.endHz, .5 * t / q.duration)
      y += Math.sin(TAU * cycles) * q.gain * Math.min(t / attack, (q.duration - t) / (q.duration - attack))
    }
    samples[start + i] += .9 * y
  }
}

const triangle = phase => 2 / Math.PI * Math.asin(Math.sin(phase))
// Exponential pitch and level curves, in seconds from the start of one take.
// Limit the saw's harmonics before sampling. The shared sound sheet softens the highs.
export function calls(samples, rate, random, at, volume = 1) {
  function tone(start, seconds, from, to, gain, wave = 'sine') {
    const offset = Math.round((at + start) * rate), sweep = Math.log(to / from) / seconds
    const harmonics = Math.floor(rate / (2 * Math.max(from, to)))
    let phase = 0
    for (let i = 0; i < Math.round(seconds * rate); i++) {
      const t = i / rate
      const x = wave === 'triangle' ? triangle(phase) : wave === 'square' ? squareWave(phase, harmonics)
        : wave === 'saw' ? sawWave(phase, harmonics) : Math.sin(phase)
      samples[offset + i] += (wave === 'sine' ? .9 : .82) * x * gain * (.0001 / gain) ** (t / seconds) * volume
      phase += TAU * from * Math.exp(sweep * t) / rate
    }
  }
  function noise(start, seconds, hz, q, gain, attack = .005, type = 'bandpass', endHz = hz) {
    const offset = Math.round((at + start) * rate)
    const filter = new Filter(rate, type, hz, type === 'bandpass' ? q : 10 ** (q / 20))
    for (let i = 0; i < Math.round(seconds * rate); i++) {
      const t = i / rate
      if (endHz !== hz && i % 16 === 0) filter.set(type, lerp(hz, endHz, t / seconds), q)
      const level = t < attack ? t / attack : (.0001 / gain) ** ((t - attack) / (seconds - attack))
      samples[offset + i] += .9 * filter.step(random() * 2 - 1) * gain * level * volume
    }
  }
  return { tone, noise }
}

function insideDoor(samples, rate, random, at, cue, travel) {
  const { noise, tone } = calls(samples, rate, random, at, cue.startsWith('cupboard') ? .8 : 1)
  function latch(t, gain) {
    noise(t, .03, 2500, 1, gain, .005, 'highpass')
    tone(t, .05, 1900, 1500, gain * .25)
  }
  if (cue === 'swing-open') {
    latch(0, .53)
    noise(.05, travel, 380, .7, .12, travel * .3)
    const hinge = new Filter(rate, 'bandpass', 1400, 9), start = Math.round(at * rate)
    let phase = 0
    for (let i = Math.round(.16 * travel * rate); i < travel * rate; i++) {
      const t = i / (travel * rate)
      const gain = t < .4 ? (t - .16) / .24 : .002 ** ((t - .4) / .6)
      samples[start + i] += .04 * gain * hinge.step(sawWave(phase, 56))
      phase += TAU * lerp(210, 170, Math.min(1, (t - .16) / .74)) / rate
    }
  } else if (cue === 'swing-shut') {
    noise(0, travel, 380, .7, .1, travel * .7)
    tone(travel, .16, 95, 45, .8)
    noise(travel, .09, 700, 1, .48, .005, 'lowpass')
    latch(travel + .015, .4)
  } else if (cue === 'slide' || cue === 'wardrobe') {
    const light = cue === 'wardrobe'
    noise(0, travel, light ? 1500 : 900, .9, light ? .18 : .25, .08, 'bandpass', light ? 1100 : 650)
    noise(travel - .03, .06, 1800, 1, .25, .005, 'highpass')
    tone(travel - .03, .08, light ? 260 : 160, 90, .25)
  } else {
    const open = cue === 'cupboard-open'
    noise(0, .12, open ? 1400 : 900, .8, open ? .049 : .06, .03)
    if (!open) {
      noise(travel, .05, 600, 1, .25, .005, 'lowpass')
      tone(travel, .06, 160, 90, .12)
    }
  }
}

// A hard contact excites the rim and two higher modes that die away sooner.
// Keep the grain of the impact independent of the other shots on the sheet.
function glassContact(samples, rate, at, note, decay, level) {
  const grit = seeded(Math.floor(note * 1e5))
  knock(samples, rate, grit, at, 8200, .003, .63 * level)
  ring(samples, rate, at, note, decay, .052 * level, .0005)
  ring(samples, rate, at, note * 2.71, decay * .74, .083 * level, .0004)
  ring(samples, rate, at, note * 2.82, decay * .65, .072 * level, .0006)
  ring(samples, rate, at, note * 3.35, decay * .5, .080 * level, .0003)
}

export const shorts = {
  'kitchen-cue'(samples, rate, random, at, vary, { cue }) {
    const { tone, noise } = calls(samples, rate, random, at)
    const open = cue.endsWith('-open')
    if (cue.startsWith('oven-')) {
      // The bottom hinge turns through 88 degrees in 1 / 2.2 seconds. Take the timing draw from the 60 ms impact to preserve later shots.
      const first = random(), hinge = seeded(first * 0x100000000)
      const stop = .455, slide = calls(samples, rate, hinge, at)
      for (let i = 0; i < 10; i++) {
        const t = (i + hinge()) / 10
        slide.noise(.38 * t, .11, 480 + 390 * (open ? 1 - t : t), 1.6, .025 + .04 * hinge(), .014)
      }
      const touch = at + (open ? .018 : .33) + .026 * first
      knock(samples, rate, hinge, touch, 2300, .012, .12)
      ring(samples, rate, touch, 410, .031, .031)
      noise(stop, .06 - 1 / rate, open ? 2700 : 920, 1, open ? .092 : .218, .002, 'lowpass')
      const end = at + stop
      ring(samples, rate, end, 185 + 20 * hinge(), .033, open ? .035 : .024, .002)
      ring(samples, rate, end, open ? 285 : 146, .029, open ? .054 : .074)
      ring(samples, rate, end, open ? 970 : 380, .018, .029)
      for (let i = 1; i <= 3; i++) {
        const t = end + .033 * i + .012 * hinge()
        knock(samples, rate, hinge, t, 3400, .008, (open ? .17 : .077) / i)
        ring(samples, rate, t, 1460, .022, (open ? .017 : .006) / i)
      }
    } else if (cue === 'microwave-open' || cue === 'microwave-shut') {
      // The first click releases the hooks. On closing, the host skips up to 420 ms of travel.
      const first = random(), latch = seeded(first * 0x100000000)
      const t = open ? 0 : .42, hit = at + t + (open ? .043 + .043 * first : .004)
      noise(t, .025 - 1 / rate, 2800, 1, .19, .001, 'highpass')
      knock(samples, rate, latch, hit, 3700, .009, .135)
      ring(samples, rate, hit, 320 + 40 * latch(), .022, .027)
      ring(samples, rate, hit, 790, .009, .021)
      const catchAt = hit + .021 + .014 * latch()
      knock(samples, rate, latch, catchAt, 4600, .008, .135)
      ring(samples, rate, catchAt, 1310, .014, .02)
      if (open) knock(samples, rate, latch, catchAt + .09 + .08 * latch(), 1400, .015, .074)
    } else if (cue === 'toaster-down' || cue === 'toaster-pop') {
      // The carriage slides down in 180 ms but springs back in 70 ms. Keep the sheet's noise draws unchanged.
      const down = cue === 'toaster-down', first = random(), spring = seeded(first * 0x100000000)
      const stop = (down ? .18 : .07) + .008 * (first - .5)
      const body = down ? .6 : .97
      noise(0, (down ? .06 : .05) - 1 / rate, 2300, 1, down ? .11 : .18, .001)
      if (down) noise(stop, .03, 3600, 1, .19, .001, 'highpass')
      const slide = calls(samples, rate, spring, at)
      for (let i = 0; i < 7; i++) {
        const t = stop * (i + spring()) / 7
        slide.noise(t, .05, 700 + 1900 * spring(), 2, .096 * body, .003)
      }
      knock(samples, rate, spring, at + stop, 5600, .010, .24 * body)
      ring(samples, rate, at + stop, 370 + spring() * 40, .029, .058 * body)
      ring(samples, rate, at + stop, 830, .022, .041 * body)
      for (let i = 1; i <= 3; i++) {
        const t = stop + .029 * i + .009 * spring()
        knock(samples, rate, spring, at + t, 4700, .013, .18 * body / i)
        ring(samples, rate, at + t, 1310, .033, .018 * body / i)
      }
      if (!down) {
        for (let i = 0; i < 9; i++) {
          const t = stop + .012 + .017 * (i + spring())
          slide.noise(t, .027, 3650 + 1400 * spring(), 2, .14 * (1 - i / 10), .001)
        }
        tone(.08, .6, 1760, 1760, .024)
        tone(.08, .5, 2640, 2640, .011)
      }
    } else if (cue === 'microwave-ding') {
      const pitch = .99 + random() * .02
      knock(samples, rate, seeded(pitch * 1e8), at, 5100, .004, .033)
      ring(samples, rate, at, 3140 * pitch, .10, .049, .003)
      ring(samples, rate, at, 3110 * pitch, .068, .013, .001)
      ring(samples, rate, at, 7640 * pitch, .099, .022, .005)
    } else {
      // The host repeats the first pulse. Let the buzzer settle after switching on and fall silent inside its slice.
      const fryer = cue === 'fryer-beep', hz = (fryer ? 3920 : 1770) * (.995 + random() * .01)
      const length = fryer ? .156 : .103, hold = fryer ? .019 : .009
      for (let i = 0; i < (fryer ? 3 : 2); i++) {
        const offset = Math.round((at + i * (fryer ? .32 : .18)) * rate)
        for (let j = 0; j < Math.round(length * rate); j++) {
          const t = j / rate, phase = TAU * hz * t
          const level = hold + (fryer ? .025 : .015) * Math.exp(-t / .006)
          const shape = smooth(t / .001) * smooth((length - t) / .012)
          samples[offset + j] += level * shape * (Math.sin(phase) + .12 * Math.sin(2 * phase))
        }
      }
    }
  },
  'duck-call'(samples, rate, random, at, vary, { voice, pitch }) {
    const female = voice === 'female'
    // Short bouts only. Leave room between the notes and keep the last tail
    // inside the host's slot, even when the female gives four calls.
    const count = (female ? 2 : 1) + Math.floor(random() * (female ? 3 : 2))
    const pace = female ? Math.min(.38, .68 / (count - 1)) : .18
    const base = (female ? 340 : 145) * pitch * vary()
    let start = 0
    for (let i = 0; i < count; i++) {
      const offset = Math.round((at + start) * rate)
      const seconds = (female ? .17 : .15) * vary()
      const level = (female ? .042 : .032) * .76 ** i
      const hz = base * (1 - .04 * i) * vary()
      const bill = new Filter(rate, 'bandpass', (female ? 1050 : 680) * pitch * vary(), female ? 2 : 1)
      let phase = 0, jitter = 1
      for (let j = 0; j < seconds * rate; j++) {
        const u = j / (seconds * rate)
        phase += hz * jitter * (.95 + .24 * smooth(u / .22) - .42 * u) / rate
        if (phase >= 1) {
          phase--
          jitter = 1 + (random() - .5) * (female ? .065 : .45)
        }
        const reed = Math.sin(TAU * phase) + .58 * Math.sin(2 * TAU * phase)
        const air = (random() * 2 - 1) * (female ? .5 : 1.15)
        const call = bill.step(reed + air) + (female ? .32 : .15) * reed
        const env = smooth(u / .1) * smooth((1 - u) / .52) * (1 - .55 * u)
        samples[offset + j] += level * call * env
      }
      start += pace * (.9 + .18 * random())
    }
  },
  'duck-wings'(samples, rate, random, at, vary, { water }) {
    const { noise } = calls(samples, rate, random, at, .23)
    // Half-rate air lets adjacent strokes overlap without spending more
    // random draws and changing the next sound in a sheet.
    for (let beat = 0; beat < 3; beat++) {
      const offset = Math.round((at + beat * .16) * rate)
      const length = Math.round(.12 * rate)
      let air = 2 * random() - 1
      const rush = new Filter(rate, 'bandpass', 245 + 60 * air, .9)
      const feather = new Filter(rate, 'bandpass', 1820 - 290 * beat + 105 * air, 70)
      const attack = .046 + .014 * air
      const body = new Filter(rate, 'lowpass', 530, .75)
      for (let i = 0; i < 2 * length; i++) {
        if (i && i % 2 === 0) air = 2 * random() - 1
        const t = i / rate
        const level = smooth(t / attack) * Math.exp(-t / .068) * smooth((.24 - t) / .064)
        const edge = (beat ? .004 : .013) * air
        samples[offset + i] += level * (edge + (.22 - .04 * beat) * body.step(rush.step(air)) + .052 * feather.step(air))
      }
    }
    if (water) noise(0, .25, 650, 1, .65, .012, 'lowpass')
  },
  'cat-meow'(samples, rate, random, at, vary, { voice, pitch }) {
    const kitten = voice === 'kitten', trill = voice === 'trill', rasp = voice === 'rasp'
    const seconds = kitten ? .32 + .15 * random() : trill ? .24 + .23 * random()
      : rasp ? .7 + .45 * random() : .47 + .42 * random()
    const base = pitch * (kitten ? 1090 : rasp ? 444 : trill ? 463 : 535) * vary()
    const turn = .22 + .26 * random(), rise = random() < .32
    const peak = (kitten ? 1.28 : trill ? 1.1 : 1.01) + .17 * random()
    const end = (rise || trill ? 1.04 : .73) + .25 * random()
    const offset = Math.round(at * rate), wobble = 4 + random() * 5, roll = 23 + random() * 9
    const gain = kitten ? .064 : rasp ? .101 : trill ? .043 : .068
    const air = new Filter(rate, 'bandpass', 2400 * pitch, 1.5)
    // Give the rasp its own stream so a catch never retimes the next take.
    const texture = rasp && seeded(Math.floor(seconds * 1e8))
    const catchAt = rasp && .18 + .56 * texture(), edge = rasp && texture()
    const width = rasp && .052 + .072 * texture(), depth = rasp && .25 + .75 * texture()
    const fourth = rasp ? .94 + .41 * edge : .86, fifth = rasp ? .7 : .48
    let phase = 0, drift = 0, jitter = 0
    for (let i = 0; i < seconds * rate; i++) {
      const t = i / rate, u = t / seconds
      const tune = u < turn ? lerp(kitten ? 1.14 : .88, peak, smooth(u / turn))
        : lerp(peak, end, smooth((u - turn) / (1 - turn)))
      if (i % 96 === 0) jitter = (random() - .5) * (rasp ? .13 : .055)
      drift += .039 * (jitter - drift)
      const tremor = Math.sin(TAU * (wobble * t + .7 * t * t))
      const flutter = Math.sin(TAU * roll * t)
      const dip = rasp ? depth * smooth(1 - Math.abs(u - catchAt) / width) : 0
      phase += TAU * base / rate * (tune - .16 * dip + drift + .009 * tremor + (trill ? .055 * flutter : 0))
      // At first the lips are together. The bright centre of the vowel gives
      // way to lower harmonics as the mouth closes again.
      const open = smooth(u / .21) * smooth((1 - u) / .42)
      const bright = rasp ? open * smooth((.77 + .26 * edge - u) / .28) : open * smooth((.83 - u) / .49)
      const breath = air.step(2 * random() - 1)
      const first = Math.sin(phase), second = Math.sin(2 * phase + .6), third = Math.sin(3 * phase + .2)
      let cry = first * (.9 - .48 * open) + second * (.12 + .52 * open - .35 * bright)
        + third * (.06 + .66 * open)
      if (!kitten) cry += bright * (fourth * Math.sin(4 * phase - .7) + fifth * Math.sin(5 * phase))
      if (trill) cry = (.7 * first + .38 * second + .36 * third + .24 * breath) * (.58 + .42 * flutter)
      if (rasp) {
        const grit = .18 * Math.sin(phase * .5) + 3 * drift
        cry = cry * (.63 + grit + .075 * tremor) * (1 - .8 * dip) + (.97 + .34 * dip) * breath
      }
      const level = smooth(t / .042) * smooth((1 - u) / .19) * (.87 + .09 * tremor + .04 * flutter)
      samples[offset + i] += gain * level * (cry + breath * (.07 + .24 * (1 - open)))
    }
  },

  'cat-purr'(samples, rate, random, at, vary, { seconds, voice, pitch }) {
    const rasp = voice === 'rasp', kitten = voice === 'kitten'
    const scale = pitch * (kitten ? 1.21 : rasp ? .89 : 1), offset = Math.round(at * rate)
    const chest = new Filter(rate, 'bandpass', 132 * scale, 1.6)
    const throat = new Filter(rate, 'bandpass', (rasp ? 345 : 232) * scale, 2)
    const gain = rasp ? .124 : kitten ? .052 : .068
    let start = 0, end = .7 + .05 * random(), outward = false
    let phase = 0, speed = 25, target = speed, force = 1
    let coo = 0, chirp = 0, nextCall = 0, vibration = 0, strength = 1, pressure = 1
    let depth = .68, rise = .34, fall = .55
    for (let i = 0; i < Math.round(seconds * rate); i++) {
      const t = i / rate
      if (t >= end) {
        start = end
        outward = !outward
        end += .78 + .38 * random()
        target = (outward ? 22 : 26) * vary()
        chirp = 0
        if (voice === 'trill' && outward) {
          const length = .38 + .24 * random()
          if (start >= nextCall) {
            chirp = length
            nextCall = start + 3 + force
          }
        }
        // Uneven swells with a quieter return breath.
        depth = (outward ? 1 : .68) * (.96 + .8 * (force - 1))
        rise = .19 + 1.24 * (end - start - .78)
        fall = .38 + .92 * (force - .69)
      }
      const u = (t - start) / (end - start)
      const breath = (rasp ? .105 : .18) + (rasp ? 1.13 : 1) * depth * smooth(u / rise) * smooth((1 - u) / fall)
      // Keep the pressure cycle on its original clock so later takes
      // in the same sound sheet receive exactly the same random draws.
      speed += .001 * (target - speed)
      phase += TAU * speed * scale * (.94 + .06 * force) / rate
      if (phase >= TAU) {
        phase -= TAU
        force = .69 + .54 * random()
      }
      const noise = random() * 2 - 1
      pressure += .018 * (force - pressure)
      const hz = 25 + .5 * (speed - 25) + 2.6 * smooth((t - .48) / .4)
      vibration += TAU * hz * pitch * (kitten ? 1.09 : rasp ? .97 : 1) * (1 + .21 * (pressure - 1)) / rate
      if (vibration >= TAU) {
        vibration -= TAU
        strength = 1 + .28 * noise
      }
      const sine = Math.sin(vibration), cosine = Math.cos(vibration)
      const beat = (.5 - .5 * cosine) ** 2, pulse = beat * beat
      const air = chest.step(noise) * 1.85 + throat.step(noise) * (rasp ? 2.85 : 1)
      const second = 2 * sine * cosine, twice = 2 * cosine * cosine - 1
      const third = sine * (1 + 2 * twice), fourth = 2 * second * twice
      const low = .54 * sine + .39 * second + .29 * third
      const ring = fourth + .74 * (2 * cosine * fourth - third)
      let x = (rasp ? .65 : 1) * low + (rasp ? .35 : .18) * ring
      x = x * strength * (.74 + .26 * pressure) + air * (.24 + pulse * pressure * (rasp ? 2.4 : 1.64))
      if (t - start < chirp) {
        const a = (t - start) / chirp
        coo += TAU * pitch * (465 + 62 * Math.sin(Math.PI * a) + 42 * sine + 35 * (pressure - 1)) / rate
        x += (.07 + .42 * pulse) * Math.sin(Math.PI * a) * (Math.sin(coo) + .52 * Math.sin(2 * coo))
      }
      samples[offset + i] += gain * smooth(t / .09) * breath * x
    }
  },
  'cat-chatter'(samples, rate, random, at, vary, { pitch }) {
    const { noise } = calls(samples, rate, random, at)
    const count = 7 + Math.floor(random() * 4), pause = 2 + Math.floor(random() * 3)
    let start = .012
    for (let i = 0; i < count; i++) {
      if (i === pause) start += .105 + .046 * random()
      const strength = .55 + .45 * random(), hz = pitch * vary()
      // The jaw opens and snaps shut. Only some strokes catch the voice.
      noise(start, .055, 1130 * hz, 3, .48 * strength, .009)
      noise(start + .014, .029, 2930 * hz, 2, .43 * strength, .002)
      if (i === pause || i === 0 || random() < .18) {
        const offset = Math.round((at + start) * rate)
        let phase = 0
        const length = (.037 + .032 * random()) * rate
        for (let j = 0; j < length; j++) {
          const u = j / length
          phase += TAU * hz * (730 + 152 * Math.sin(Math.PI * u) - 126 * u + 177 * (random() - .5)) / rate
          samples[offset + j] += .045 * strength * Math.sin(Math.PI * u)
            * (.48 * Math.sin(phase) + .95 * Math.sin(2 * phase) + Math.sin(3 * phase))
        }
      }
      start += .041 + .013 * random()
    }
  },
  'cat-hiss'(samples, rate, random, at, vary, { pitch }) {
    const offset = Math.round(at * rate), seconds = .61 + .32 * random()
    const throat = new Filter(rate, 'bandpass', 720 * pitch * vary(), 1.4)
    const teeth = new Filter(rate, 'bandpass', 5500 * pitch * vary(), .95)
    const air = new Filter(rate, 'highpass', 1850 * pitch, .8)
    let pressure = 1
    for (let i = 0; i < seconds * rate; i++) {
      const u = i / (seconds * rate), noise = 2 * random() - 1
      pressure += .003 * (1 + 1.8 * noise - pressure)
      const breath = smooth(u / .067) * smooth((1 - u) / .18) * (1 - .38 * u)
      const low = throat.step(noise) * (.12 + .19 * u + .08 * Math.sin(TAU * (24 * u + 3 * u * u)))
      const high = teeth.step(noise) * (.16 - .1 * u) + .085 * air.step(noise)
      samples[offset + i] += pressure * breath * (low + high)
    }
  },
  'pony-snort'(samples, rate, random, at, vary, { pitch }) {
    const offset = Math.round(at * rate), duration = .44 + .09 * random()
    const chest = new Filter(rate, 'lowpass', 620 * pitch, .85)
    const air = new Filter(rate, 'bandpass', (1350 + 300 * random()) * pitch, .9)
    const flutter = (19 + 10 * random()) * pitch, depth = .32 + .41 * random()
    let phase = 0
    for (let i = 0; i < Math.round(duration * rate); i++) {
      const t = i / rate, u = t / duration
      // The nostrils flutter more slowly as pressure falls, without cutting off the air.
      phase += TAU * flutter * (1 - .38 * u + .08 * Math.sin(19 * t)) / rate
      const pulse = 1 - depth * (.5 - .5 * Math.cos(phase)) ** 2
      const pressure = smooth(t / .009) * smooth((1 - u) / .48)
      const rush = .26 + 1.36 * Math.exp(-t / .026)
      const flow = 2 * random() - 1
      samples[offset + i] += .882 * pressure * rush * pulse * (.38 * chest.step(flow) + .32 * air.step(flow))
    }
  },
  'pony-step'(samples, rate, random, at, vary, { pitch }) {
    // One hoof lands on a worn dirt track. Keep the same 80 ms of random
    // draws so that later sounds on a shared sheet keep their takes.
    const offset = Math.round(at * rate), wall = (490 + 180 * random()) * pitch
    const settle = .007 + .009 * random(), grit = new Filter(rate, 'bandpass', 1300 + 800 * random(), 1)
    // The impact excites a band of hoof wall resonances. Compensate for
    // the wider passband at higher pitches and soften the loudest hits.
    const hoof = new Filter(rate, 'bandpass', wall, 3.3), drive = 16 / Math.sqrt(pitch)
    for (let i = 0; i < Math.round(.08 * rate) - 3; i++) {
      const t = i / rate, noise = 2 * random() - 1, decay = Math.exp(-42 * t)
      const weight = .132 * Math.sin(TAU * (110 - 350 * t) * pitch * t) * decay
      const strike = hoof.step(noise) * drive
      const contact = .44 * strike / (1 + Math.abs(strike)) * decay
      const grains = grit.step(noise) * (.19 * Math.exp(-80 * t) + .23 * Math.exp(-140 * Math.abs(t - settle)))
      samples[offset + i] += smooth(t / .0035) * smooth((.08 - t) / .012) * (weight + contact + grains)
    }
    // Loose dirt slides a little further on some steps. Give the scrape
    // its own random stream so it can outlast the impact.
    const slide = seeded(Math.floor(settle * 1e8))
    const start = offset + Math.round(2 * settle * rate), duration = .032 + .072 * slide(), level = .07 + .13 * slide()
    const crest = .25 + .5 * slide(), dust = new Filter(rate, 'bandpass', 2100 + 800 * slide(), 1)
    for (let i = 0; i < Math.round(duration * rate); i++) {
      const u = i / (duration * rate)
      const scrape = smooth(u / .15) * smooth((1 - u) / .7) * (.45 + smooth(1 - Math.abs(u - crest) / .24))
      samples[start + i] += level * scrape * dust.step(2 * slide() - 1)
    }
  },
  'pony-shuffle'(samples, rate, random, at) {
    // A hoof brushes the grass, settles and takes the weight. Spend the
    // same random draws as the former three taps so later cues keep time.
    const offset = Math.round(at * rate), plant = .12 + .12 * random()
    const weight = new Filter(rate, 'bandpass', 128 + 90 * random(), 1.8)
    const grass = new Filter(rate, 'bandpass', 670 + 570 * random(), 1.15)
    const earth = new Filter(rate, 'lowpass', 820, .85)
    const lift = .22 + .37 * random()
    for (let i = 0; i < 3 * Math.round(.12 * rate) - 4; i++) {
      const t = i / rate, u = t / plant, dt = t - plant
      const scrape = smooth(1 - Math.abs(u - lift) / .28) + .64 * smooth(1 - Math.abs(u - .9) / .36)
      const load = smooth(dt / .011) * Math.exp(-Math.max(0, dt) / .074)
      const grain = 2 * random() - 1
      const hoof = .75 * weight.step(grain) + .27 * earth.step(grain)
      const blades = grass.step(grain) * (.115 * scrape + .084 * load)
      samples[offset + i] += (blades + hoof * load) * smooth((.36 - t) / .034)
    }
  },
  'pony-tear'(samples, rate, random, at) {
    // A soft pull under a few uneven snaps, all within the grazing cue.
    const { noise } = calls(samples, rate, random, at, 1.09)
    const start = .009 + .019 * random()
    noise(0, .145, 790, .95, .102, start, 'bandpass', 470)
    const accent = random() < .5 ? 1 : 2
    noise(start + .023, .094, 440 + 260 * random(), 1.4, .115, .008)
    for (let i = 0; i < 4; i++) {
      const t = start + i * .021 + .017 * random()
      const snap = i === accent, gain = snap ? .27 : .054 + .059 * random()
      noise(t, snap ? .017 : .047, 1250 + 2850 * random(), 1.1, gain, snap ? .001 : .002 + .006 * random())
    }
  },
  'pony-nicker'(samples, rate, random, at, vary, { pitch }) {
    const offset = Math.round(at * rate), duration = .69 + .15 * random()
    const base = (85 + 10 * random()) * pitch, beats = 5 + 2 * random()
    const throat = new Filter(rate, 'bandpass', 470 * pitch, 1.1)
    const breath = new Filter(rate, 'bandpass', 980 * pitch, .85)
    let phase = 0
    for (let i = 0; i < Math.round(duration * rate); i++) {
      const t = i / rate, u = t / duration
      // Keep the vocal folds moving through the softer parts of one greeting.
      const beat = TAU * beats * u * (1.18 - .18 * u)
      const pulse = .23 + .77 * (.5 - .5 * Math.cos(beat)) ** 4
      const hz = base * (1 + .11 * Math.sin(TAU * u) - .13 * u + .035 * Math.sin(beat))
      phase += TAU * hz / rate
      const air = random() * 2 - 1
      const voice = Math.sin(phase) + .42 * Math.sin(2 * phase) + .21 * Math.sin(3 * phase)
      const pressure = smooth(t / .055) * smooth((1 - u) / .31)
      const hum = .029 * smooth((1 - u) / .44) * voice
      samples[offset + i] += pressure * pulse * (hum + .065 * throat.step(air) + .047 * breath.step(air))
    }
  },
  'pony-whinny'(samples, rate, random, at, vary, { pitch }) {
    // A whistle rises first. A lower, independently voiced call joins it and
    // breaks into pulses as the whistle dies away. See the references in PROVENANCE.md.
    const offset = Math.round(at * rate), crest = .25 + random() * .08
    const high = pitch * (1980 + 160 * random()), low = pitch * (410 + 55 * random())
    const speed = 5.5 + 1.6 * random(), air = new Filter(rate, 'bandpass', 2400 * pitch, 1)
    let whistle = 0, throat = 0
    for (let i = 0; i < Math.round(1.1 * rate); i++) {
      const t = i / rate, rise = smooth(t / crest), fall = smooth((t - crest) / .77)
      const beat = Math.sin(TAU * (speed * t - .85 * t * t))
      const flutter = Math.sin(TAU * 32 * t + 2 * beat)
      const rasp = air.step(random() * 2 - 1)
      whistle += TAU * high / rate * (.72 + .28 * rise - .16 * fall + .026 * beat + .009 * flutter)
      throat += TAU * low / rate * (.63 + .43 * rise - .48 * fall + .09 * beat + .05 * rasp)
      const top = Math.sin(whistle) + .82 * Math.sin(2 * whistle)
      const body = Math.sin(throat) + .8 * Math.sin(2 * throat) + .48 * Math.sin(3 * throat)
      const squeal = top * smooth(t / .16) * smooth((.92 - t) / .24)
      const neigh = body * smooth((t - .13) / .24) * smooth((1.07 - t) / .18)
      const attack = smooth(1 - Math.abs(t - crest) / .027)
      const pulse = .57 + .36 * beat + 1.94 * attack
      const breath = rasp * (.13 + .45 * fall) * smooth(t / .04) * smooth((1.08 - t) / .16)
      samples[offset + i] += .018 * (pulse * (squeal + .5 * neigh) + breath)
    }
  },
  /** A soft sole on a wooden floor: the heel, then the toe. */
  step(samples, rate, random, at, vary, { surface }) {
    if (surface !== 'boards') return contact(samples, rate, random, at, ground[surface])
    const boards = 105 * vary()
    for (const [delay, level] of [[0, 1], [.065 + random() * .025, .45]]) {
      knock(samples, rate, random, at + delay, 320 * vary(), .02, .5 * level)
      ring(samples, rate, at + delay, boards, .028, .16 * level, .003)
      ring(samples, rate, at + delay, 480 * vary(), .01, .04 * level, .002)
    }
  },
  /** A glass set down on a cardboard coaster, its ring damped at once. */
  glass(samples, rate, random, at, vary) {
    knock(samples, rate, random, at, 900 * vary(), .006, .35)
    ring(samples, rate, at, 230 * vary(), .018, .2, .0015)
    ring(samples, rate, at, 1750 * vary(), .006, .05, .0008)
  },
  /** A can or a bottle set down: lower and duller. */
  vessel(samples, rate, random, at, vary) {
    // The coaster damps the base almost immediately. Keep the low body note
    // and let a slightly tilted base settle on the opposite edge.
    const tilt = random()
    knock(samples, rate, random, at, 2200 + 800 * tilt, .007, .38)
    const body = 175 * vary(), lip = (900 + 490 * tilt) * vary()
    ring(samples, rate, at, body, .021, .125, .0015)
    ring(samples, rate, at, body * 2.64, .014, .135, .0006)
    ring(samples, rate, at, lip, .009, .098, .0004)
    if (tilt > .35) {
      const touch = at + .013 + .034 * tilt
      knock(samples, rate, seeded(Math.floor(lip * 1e5)), touch, 2100, .005, .32 * tilt)
      ring(samples, rate, touch, body * 2.64, .01, .115 * tilt, .0006)
    }
  },
  /** A tap's lever as it reaches its stop: a wooden handle heard through the metal. */
  'lever-open'(samples, rate, random, at) {
    leverStop(samples, rate, random, at, false)
  },
  /** The lever back at rest, a little harder, with a small rebound. */
  'lever-close'(samples, rate, random, at) {
    leverStop(samples, rate, random, at, true)
  },
  /** A crown cap levered off: the gas, and the cap against the opener. */
  'cap-pop'(samples, rate, random, at, vary) {
    // Keep the shared sheet's 80 ms of air and the same knock draws.
    // The opener takes the cap away, damping its ring almost at once.
    const air = vary(), release = seeded(Math.floor(air * 1e8))
    puff(samples, rate, random, at, 5100 * air, .91, .011 + .006 * release(), .365, .08)
    const pop = at + .005 + .016 * release()
    knock(samples, rate, random, pop, 3300 * vary(), .0025, .36)
    ring(samples, rate, pop, 4620 * vary(), .012, .089, .0005)
    ring(samples, rate, pop, 1720 * vary(), .008, .048, .0005)
    glug(samples, rate, pop, 520 + 300 * release(), .06 + .12 * release(), .015)
    puff(samples, rate, release, pop, 5800, 1, .029 + .013 * release(), .09 + .085 * release(), .18)
  },
  /** A can opened: the lid cracks, and the gas dies away. */
  'tab-hiss'(samples, rate, random, at, vary) {
    // The seal gives first. The tab reaches the top of its travel about
    // 120 ms later in the bar, then the finger presses it back down.
    const metal = vary()
    knock(samples, rate, random, at, 2900 * metal, .002, .26)
    const lift = vary(), snap = at + .13 + .32 * (lift - 1)
    ring(samples, rate, at, 3600 * metal, .007, .045, .0003)
    puff(samples, rate, random, at + .002, 4900 * vary(), 1.05, .055, .575, .26)
    // Keep extra impacts independent of the following shots in a sheet.
    const noise = seeded(Math.floor(metal * 1e8))
    knock(samples, rate, noise, snap, 6800 * metal, .006, .54)
    ring(samples, rate, snap, 1780 * metal, .008, .076, .0002)
    ring(samples, rate, snap, 4120 * metal, .006, .086, .0002)
    const seat = snap + .06 + .052 * noise()
    knock(samples, rate, noise, seat, 4900 * metal, .002, .25)
    ring(samples, rate, seat, 2360 * metal, .005, .045)
  },
  /** A sprung seat that takes somebody's weight: the stuffing, and a few slow ticks of its frame. */
  creak(samples, rate, random, at, vary) {
    knock(samples, rate, random, at, 260 * vary(), .035, .85)
    const wood = 210 * vary()
    for (let tick = 0, on = .03; tick < 5; tick++, on += .022 + .012 * tick) {
      ring(samples, rate, at + on, wood * (1 + .06 * tick), .016, .12 * (1 - .13 * tick), .002)
      ring(samples, rate, at + on, 2.7 * wood * (1 + .05 * tick), .007, .03, .001)
    }
  },
  /** The street door: the latch, a breath of the street, and the door shut again. */
  door(samples, rate, random, at, vary, { cue, travelSeconds }) {
    if (cue !== 'street') return insideDoor(samples, rate, random, at, cue, travelSeconds)
    knock(samples, rate, random, at, 1100 * vary(), .006, .5)
    ring(samples, rate, at, 540 * vary(), .016, .13, .001)
    const street = new Filter(rate, 'lowpass', 520 * vary(), .6), from = Math.round(at * rate)
    for (let i = 0; i < .95 * rate; i++) {
      const t = i / rate
      samples[from + i] += .2 * street.step(random() * 2 - 1) * smooth(t / .25) * smooth((.95 - t) / .45)
    }
    knock(samples, rate, random, at + doorShut, 240 * vary(), .03, .5)
    ring(samples, rate, at + doorShut, 88 * vary(), .045, .16, .003)
  },
  /** A fridge opened: its seal lets go, and the bottles rattle as the door swings. */
  'fridge-open'(samples, rate, random, at, vary) {
    const free = .075 + random() * .02
    suck(samples, rate, random, at, free + .02, .34)
    ring(samples, rate, at + free, 125 * vary(), .022, .13, .003)
    knock(samples, rate, random, at + free, 1300 * vary(), .012, .25)
    rattle(samples, rate, random, at + free + .02, .31, 5, .042)
  },
  /** A fridge shut: a muffled thump on its rubber, and the bottles behind it. */
  'fridge-shut'(samples, rate, random, at, vary) {
    const stopPitch = vary()
    knock(samples, rate, random, at, 390 * stopPitch, .03, .42)
    // A brief frame contact rides on top of the rubber stop.
    knock(samples, rate, seeded(Math.floor(stopPitch * 1e5)), at, 2900, .005, .3)
    ring(samples, rate, at, 89 * vary(), .038, .17, .004)
    ring(samples, rate, at, 190 * vary(), .02, .08, .003)
    rattle(samples, rate, random, at + .01, .265, 5, .038)
  },
  /** A full bottle lifted off its shelf, against its neighbour on the way. */
  'lift-bottle'(samples, rate, random, at, vary) {
    // Keep two knocks on the sheet's random stream even when the grip stops a rebound.
    const grip = random(), delay = .019 + .07 * grip, decay = .039 - .021 * grip
    for (const [time, level] of [[at, 1], [at + delay, grip < .65 ? .55 - .5 * grip : 0]]) {
      const note = 1840 * vary()
      knock(samples, rate, random, time, 6800, .004, .28 * level)
      if (!level) continue
      // The hand damps the upper partials of the lifted bottle more than the neighbour's.
      ring(samples, rate, time, note, decay, (.053 + .041 * grip) * level, .0004)
      ring(samples, rate, time, note * 1.53, decay * .84, .083 * level, .0004)
      ring(samples, rate, time, note * 1.86, decay * .69, .067 * level, .0005)
      ring(samples, rate, time, note * 2.89, decay * .58, (.105 - .058 * grip) * level, .0003)
    }
  },
  /** A full can lifted: thin metal, damped by what is in it. */
  'lift-can'(samples, rate, random, at, vary) {
    for (const [delay, level] of [[0, 1], [.045 + random() * .02, .4]]) {
      const hz = 1150 * vary()
      ring(samples, rate, at + delay, hz, .013, .12 * level, .0008)
      ring(samples, rate, at + delay, hz * 2.17, .009, .06 * level, .0008)
      knock(samples, rate, random, at + delay, 1500, .004, .22 * level)
    }
  },
  /** Two full glasses that touch, each with a note of its own. */
  clink(samples, rate, random, at, vary) {
    const gap = .008 + .06 * random()
    glassContact(samples, rate, at, 2220 * vary(), .048, 1)
    glassContact(samples, rate, at + gap, 2340 * vary(), .038, .78)
  },
  /** A stopper out of a decanter or back in: cork on glass, and the neck's hollow note. */
  stopper(samples, rate, random, at, vary) {
    const free = .05 + .02 * random(), slip = seeded(Math.floor(free * 1e9))
    // Keep the continuous rub and contact on the sheet stream so later shots retain their seeds.
    puff(samples, rate, random, at, 1500 * vary(), 6, .03, .065, free)
    const neck = 172 + 122 * slip()
    // The cork sticks, then slips in short strokes. Only the tight ones squeak.
    const grip = slip(), rub = 1200 + 800 * slip()
    for (let t = 0; t < free - .004; t += .007 + .013 * slip()) {
      const hz = rub * (.94 + .12 * slip()) * (1 + .26 * t / free)
      puff(samples, rate, slip, at + t, hz, 4, .005, .14 + .14 * grip, Math.min(.022, free - t))
      ring(samples, rate, at + t, hz, .005, .125 * grip * grip)
    }
    // A dull contact, then the hollow note of the air above the liquid.
    knock(samples, rate, random, at + free, 1850 * vary(), .005, .25)
    ring(samples, rate, at + free, neck, .018, .171, .0018)
    ring(samples, rate, at + free, neck * 2.08 * vary(), .008, .064, .0005)
  },
  /** A lump of ice on the bottom of a glass, and its small bounce. */
  ice(samples, rate, random, at, vary) {
    const bounce = .03 + .055 * random()
    for (const [delay, level] of [[0, 1], [bounce, .56]]) {
      const note = 2730 * vary()
      knock(samples, rate, random, at + delay, 920 * vary(), .004, 1.12 * level)
      const chip = seeded(Math.floor(note * 1e6))
      knock(samples, rate, chip, at + .009 + chip() * .012 + delay, 6300, .003, .52 * level)
      glassContact(samples, rate, at + delay, note, .017 * level, .64 * level)
    }
  },
  /** A cork drawn: it creaks up the neck and comes with a round pop. */
  cork(samples, rate, random, at, vary) {
    const free = .045 + .012 * random()
    puff(samples, rate, random, at, 1100 * vary(), 5, .06, .105, free)
    // The pressure change starts low. The open neck rings on after it.
    ring(samples, rate, at + free, 310 * vary(), .004, .29, .0005)
    const neck = 940 * vary()
    ring(samples, rate, at + free + .002, neck, .018, .19, .002)
    ring(samples, rate, at + free, neck * .91, .004, .12, .0006)
    ring(samples, rate, at + free, neck * 2.13, .006, .068, .0007)
    knock(samples, rate, random, at + free, 3250 * vary(), .006, .41)
  },
  /** A sparkling wine opened with a hand held over the cork: a soft pop, and the gas after it. */
  sigh(samples, rate, random, at, vary) {
    const note = 148 * vary(), air = 3200 * vary()
    // Keep the first 20 ms on the sheet stream. The quieter escaping gas
    // has its own noise so its duration cannot shift the next shot.
    const leak = seeded(Math.floor(air * 1e5))
    ring(samples, rate, at + .01, note, .017, .114, .002)
    knock(samples, rate, leak, at + .009, 630, .012, .55)
    puff(samples, rate, random, at + .012, air, .8, .006, .19, .02)
    puff(samples, rate, leak, at + .022, air * .69, .72, .052 + .023 * leak(), .153, .42)
    knock(samples, rate, leak, at + .07 + .033 * leak(), 1400, .005, .145)
  },
  /** One stroke of a shaker: the ice against one end of the steel. */
  shake(samples, rate, random, at, vary) {
    for (let i = 0; i < 4; i++) {
      const offset = random(), late = at + .002 + .019 * i + .018 * offset
      const level = (.68 - .068 * i) * (.44 + .8 * offset)
      const contact = 2640 * vary()
      knock(samples, rate, random, late, contact, .004, .42 * level)
      const steel = 2800 * vary(), chips = seeded(Math.floor(steel * 1e5))
      ring(samples, rate, late, steel, .008, .076 * level, .0005)
      ring(samples, rate, late, steel * 1.48, .004, .048 * level, .0004)
      knock(samples, rate, chips, late + .019 * chips(), 7100, .002, .58 * level)
      puff(samples, rate, chips, late, 2700, .65, .019, .085 * level, .078)
    }
    puff(samples, rate, random, at, 1200 * vary(), .8, .009, .07, .012)
  },
  /** A spoon along the inside of a glass, past the ice. */
  spoon(samples, rate, random, at, vary) {
    const rim = 3600 * vary()
    ring(samples, rate, at + .004, rim, .024, .13, .0008)
    const next = .023 + .041 * random(), note = 2370 * vary()
    const scrape = seeded(Math.floor(note * 1e5))
    ring(samples, rate, at + next, note, .013, .063, .0007)
    ring(samples, rate, at + .006, rim * .77, .011, .065, .0004)
    knock(samples, rate, random, at + next, 1810 * vary(), .005, .42)
    puff(samples, rate, scrape, at + .009, 3700, .9, .034, .13, .11)
  },
  /** A small brass bell on a counter. Two near notes beat slowly against each other, as in a cast bell. */
  bell(samples, rate, random, at, vary, { note }) {
    knock(samples, rate, random, at, 3200, .002, .07)
    ring(samples, rate, at, note, .42, .095, .0008)
    ring(samples, rate, at, note * 1.0024, .36, .05, .0008)
    ring(samples, rate, at, note * 2.41, .15, .032, .0006)
    ring(samples, rate, at, note * 3.93, .05, .018, .0005)
  },
  /** One bark of a middle-sized dog: uneven pulses of the throat through a muzzle that opens and shuts. */
  woof(samples, rate, random, at, vary, { pitch }) {
    // Use the same three draws and pulse clock as the bar. The clock and
    // coffee machine that follow the dog in a sheet must keep their seeds.
    const edge = random(), voice = vary() * pitch, length = vary()
    const throat = new Filter(rate), mouth = new Filter(rate)
    const air = new Filter(rate, 'bandpass', 2050 + 950 * edge, 1.6)
    const start = Math.round(at * rate), attack = .038 + .015 * edge
    const shut = .129 + (length - .92) * .26
    let note = 0, levelChange = 1, phase = 0, jitter = 1, weight = 1
    for (let i = 0; i < .3 * rate; ++i) {
      const t = i / rate / length
      const open = smooth(t / attack) * smooth((shut - t) / .068)
      if (i % 24 === 0) {
        throat.set('bandpass', voice * (365 + (215 + 165 * edge) * open), 4.5)
        mouth.set('bandpass', voice * (830 + (425 + 255 * edge) * open), 3)
      }
      const hz = voice * (185 + 225 * smooth(t / .029) * smooth((.145 - t) / .117))
      phase += hz * jitter / rate
      if (phase >= 1) {
        phase--
        jitter = .86 + .28 * random()
        weight = .38 + random() * .62
      }
      const pulse = weight * Math.exp(-phase * 11) * smooth((shut - t) / .063)
      const breath = (random() - .5) * (.31 + .28 * edge + .22 * (1 - open))
      const x = pulse + breath
      // A voiced rise over the rough onset. Some calls close on the
      // lower note, some keep a bright ring almost to the end.
      const rise = smooth(t / (attack * 1.8)) * smooth((shut - t) / (.028 + .06 * edge))
      note += TAU * voice * (320 + 80 * open + (120 + 168 * edge) * rise) * (1 + .85 * (jitter - 1)) / rate
      levelChange += .05 * (weight - levelChange)
      const ring = Math.sin(note) + rise * (.35 + edge) * Math.sin(2 * note) + .21 * open * Math.sin(3 * note)
      const bark = .84 * throat.step(x) + (.18 + .12 * edge) * mouth.step(x) + .1 * air.step(breath)
        + (.05 + .025 * (1 - edge)) * ring * (.42 + .7 * levelChange)
      const level = smooth(t / attack) * smooth((shut + .018 - t) / (.059 + .043 * edge))
      samples[start + i] += .99 * bark * level
    }
  },
  /** One tick of a small clock. */
  tick(samples, rate, random, at, vary) {
    ring(samples, rate, at, 1730 * vary(), .006, .22, .001)
    ring(samples, rate, at + .005, 2840 * vary(), .004, .12, .001)
  },
  /** A coffee grinder: the growl of the burrs under the crackle of the beans, thinner as they run out. */
  grind(samples, rate, random, at, vary, { seconds }) {
    const burr = new Filter(rate, 'bandpass', 1950, .7), body = new Filter(rate, 'lowpass', 420, .8)
    const casing = new Filter(rate, 'bandpass', 825, 5)
    let bean = 0, phase = 0
    machine(samples, rate, at, seconds, .03, (t, s) => {
      if (random() < 130 * (1 - .6 * s) / rate) bean = .5 + random()
      bean *= 1 - 260 / rate
      const noise = random() * 2 - 1
      // The burrs slow under load and spin down after the last few beans.
      const speed = (.65 + .35 * smooth(t / .105)) * (.56 + .44 * smooth((seconds - t) / .16))
      phase += TAU * (222 + 13 * s - 5 * bean) * speed / rate
      const motor = .021 * Math.sin(phase) + .014 * Math.sin(3 * phase) + .009 * Math.sin(5 * phase)
      const grit = burr.step(noise * (.19 + .46 * bean))
      return motor + .13 * body.step(noise) + .205 * casing.step(noise) + .37 * grit
    })
  },
  /** An espresso machine: the hum of its pump, and thin streams into a cup, duller as it fills. */
  espresso(samples, rate, random, at, vary, { seconds }) {
    const trickle = new Filter(rate, 'bandpass', 2300, .9), hum = new Filter(rate, 'lowpass', 260, .7)
    const frame = new Filter(rate, 'bandpass', 1150, 7)
    let drop = 0
    machine(samples, rate, at, seconds, .04, (t, s) => {
      if (random() < 45 / rate) drop = .4 + .6 * random()
      drop *= 1 - 90 / rate
      const noise = random() * 2 - 1, run = smooth((s - .06) / .15)
      const phase = TAU * 100 * t, stroke = Math.sin(phase)
      const pump = .029 * stroke + .02 * Math.sin(2 * phase) + .015 * Math.sin(4 * phase) + .009 * Math.sin(6 * phase)
      const vibration = frame.step(noise) * (.18 + .115 * stroke)
      return pump + vibration + .16 * hum.step(noise) + run * (1 - .45 * s) * trickle.step(noise * (.048 + .125 * drop))
    })
  },
  /** Milk steamed: the wand tears at it, then sinks into it, and the hiss gives way to a low rumble. */
  'milk-steam'(samples, rate, random, at, vary, { seconds }) {
    const hiss = new Filter(rate, 'bandpass', 2650, 1.9), roll = new Filter(rate, 'bandpass', 930, 2.8)
    let next = 0, air = 0, fade = 0, flow = 0, phase = 0
    machine(samples, rate, at, seconds, .035, (t, s) => {
      const noise = random() * 2 - 1
      // Draw in air in short bursts until the tip sinks below the surface.
      if (t >= next) {
        next = t + .155 + .116 * noise + .23 * s
        air = (.37 + .105 * noise) * (1 - .78 * smooth((s - .35) / .55))
        fade = Math.exp(-1 / (rate * (.076 + .025 * noise)))
      }
      air *= fade
      flow += (air - flow) / (.012 * rate)
      phase += TAU * (1060 - 480 * flow + 175 * s) / rate
      const whistle = Math.sin(phase) * flow * .108
      return whistle + hiss.step(noise) * (.019 + flow) + roll.step(noise) * (.045 + .061 * s + .22 * flow)
    })
  }
}


// Using 28 ms of noise per strike keeps later cues in a shared sheet on the same seed.
function leverStop(samples, rate, random, at, closing) {
  const size = Math.round(.028 * rate)
  for (const [delay, level] of closing ? [[0, 1], [.036, .48]] : [[0, 1]]) {
    const start = at + delay, offset = Math.round(start * rate)
    const metal = new Filter(rate, 'bandpass', closing ? 940 : 1620, 4)
    const wood = new Filter(rate, 'lowpass', 530, 1)
    const first = random()
    for (let i = 0; i < size; i++) {
      const t = i / rate, x = 2 * (i ? random() : first) - 1
      const contact = (closing ? 1.36 : 1.15) * metal.step(x) + .48 * wood.step(x) + .18 * x
      samples[offset + i] += level * contact * smooth(t / .0015) * Math.exp(-t / .018) * smooth((.028 - t) / .006)
    }
    // A quieter contact as the handle settles against the stop.
    const settle = seeded(first * 0x100000000)
    knock(samples, rate, settle, start + .025 + .015 * settle(), 2100, .008, .35 * level)
    ring(samples, rate, start, closing ? 265 : 235, .016, .083 * level, .001)
    ring(samples, rate, start, closing ? 1450 : 745, .012, .12 * level)
  }
}

import { sounds, soundRecipe, soundSteps } from '../src/sounds.js'
import { decimal, language, t } from './words.js'

// Keep the stable recipe key as the fallback for a newly installed generator.
const names = {
  pour: 'Häll upp', fizz: 'Kolsyra', rinse: 'Skölj glas', murmur: 'Sorl', glasses: 'Glasklirr',
  weather: 'Väder', step: 'Fotsteg', glass: 'Glas', vessel: 'Burk eller flaska', 'lever-open': 'Öppna kran',
  'lever-close': 'Stäng kran', 'cap-pop': 'Kapsyl', 'tab-hiss': 'Öppna burk', creak: 'Knarr', door: 'Dörr',
  street: 'Gatuentré', 'swing-open': 'Öppna dörr', 'swing-shut': 'Stäng dörr', slide: 'Skjutdörr', wardrobe: 'Garderob',
  'cupboard-open': 'Öppna skåp', 'cupboard-shut': 'Stäng skåp', travelSeconds: 'Rörelsetid i sekunder',
  'fridge-open': 'Öppna kyl', 'fridge-shut': 'Stäng kyl', 'lift-bottle': 'Lyft flaska', 'lift-can': 'Lyft burk',
  clink: 'Skål', stopper: 'Propp', ice: 'Is', cork: 'Kork', sigh: 'Öppna bubbel', shake: 'Skaka', spoon: 'Sked',
  bell: 'Klocka', woof: 'Hundskall', tick: 'Tick', grind: 'Kaffekvarn', espresso: 'Espresso', 'milk-steam': 'Skumma mjölk',
  kitchen: 'Köksmaskin', appliance: 'Maskin', dishwasher: 'Diskmaskin', hob: 'Induktionshäll', hood: 'Köksfläkt',
  microwave: 'Mikrovågsugn', toaster: 'Brödrost', brew: 'Bryggkaffe', 'kitchen-cue': 'Köksljud', cue: 'Händelse',
  'toaster-down': 'Tryck ned brödet', 'toaster-pop': 'Brödet hoppar upp', 'microwave-ding': 'Mikron är klar',
  'microwave-open': 'Öppna mikron', 'microwave-shut': 'Stäng mikron', 'oven-open': 'Öppna ugnen', 'oven-shut': 'Stäng ugnen',
  'fridge-beep': 'Kyllarm', 'fryer-beep': 'Varmluftsfritösen är klar',
  setting: 'Omgivning', window: 'Fönster', pavement: 'Stenläggning', roof: 'Tak', metal: 'Plåt', branches: 'Kala grenar',
  bird: 'Fågel', call: 'Läte', blackbird: 'Koltrast', greatTit: 'Talgoxe', chaffinch: 'Bofink', robin: 'Rödhake',
  'gull-call': 'Mås ropar', 'gull-laugh': 'Mås skrattar', 'gull-alarm': 'Mås varnar',
  jackdaw: 'Kaja', crow: 'Kråka', magpie: 'Skata',
  'duck-call': 'And kvackar', 'duck-wings': 'Andens vingslag', female: 'Hona', male: 'Hane', water: 'Vatten',
  'cat-meow': 'Katt jamar', 'cat-purr': 'Katt spinner', 'cat-hiss': 'Katt fräser', 'cat-chatter': 'Katt klapprar',
  voice: 'Röst', ordinary: 'Vanlig', kitten: 'Kattunge', rasp: 'Hes', trill: 'Drill',
  'pony-snort': 'Ponny frustar', 'pony-whinny': 'Ponny gnäggar', 'pony-nicker': 'Ponny hälsar',
  'pony-step': 'Hovslag', 'pony-shuffle': 'Ponny trampar', 'pony-tear': 'Ponny betar',
  tap: 'Kran', can: 'Burk', bottle: 'Flaska', measure: 'Mått', boards: 'Golvbrädor', wood: 'Trä', hard: 'Hårt underlag',
  grass: 'Gräs', gravel: 'Grus', snow: 'Snö', snowCold: 'Kall snö', wet: 'Våt mark', stair: 'Trappa', leaves: 'Löv',
  'sabre-on': 'Ljussabel tänds', 'sabre-off': 'Ljussabel släcks', 'sabre-swing': 'Ljussabel svingas',
  'sabre-hum': 'Ljussabel surrar', 'sabre-sizzle': 'Ljussabel fräser', 'blaster-shot': 'Skumpil skjuts',
  'blaster-magazine': 'Magasin', move: 'Rörelse', in: 'In', out: 'Ut', drop: 'Tappas', 'ball-bounce': 'Boll studsar',
  'net-swish': 'Boll i nät', billiard: 'Biljard', contact: 'Träff', tip: 'Köspets', ball: 'Boll', rail: 'Vall', pocket: 'Hål',
  'toy-squeak': 'Pipleksak', 'toy-plush': 'Gosedjur', speed: 'Fart', force: 'Kraft',
  'water-run': 'Rinnande vatten', flow: 'Flöde', shower: 'Dusch', 'hand-wash': 'Tvätta händer', 'towel-rub': 'Torka med handduk',
  flush: 'Spola toalett', splash: 'Plask', 'swim-stroke': 'Simtag', under: 'Under ytan', bubbles: 'Bubblor', count: 'Antal',
  heartbeat: 'Hjärtslag', strain: 'Ansträngning', gasp: 'Flämtning', 'last-breath': 'Sista luften', 'mussel-knock': 'Mussla knackas',
  crack: 'Spricker', gulp: 'Klunk',
  bite: 'Tugga', crunch: 'Krispighet', chop: 'Hacka', 'scoop-grounds': 'Kaffeskopa', 'pour-frozen': 'Häll fryst mat',
  shatter: 'Krossas', material: 'Material', china: 'Porslin', paper: 'Papper', rustle: 'Prassla', crumple: 'Knyckla', tape: 'Tejpa',
  crayon: 'Krita', cushion: 'Kudde', spray: 'Sprejburk', splat: 'Klafs', landing: 'Landning', dig: 'Gräva',
  'hedgehog-snuffle': 'Igelkott snusar', 'squirrel-chirp': 'Ekorre matas (spelsignal)',
  machine: 'Maskin', vacuum: 'Dammsugare', lift: 'Hiss', 'garage-door': 'Garageport', computer: 'Dator', 'electric-car': 'Elbil', 'jet-pack': 'Jetpack',
  fire: 'Eld', 'smoke-alarm': 'Brandvarnare', 'vacuum-slurp': 'Dammsugare slukar', 'lift-chime': 'Hissen plingar', direction: 'Riktning',
  up: 'Upp', down: 'Ned', passing: 'Passerar', 'fire-catch': 'Eld tar sig', 'fire-crackle': 'Eld knastrar', 'fuse-buzz': 'Propp surrar',
  'fuse-blow': 'Propp går', breaker: 'Huvudbrytare', firework: 'Fyrverkeri', stage: 'Skede', launch: 'Skjuts upp', bang: 'Smäll', crackle: 'Sprakar',
  thunder: 'Åska', near: 'Närhet',
  seconds: 'Sekunder', amount: 'Mängd', people: 'Personer', laughter: 'Skratt', rain: 'Regn', wind: 'Vind',
  surface: 'Underlag', note: 'Ton', pitch: 'Tonhöjd', true: 'Ja', false: 'Nej'
}
// Categories only affect browsing. Recipes and exported files keep their stable keys.
export const effectCategories = {
  Animals: ['bird', 'woof', 'duck-call', 'duck-wings', 'cat-meow', 'cat-purr', 'cat-chatter', 'cat-hiss',
    'pony-snort', 'pony-nicker', 'pony-whinny', 'pony-step', 'pony-shuffle', 'pony-tear', 'hedgehog-snuffle', 'squirrel-chirp'],
  'Drinks & glasses': ['pour', 'fizz', 'rinse', 'glasses', 'glass', 'vessel', 'lever-open', 'lever-close', 'cap-pop',
    'tab-hiss', 'lift-bottle', 'lift-can', 'clink', 'stopper', 'ice', 'cork', 'sigh', 'shake', 'spoon'],
  Kitchen: ['fridge-open', 'fridge-shut', 'kitchen', 'brew', 'kitchen-cue', 'chop', 'scoop-grounds', 'pour-frozen',
    'grind', 'espresso', 'milk-steam'],
  People: ['murmur', 'step', 'heartbeat', 'gasp', 'last-breath', 'gulp', 'bite', 'landing'],
  Toys: ['sabre-on', 'sabre-off', 'sabre-swing', 'sabre-sizzle', 'sabre-hum', 'blaster-shot', 'blaster-magazine',
    'ball-bounce', 'net-swish', 'billiard', 'toy-squeak', 'toy-plush'],
  Interior: ['creak', 'door', 'bell', 'tick', 'shatter', 'paper', 'crayon', 'cushion', 'spray', 'splat',
    'fire', 'fire-catch', 'fire-crackle'],
  'Water & washing': ['water-run', 'hand-wash', 'towel-rub', 'flush', 'splash', 'swim-stroke', 'bubbles', 'mussel-knock'],
  'Weather & outdoors': ['weather', 'thunder', 'dig', 'firework'],
  'Machines & electricity': ['machine', 'smoke-alarm', 'vacuum-slurp', 'lift-chime', 'fuse-buzz', 'fuse-blow', 'breaker']
}

function label(key) {
  if (language === 'sv' && names[key]) return names[key]
  if (key === 'squirrel-chirp') return 'Squirrel feeding (game cue)'
  const text = String(key).replaceAll('-', ' ').replace(/([A-Z])/g, ' $1').toLowerCase()
  return text[0].toUpperCase() + text.slice(1)
}

export function effects($, listen, stop) {
  const selector = $('effect-kind'), seed = $('effect-seed'), fields = $('effect-fields')
  const plot = $('effect-plot'), info = $('effect-info')
  const kinds = Object.keys(sounds).sort((a, b) => label(a).localeCompare(label(b), language))
  const category = $('effect-category')
  const groups = Object.keys(effectCategories).sort((a, b) => t(a).localeCompare(t(b), language))
  category.replaceChildren(new Option(t('All'), ''), ...groups.map(key => new Option(t(key), key)))

  function filter() {
    const current = selector.value, group = effectCategories[category.value]
    const visible = group ? kinds.filter(key => group.includes(key)) : kinds
    selector.replaceChildren(...visible.map(key => new Option(label(key), key)))
    if (visible.includes(current)) selector.value = current
    else if (current) reset()
  }
  listen(category, 'change', filter)
  filter()
  selector.value = 'pour'
  seed.value = 1
  let options, pending, revision = 0

  function recipe() {
    return { kind: selector.value, options: { ...options }, seed: seed.valueAsNumber }
  }
  async function generate(version) {
    const { kind, options, seed } = recipe()
    let until = performance.now() + 6
    const steps = soundSteps(kind, options, seed, () => performance.now() >= until)
    for (;;) {
      const result = steps.next()
      if (result.done) {
        const { rate, channels, loop } = result.value
        const buffer = new AudioBuffer({ numberOfChannels: channels.length, length: channels[0].length, sampleRate: rate })
        channels.forEach((samples, i) => buffer.copyToChannel(samples, i))
        info.textContent = [decimal(+buffer.duration.toFixed(2)) + ' s', rate / 1000 + ' kHz', channels.length === 2 ? 'Stereo' : 'Mono'].join(' · ')
        const peaks = new Float32Array(200)
        for (const data of channels) for (let i = 0; i < data.length; i++) {
          const bin = Math.floor(i * peaks.length / data.length)
          peaks[bin] = Math.max(peaks[bin], Math.abs(data[i]))
        }
        const scale = 90 / Math.max(.001, ...peaks)
        plot.setAttribute('d', Array.from(peaks, (p, i) => {
          const h = Math.max(1, Math.round(p * scale))
          return 'M' + (i * 5 + 2) + ' ' + (100 - h) + 'v' + (2 * h)
        }).join(''))
        return { buffer, loop }
      }
      await new Promise(requestAnimationFrame)
      if (version !== revision) return
      until = performance.now() + 6
    }
  }
  function update() {
    if (selector.value === 'door') {
      const travel = fields.querySelector('#effect-travelSeconds')
      travel.parentElement.hidden = options.cue === 'street' || options.cue === 'cupboard-open'
    }
    stop()
    $('effect-title').textContent = label(selector.value)
    info.textContent = t('Preparing sound…')
    plot.removeAttribute('d')
    pending = generate(++revision).catch(() => { info.textContent = t('Could not prepare sound.') })
  }
  function reset() {
    const kind = selector.value
    options = soundRecipe(kind)
    fields.replaceChildren()
    for (const [key, spec] of Object.entries(sounds[kind].settings)) {
      const row = document.createElement('label')
      row.textContent = (key === 'water' && language === 'sv' ? 'Vattenplask' : label(key)) + (spec.unit === 'Hz' ? ' (Hz)' : '')
      const field = document.createElement(spec.choices ? 'select' : 'input')
      field.id = 'effect-' + key
      if (spec.choices) {
        for (const value of spec.choices) field.add(new Option(label(value), String(value)))
        field.value = options[key]
        field.onchange = () => { options[key] = spec.choices[field.selectedIndex]; update() }
      } else {
        const output = document.createElement('output')
        output.value = decimal(options[key])
        row.append(output)
        Object.assign(field, { type: 'range', min: spec.min, max: spec.max, step: spec.step ?? (spec.unit === 'Hz' ? 1 : .01), value: options[key] })
        field.oninput = () => { options[key] = field.valueAsNumber; output.value = decimal(options[key]); update() }
      }
      row.append(field)
      fields.append(row)
    }
    update()
  }
  listen(selector, 'change', reset)
  listen(seed, 'input', () => {
    if (!seed.validity.valid) { stop(); return }
    update()
  })
  listen(seed, 'change', () => { if (!seed.validity.valid) { seed.value = 1; update() } })
  return {
    reset, recipe, ready: () => pending,
    close() { revision++; fields.replaceChildren(); pending = null }
  }
}

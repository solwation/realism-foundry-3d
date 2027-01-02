import { validate } from './validate.js'
import { GLASS_SHAPES, rimOf } from '../src/glass.ts'
import { espressoPoints } from '../src/espresso.js'
import { bottleHeight, bottleRadius } from '../src/bottle.js'
import { shelfHeight } from '../src/storage.js'
import { banquetteSize } from '../src/furniture.js'
import { ownDrink } from '../src/drink.js'
import { ownGrass } from '../src/grass-parts.js'
import { ownWaterMonth } from '../src/water-plant-shapes.js'
import { childHeight } from '../src/people.js'

// Use the same values for the generator, controls and link. A nullable size
// can depend on another choice. Resolve it before sending the recipe.
export function settings(catalog, kind, options) {
  validate(catalog, kind, options)
  const defs = catalog.recipes[kind].parameters
  const values = Object.fromEntries(Object.keys(defs).sort().map(key =>
    [key, Object.hasOwn(options, key) ? options[key] : defs[key].default]))
  if (kind === 'glass' && options.height === undefined) values.height = (rimOf(GLASS_SHAPES[values.shape]) + 1) / 1000
  if (kind === 'espresso') values.groups = espressoPoints(options).groups.length
  if (kind === 'bottle') {
    values.height ??= bottleHeight(values.shape, values.closure)
    const { natural, min, max } = bottleRadius(values.shape, values.height, values.closure)
    values.radius ??= natural
    if (values.shape === 'square') values.depth ??= 2 * values.radius
    if (values.depth !== null && (values.shape !== 'square' || values.depth < 2 * min || values.depth > 2 * max)) throw RangeError('Check bottle depth')
    if (values.radius < min || values.radius > max) throw RangeError('Check radius for ' + values.shape + ' at this height')
  }
  if (kind === 'glassShelf' && values.height === null) values.height = shelfHeight(values.shelves)
  if (kind === 'coaster' && values.segments === null) values.segments = values.detail === 'low' ? 16 : 40
  if (kind === 'banquette') Object.assign(values, banquetteSize(options.bays, options.length))
  if (kind === 'drink') Object.assign(values, { ...ownDrink(values.glass, values.top), ...options })
  if (kind === 'grass') Object.assign(values, { ...ownGrass(values.type, values.season), ...options })
  if (kind === 'waterPlants') values.month = options.month ?? ownWaterMonth[values.season]
  if (kind === 'spoon' && values.style === 'bar' && options.length === undefined) values.length = .29
  if (kind === 'child' && values.height === null) values.height = childHeight(values.age)
  validate(catalog, kind, values)
  return values
}

// Keep option names in the payload. Check the units of those keys only,
// so a new optional control can take its default on older links.
function check(defs, options, code) {
  let sum = 2166136261
  const keys = Object.keys(options).sort().map(key => defs[key].unit)
  for (const c of JSON.stringify(keys) + code) sum = Math.imul(sum ^ c.charCodeAt(0), 16777619)
  return (sum >>> 0).toString(36)
}

const id = entry => entry.path.slice('examples/'.length, -'.glb'.length)
const limit = 4096

function encode(catalog, kind, options, entry) {
  const payload = [catalog.units, kind, entry ? id(entry) : null, options]
  const bytes = new TextEncoder().encode(JSON.stringify(payload))
  const code = btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
  const hash = '#model=1.' + code + '.' + check(catalog.recipes[kind].parameters, options, code)
  if (hash.length > limit) throw RangeError('Model link too long')
  return hash
}

export function modelHash(catalog, kind, options, entry = null) {
  const values = settings(catalog, kind, options)
  if (entry && (!catalog.saved.includes(entry) || entry.kind !== kind ||
    JSON.stringify(settings(catalog, kind, entry.options)) !== JSON.stringify(values))) throw Error('Preset mismatch')
  return encode(catalog, kind, values, entry)
}

export function readModel(catalog, hash) {
  if (hash.length > limit) throw RangeError('Model link too long')
  const match = /^#model=(\d+)\.([\w-]+)\.([a-z0-9]+)$/.exec(hash)
  if (!match || match[1] !== '1' || catalog.schemaVersion !== 1) throw Error('Unsupported model link')
  const binary = atob(match[2].replaceAll('-', '+').replaceAll('_', '/'))
  const data = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, c => c.charCodeAt(0))))
  if (!Array.isArray(data) || data.length !== 4) throw Error('Expected model data')
  const [units, kind, preset, options] = data
  if (units !== catalog.units || typeof kind !== 'string' || !Object.hasOwn(catalog.recipes, kind)) throw Error('Unknown recipe')
  const values = settings(catalog, kind, options)
  const entry = preset === null ? null : catalog.saved.find(item => id(item) === preset)
  if (entry === undefined || encode(catalog, kind, options, entry) !== hash) throw Error('Invalid model link')
  if (entry && (entry.kind !== kind || JSON.stringify(settings(catalog, kind, entry.options)) !== JSON.stringify(values))) throw Error('Preset mismatch')
  return { kind, options: values, entry }
}

// Every catalog recipe at its default, its example, each limit and each choice.
// A new recipe in catalog.json is covered without editing this file.
import catalog from '../catalog.json' with { type: 'json' }

export { catalog }
export const limitOf = (parameters, p) => p.maxRatioOfDiameter ? parameters.diameter.default * p.maxRatioOfDiameter : p.max
// Two colours stand for all.
export const choicesOf = p => p.type === 'finish' ? catalog.finishes : p.type === 'colour' ? (p.enum ? [...p.enum, '#14202c'] : ['#14202c', '#f4e8d0']) : p.enum

/** Deals everything it is handed out to several machines. '2/3' keeps every third thing, from the second on. */
export function dealer(part = '1/1') {
  const [mine, of] = part.split('/').map(Number)
  if (!(Number.isInteger(mine) && Number.isInteger(of) && mine >= 1 && mine <= of)) throw Error('Expected a part such as 2/3')
  let dealt = 0
  return items => items.filter(() => dealt++ % of === mine - 1)
}

// The people have more controls than everything else together, so each has a machine of its own.
const alone = ['human', 'child']
/** What one machine tries in the studio: whether it goes through the library, and which recipes it `takes`. Without a name that is everything. */
export function studioPart(name) {
  if (!name) return { library: true, takes: () => true }
  if (name === 'library') return { library: true, takes: () => false }
  if (name === 'recipes') return { library: false, takes: kind => !alone.includes(kind) }
  if (alone.includes(name)) return { library: false, takes: kind => kind === name }
  throw Error('Expected library, recipes or one of ' + alone.join(', '))
}

export function casesFor(kind) {
  const { parameters, example } = catalog.recipes[kind]
  const cases = [{ name: 'default', options: {} }, { name: 'example', options: example }]
  for (const [key, p] of Object.entries(parameters)) {
    // minWith and maxWith name the other options that a limit needs to fit. when names the choices that give the option something to do.
    // sameAsDefault names the choice that the default stands for at the other defaults.
    const wanted = Object.fromEntries(Object.entries(p.when ?? {}).map(([other, choices]) => [other, choices[0]]))
    // A text has samples instead of limits.
    const values = (p.samples ?? p.defaultRange ?? choicesOf(p))?.map(value => [value]) ?? [[p.min, p.minWith], [limitOf(parameters, p), p.maxWith]]
    for (const [value, extra] of p.nullable ? [...values, [null]] : values) {
      cases.push({ name: key + '=' + value, key, value, options: { ...wanted, ...extra, [key]: value }, isDefault: (value === p.default || value === p.sameAsDefault) && Object.entries(wanted).every(([other, choice]) => choice === parameters[other].default) })
    }
  }
  return cases
}

export function rejectedFor(kind) {
  const { parameters } = catalog.recipes[kind]
  const cases = [{ bogus: 1 }]
  for (const [key, p] of Object.entries(parameters)) {
    if (p.type === 'text') cases.push({ [key]: 'x'.repeat(p.max + 1) }, { [key]: 1 })
    else if (choicesOf(p)) cases.push({ [key]: 'no-such-choice' })
    else cases.push({ [key]: p.min - Math.max(1e-6, Math.abs(p.min) * .01) }, { [key]: limitOf(parameters, p) * 1.01 + 1e-6 }, { [key]: 'wide' })
    if (!p.nullable) cases.push({ [key]: null })
  }
  return cases
}

export function validate(catalog, kind, options) {
  if (!Object.hasOwn(catalog.recipes,kind) || !options || typeof options !== 'object' || Array.isArray(options)) throw Error('Expected recipe and options object')
  const {parameters} = catalog.recipes[kind]
  for (const [key,x] of Object.entries(options)) {
    if (!Object.hasOwn(parameters,key)) throw Error('Unknown option: '+key)
    const p = parameters[key]
    if (p.nullable && x === null) continue
    if (p.type === 'text') {
      if (typeof x !== 'string' || x.length > p.max) throw RangeError('Check '+key)
      continue
    }
    if (p.type === 'colour') {
      if (typeof x !== 'string' || (!/^#[0-9a-f]{6}$/i.test(x) && !p.enum?.includes(x))) throw RangeError('Check '+key+'. Expected "#rrggbb"' + (p.enum ? ' or named colour' : ''))
      continue
    }
    const choices = p.type === 'finish' ? catalog.finishes : p.enum
    const max = p.maxRatioOfDiameter ? (options.diameter ?? parameters.diameter.default)*p.maxRatioOfDiameter : p.max
    if (choices ? !choices.includes(x) : !Number.isFinite(x) || x<p.min || x>max || (p.integer && !Number.isInteger(x))) throw RangeError('Check '+key)
  }
}

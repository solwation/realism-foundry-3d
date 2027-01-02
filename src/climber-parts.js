// A climbing plant as plain numbers: stems that wind along given lines, and the leaves and flowers round them.
// Like tree-parts.js it needs no three.js, so a worker can grow it.
import { noise, random } from './noise.js'
import { barkPixels, twigPixels } from './tree-paint.js'
import { arrays, dressOf, leafSteps, picture, seasons } from './tree-parts.js'
import { clamp, climbers, lerp, smooth } from './tree-shape.js'
import { never } from './steps.js'

const { ceil, cos, floor, hypot, max, min, PI, round, sin, sqrt } = Math

/** `card` is how large a twig's card is beside the real twig and `fine` its leaves on it, so that a leaf keeps its size. `step` is the metres between rings of a stem and `bloom` the share of hanging clusters. */
export const climberLevels = {
  full: { card: 1, fine: 1, cover: 1.25, folds: 1, bloom: 1, step: .07, sides: 7, strands: 9, picture: 1024, bark: 512 },
  light: { card: 1.35, fine: .75, cover: 1, folds: 1, bloom: 1, step: .13, sides: 4, strands: 4, picture: 512, bark: 256 },
  far: { card: 1.45, fine: .7, cover: .8, folds: 1, bloom: .55, step: .32, sides: 3, strands: 1, picture: 256, bark: 128 },
  distant: { card: 1.5, fine: .7, cover: .6, folds: 1, bloom: .3, step: .9, sides: 3, strands: 1, picture: 256, bark: 128 }
}

const add = (a, b, k = 1) => [a[0] + b[0]*k, a[1] + b[1]*k, a[2] + b[2]*k], dot = (a, b) => a[0]*b[0] + a[1]*b[1] + a[2]*b[2]
const cross = (a, b) => [a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]], unit = a => { const l = hypot(...a) || 1; return [a[0]/l, a[1]/l, a[2]/l] }

/** What a climber can grow on by itself, as the lines it follows. A wall faces +Z. */
export const supports = {
  post: (h) => [[[0, 0, 0], [0, h, 0]]],
  pergola: (h, w) => [-1, 1].map(s => [[s*w/2, 0, 0], [s*w/2, h, 0], [s*.02, h, 0]]),
  wall: (h, w) => Array.from({ length: max(3, round(w/.55)) }, (_, i) => {
    const t = (i + .5)/max(3, round(w/.55))*2 - 1, top = h*(1 - .22*t*t - .1*(i % 2))
    return { face: [0, 0, 1], points: [[t*w*.08, 0, 0], [t*w*.2, h*.14, 0], [t*w*.38, h*.42, 0], [t*w*.46, top, 0]] }
  })
}

/** A line with places every few centimetres: where, which way, and two directions across it that do not twist. */
function walk(points, step) {
  const out = [], lengths = points.slice(1).map((p, i) => hypot(...add(p, points[i], -1))), whole = lengths.reduce((a, b) => a + b, 0), n = max(2, ceil(whole/step))
  const at = s => { let i = 0; while (i < lengths.length - 1 && s > lengths[i]) s -= lengths[i++]; return points[i].map((v, j) => lerp(v, points[i + 1][j], min(1, s/lengths[i]))) }
  let side
  for (let k = 0; k <= n; k++) {
    const s = whole*k/n, a = at(max(0, s - .06)), b = at(min(whole, s + .06)), way = unit(add(b, a, -1))
    side ??= unit(cross(way, Math.abs(way[1]) > .9 ? [1, 0, 0] : [0, 1, 0]))
    side = unit(add(side, way, -dot(side, way)))
    out.push({ s, p: at(s), way, side, up: cross(way, side) })
  }
  return { rows: out, whole }
}

function stem(out, line, sides, tangents) {
  const { P, N, U, C, I, T } = out, first = P.length/3
  let side, along = 0
  for (const [k, { p, r, dim }] of line.entries()) {
    const way = unit(add(line[min(line.length - 1, k + 1)].p, line[max(0, k - 1)].p, -1))
    side ??= unit(cross(way, Math.abs(way[1]) > .9 ? [1, 0, 0] : [0, 1, 0]))
    side = unit(add(side, way, -dot(side, way)))
    const up = cross(way, side)
    if (k) along += hypot(...add(p, line[k - 1].p, -1))
    for (let s = 0; s <= sides; s++) {
      const a = 2*PI*(s % sides)/sides, n = side.map((v, j) => v*cos(a) + up[j]*sin(a)), q = add(p, n, k === line.length - 1 ? 0 : r)
      P.push(q[0], max(0, q[1]), q[2]); N.push(...n); U.push(s/sides, along/.84); C.push(dim, dim*.97, dim*.93)
      if (tangents) T.push(...side.map((v, j) => up[j]*cos(a) - v*sin(a)), 1)
    }
    if (k) for (let s = 0; s < sides; s++) { const a = first + (k - 1)*(sides + 1) + s, b = a + sides + 1; I.push(a, a + 1, b, a + 1, b + 1, b) }
  }
}

/**
 * What `climber` is made of, named as in `treeParts`. `paths` are the lines to follow in metres, each a list of points from
 * the ground or { points, face } for one on a wall that looks along `face`. `thick` is half the thickness of what they run in.
 */
export function* climberParts({ species = 'ivy', season = 'summer', support = 'pergola', height = 2.4, width = 2.4, spread = 1, growth = 1, seed = 1, detail = 'full', paths, thick = .06, pictures: painted = true } = {}, spent = never) {
  for (const [name, value, known] of [['species', species, climbers], ['season', season, seasons], ['support', support, supports], ['detail', detail, climberLevels]]) if (!Object.hasOwn(known, value)) throw RangeError(`Unknown ${name}: ${value}`)
  for (const [name, value, low, high] of [['height', height, .5, 12], ['width', width, .5, 12], ['spread', spread, .5, 2], ['growth', growth, .1, 1], ['thick', thick, 0, .5], ['seed', seed, 0, 9999]]) if (!(value >= low && value <= high)) throw RangeError(`${name} must be from ${low} to ${high}`)
  if (!Number.isInteger(seed)) throw RangeError('seed must be a whole number')
  const lines = (paths ?? supports[support](height, width)).map(p => Array.isArray(p) ? { points: p } : p)
  if (!lines.length || lines.some(l => !(l.points?.length > 1) || l.points.flat().some(v => !Number.isFinite(v)) || l.points.some((p, i) => i && !hypot(...add(p, l.points[i - 1], -1))))) throw RangeError('paths must be lines of two or more different points')
  const level = climberLevels[detail], kind = climbers[species], dress = dressOf(species, season), wood = { P: [], N: [], U: [], C: [], I: [], T: level.bark > 128 ? [] : null }, sprays = [], skeleton = []
  const size = kind.twig*level.card*dress.size, reach = kind.reach*spread, full = detail === 'full'

  for (const [l, { points, face }] of lines.entries()) {
    const next = random(seed*7919 + l*613 + 3), { rows, whole } = walk(points, level.step), long = whole*growth*(growth < 1 ? .85 + .3*next() : 1), fade = min(.5, long*.3), wall = face && unit(face)
    // Stems wind round a post, each in its own way, and wander over a wall.
    for (let k = 0; k < min(kind.strands, level.strands); k++) {
      const turn = 2*PI*(k/kind.strands + next()*.2), pitch = (1.05 + .5*next())*(k % 2 ? 1.25 : 1), end = long*(k ? .72 + .28*next() : 1), thickest = kind.girth*(k ? .45 + .35*next() : 1)*sqrt(clamp(long/3, .3, 1.4)), line = []
      for (const { s, p, way, side, up } of rows) {
        if (s > end) break
        const r = lerp(thickest, .004, (s/end)**.7), a = turn + 2*PI*s/pitch, bend = .5*noise(s*1.1 + l*9, k*3.7, seed)
        const out = wall ?? side.map((v, j) => v*cos(a) + up[j]*sin(a)), across = wall ? cross(wall, way) : [0, 0, 0]
        const q = add(add(p, out, wall ? r*.8 : thick + r*.7 + .012*(1 + bend)), across, .4*reach*bend*smooth(0, .4, s) + (k - 1)*.03)
        line.push({ p: q, r: r*(s < .12 && p[1] < .15 ? 1.35 - 3*s : 1), dim: lerp(.95, .62, smooth(.2, 1, s)) })
      }
      if (line.length < 2) continue
      if (wood.T || !k) stem(wood, line, level.sides, wood.T)
      for (let i = 1; i < line.length; i++) skeleton.push({ from: line[i - 1].p, to: line[i].p, r0: line[i - 1].r, r1: line[i].r, trunk: !k })
    }
    if (spent()) yield

    // Twigs with leaves, closer where the plant is old. Gaps are the same at every level.
    const around = wall ? 2.3*reach : 2*PI*(thick + reach*.62), count = ceil(long*around*kind.cover*level.cover*dress.share/(kind.twig*level.card)**2), at = s => rows[min(rows.length - 1, round(s/whole*(rows.length - 1)))]
    const leaf = random(seed*104729 + l*389 + 7)
    for (let i = 0; i < count; i++) {
      const s = long*(i + leaf())/count, { way, side, up, s: on } = at(s), p = add(at(s).p, way, s - on), flat = 1 - Math.abs(way[1])
      const a = 2*PI*leaf(), dense = .5 + 1.1*noise(s*1.5 + l*5, seed*3.1, 2), young = smooth(long, long - fade, s), low = s < .3 && p[1] < .3 ? .5 : 1, u = sqrt(leaf()), roll = leaf(), hue = leaf(), w = leaf(), v = leaf()
      let out = wall ?? side.map((c, j) => c*cos(a) + up[j]*sin(a))
      // On a beam most of it lies on top and at the sides.
      if (roll > clamp(.62 + dense*.7)*(.45 + .55*young)*low || !wall && v > 1 - flat*.55*clamp(.3 - out[1])) continue
      const bulk = reach*(.55 + .45*young)*(.75 + .5*clamp(dense)), q = wall ? add(add(p, cross(wall, way), (w*2 - 1)*reach*1.15), wall, .03 + .3*bulk*u) : add(p, out, thick + bulk*u*.8)
      // They grow outwards and along, and their weight turns them down.
      const away = wall ? .25 : lerp(.42, .7, flat), loose = wall ? .7 : lerp(.55, .9, flat)
      let along = unit([out[0]*away + way[0]*(w*1.6 - .6) + loose*(v - .5), out[1]*.5 + way[1]*(w*1.1 - .5) - kind.hang*lerp(1.35, 1, flat) - .3*flat*(1 - max(0, out[1])), out[2]*away + way[2]*(w*1.6 - .6) + loose*(hue - .5)])
      // On a wall they lie closer to it.
      if (wall) along = unit(add(along, wall, -.5*dot(along, wall)))
      let look = unit(add(add(out, [0, 1, 0], lerp(.15, .45, flat)), [v - .5, 0, roll - .5], .7))
      look = unit(add(look, along, -dot(look, along)))
      // A large card starts further in, so that every level has the same outline.
      sprays.push({ at: add(q, along, -size*.42), along, face: look, out: unit(add(out, [0, .35, 0])), size: .78 + .4*w, deep: clamp(.85 - u)*.9, high: .35 + .65*clamp(.5 + .5*out[1] + .3*(1 - flat)), cell: floor(3*hue), hue: leaf(), fresh: max(smooth(.3, 1, (1 - young)*(.6 + .6*u)), u > .8 && v > .8 ? .75 : .1*roll) })
    }

    // Loose shoots hang from a beam, and from a wall's top they lean out.
    const shoot = random(seed*3571 + l*211 + 1), many = round(long*kind.trails)
    for (let i = 0; i < many; i++) {
      const s = long*(i + shoot())/many, { p, way, side, up } = at(s), flat = smooth(.5, .8, 1 - Math.abs(way[1])), a = PI*(shoot() - .5)*1.3, l0 = kind.trail*(.35 + .9*shoot())*spread, turn = shoot(), hue = shoot()
      if (wall || flat < .5) continue
      const aside = unit(cross(way, [0, 1, 0])), on = i % 2 ? 1 : -1, from = add(add(p, aside, on*(thick + reach*.45)), [0, 1, 0], -.05), fall = min(l0, max(0, from[1] - .35)), card = min(size, max(.12, fall)), n = max(1, round(fall/(card*.72)))
      if (fall < .1) continue
      const sway = add(aside, way, a), place = t => [from[0] + sway[0]*.05*on*sin(t*3), from[1] - fall*t, from[2] + sway[2]*.05*on*sin(t*3)]
      if (full) stem(wood, Array.from({ length: 6 }, (_, k) => ({ p: place(k/5), r: .0028, dim: .8 })), 3, wood.T)
      for (let k = 0; k < n; k++) {
        const t = k/n, yaw = 2*PI*turn + k*2.4, look = [cos(yaw), .1, sin(yaw)]
        sprays.push({ at: place(t), along: unit([.1*sin(yaw), -1, .1*cos(yaw)]), face: unit(look), out: unit(add(aside, [0, .5, 0], on)).map((c, j) => j === 1 ? c : c*on), size: card/size*(1.05 - .25*t), deep: .1, high: .55, cell: (k + i) % 3, hue, fresh: .8*t*t })
      }
    }

    // Long clusters of flowers hang free.
    if (dress.flowers && kind.clusters) {
      const bloom = random(seed*6131 + l*97 + 5), some = round(long*kind.clusters*level.bloom)
      for (let i = 0; i < some; i++) {
        const s = long*(i + bloom())/some, { p, way, side, up } = at(s), a = 2*PI*bloom(), out = wall ?? side.map((c, j) => c*cos(a) + up[j]*sin(a)), yaw = 2*PI*bloom(), l0 = .2 + .28*bloom()**1.4, q = wall ? add(add(p, cross(wall, way), (bloom()*2 - 1)*reach*1.1), wall, .06 + .6*reach*bloom()) : add(p, out, way[1] > .5 ? thick + reach*(.1 + .35*bloom()) : thick + reach*(.45 + .65*bloom()))
        if (q[1] - l0 < .5 || way[1] > .5 && bloom() > smooth(.6, 2.2, s)*.9) continue
        q[1] = min(q[1], p[1] + reach*.3) - (wall ? .1 : 0)
        for (let k = 0; k < (full ? 2 : 1); k++) sprays.push({ at: q, along: [0, -1, 0], face: [cos(yaw + k*PI/2), 0, sin(yaw + k*PI/2)], out: unit([out[0], .3, out[2]]), size: l0/.84/size, deep: 0, high: .9, cell: 3, hue: bloom() })
      }
    }
    if (spent()) yield
  }
  // Shuffled, so that any first part of the leaves covers the whole plant.
  const mix = random(seed*17 + 29)
  for (let i = sprays.length - 1; i > 0; i--) { const j = floor(mix()*(i + 1)); [sprays[i], sprays[j]] = [sprays[j], sprays[i]] }
  const leaves = yield* leafSteps({ low: 0, tall: 1, height: Infinity, hem: 0 }, sprays, level, dress, size, spent), made = { wood: arrays(wood), leaves, skeleton }
  if (!painted) return made
  const bark = yield* picture(`bark ${species} ${level.bark}`, () => barkPixels(species, level.bark, spent))
  const twigs = yield* picture(`twigs ${species} ${level.picture} ${level.fine} ${!!dress.flowers} ${!!dress.tones}`, () => twigPixels(species, level.picture, level.fine, dress.flowers ?? false, spent, dress.tones))
  return { ...made, bark: { ...bark, colour: bark.colour.slice(), normal: bark.normal.slice() }, twigs: { pixels: twigs.slice(), size: level.picture } }
}

// Suggests how many segments a round model needs at a viewing distance. It only reads the model.
import { Box3, Vector3 } from 'three'

// How far, in rendered pixels, a flat side may fall inside the true circle.
export const TOLERANCE = .25
export const DISTANCES = [.5, 1, 2, 5]

// Pixels that one metre covers one metre from a perspective camera. fov is vertical, in degrees.
export const pixelScale = (fov, height) => height / (2 * Math.tan(fov * Math.PI / 360))

// A side of a regular polygon falls radius * (1 - cos(pi / sides)) inside its circle.
export function sidesFor({ radius, distance, fov, height, tolerance = TOLERANCE }) {
  const allowed = tolerance * distance / (radius * pixelScale(fov, height))
  return allowed >= .5 ? 3 : Math.ceil(Math.PI / Math.acos(1 - allowed) - 1e-9)
}
// The nearest distance at which this many sides still look round.
export const smoothFrom = ({ radius, sides, fov, height, tolerance = TOLERANCE }) =>
  radius * (1 - Math.cos(Math.PI / sides)) * pixelScale(fov, height) / tolerance

// Rounded up to a multiple of four, which keeps the exact width, then held to the recipe's limits.
// share is the sides that the model makes from each segment, for a light model that makes fewer. It may round them down by one.
export function suggest(view, { min, max }, share = 1) {
  const needed = sidesFor(view), wanted = share < 1 ? (needed + 1) / share : needed, count = Math.min(max, Math.max(min, 4 * Math.ceil(wanted / 4 - 1e-9)))
  return { needed, count, limit: wanted > max ? 'maximum' : wanted < min ? 'minimum' : null }
}

// What the recipe lets a reviewer change. An option that rests until another choice is made does not count.
export function controlsOf({ parameters }, params = {}) {
  const value = key => params[key] ?? parameters[key].default ?? parameters[key].naturalDefault
  const matches = (other, choices) => {
    const v = value(other)
    return choices.includes(v) || (parameters[other]?.type === 'colour' && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) && !choices.includes('none'))
  }
  const active = Object.entries(parameters).filter(([, { when = {} }]) => Object.entries(when).every(([other, choices]) => matches(other, choices)))
  const segments = active.find(([key]) => key === 'segments')?.[1]
  return {
    segments: segments ? { min: segments.min, max: segments.max, value: value('segments') } : null,
    details: active.filter(([key, p]) => /detail$/i.test(key) && p.enum).map(([key, p]) => ({ key, choices: p.enum, value: value(key) }))
  }
}

/** The widest full circle of equal sides in the model's own mesh, in metres, or null. It can face any way. */
export function widestRing(root) {
  let best = null
  const box = new Box3(), size = new Vector3(), u = new Vector3(), v = new Vector3()
  root.updateMatrixWorld(true)
  root.traverse(mesh => {
    if (!mesh.isMesh) return
    const { index, attributes: { position } } = mesh.geometry
    const [, across, along] = box.setFromBufferAttribute(position).applyMatrix4(mesh.matrixWorld).getSize(size).toArray().sort((a, b) => a - b)
    const largest = Math.hypot(across, along) / 2
    if (largest <= (best?.radius ?? 0)) return
    // Join the corners that share a place, then list what each one is connected to.
    const points = [], places = new Map(), near = []
    const corner = Array.from({ length: position.count }, (_, i) => {
      const p = new Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
      const key = p.toArray().map(x => Math.round(x * 1e6)).join()
      if (!places.has(key)) {
        places.set(key, points.length)
        points.push(p)
        near.push(new Set())
      }
      return places.get(key)
    })
    const at = i => corner[index ? index.getX(i) : i], count = index?.count ?? position.count
    for (let i = 0; i < count; i += 3) for (const [m, n] of [[0, 1], [1, 2], [2, 0]]) {
      const a = at(i + m), b = at(i + n)
      if (a !== b) { near[a].add(b); near[b].add(a) }
    }
    // Two equal sides that meet in a corner define a circle. Walk it, and keep it when it closes.
    for (const [i, start] of points.entries()) for (const j of near[i]) for (const k of near[i]) {
      if (k <= j) continue
      const side = u.subVectors(points[j], start).length()
      if (Math.abs(v.subVectors(points[k], start).length() / side - 1) > .01) continue
      const turn = Math.PI - u.angleTo(v), sides = Math.round(2 * Math.PI / turn), radius = side / 2 / Math.sin(turn / 2)
      if (!(sides >= 8 && sides <= 600) || radius <= (best?.radius ?? 0) * 1.0001 || radius > largest * 1.01) continue
      const centre = u.add(v).setLength(radius).add(start)
      let last = i, now = k, steps = 1
      while (now !== i && steps <= sides * 1.1 + 1) {
        const next = [...near[now]].find(q => q !== last && Math.abs(points[q].distanceTo(points[now]) / side - 1) < .02
          && Math.abs(points[q].distanceTo(centre) / radius - 1) < .02 && points[q].distanceTo(points[last]) > 1.5 * side)
        if (next === undefined) break
        last = now
        now = next
        steps++
      }
      if (now === i && Math.abs(steps - sides) <= 1 + sides * .1) best = { radius, sides: steps }
    }
  })
  return best
}

/**
 * The round size that the advice is about. Without a full circle, as in a spoon, it is half the width across the longest side.
 * A light model can make fewer sides than segments, with a floor for the fewest. remake builds it at its most segments to learn how many each one adds.
 */
export function roundSize(root, segments, remake) {
  const box = new Box3().setFromObject(root, true)
  const [, across, along] = box.getSize(new Vector3()).toArray().sort((a, b) => a - b)
  const ring = widestRing(root), fewer = ring && segments && ring.sides < segments.value
  const share = fewer ? Math.min(1, (widestRing(remake(segments.max))?.sides ?? segments.max) / segments.max) : 1
  return { ring, share, across, along, centre: box.getCenter(new Vector3()) }
}

const metres = d => d < .1 ? 'less than 0.1\u00a0m' : (d < 1 ? d.toFixed(2).replace(/0$/, '') : d < 10 ? d.toFixed(1).replace('.0', '') : Math.round(d)) + '\u00a0m'
const wide = radius => (radius < .05 ? (radius * 2000).toFixed(1).replace('.0', '') : Math.round(radius * 2000)) + '\u00a0mm'
const words = key => key.replace(/[A-Z]/g, c => ' ' + c.toLowerCase())

/** Everything the panel says, as plain data. */
export function adviceFor({ recipe, params, size, view, fov, height }) {
  const { segments, details } = controlsOf(recipe, params), { ring, share, across, along } = size
  if (!segments) {
    const setting = details.map(({ key, choices, value }) =>
      `Its ${words(key)} choice sets the smoothness instead. It is now ${value} (${choices.join(', ')}).`)
    // A small round part, such as an eye, says nothing about the whole model.
    const main = ring && ring.radius * 2 > along / 5
    return {
      intro: ['This model has no adjustable segments.', ...(setting.length ? setting : ['Its recipe sets the detail itself.']),
        ...(main ? [`Its widest round part is ${wide(ring.radius)} across with ${ring.sides} sides, which looks round from ${metres(smoothFrom({ ...ring, fov, height }))} away.`] : [])].join(' '),
      rows: []
    }
  }
  const radius = ring?.radius ?? across / 2, sides = ring?.sides ?? segments.value
  return {
    intro: `Now ${segments.value} segments. ${ring ? `The widest round part is ${wide(radius)} across with ${sides} sides` : `It has no full circle, so its width of ${wide(radius)} is used`}, which looks round from ${metres(smoothFrom({ radius, sides, fov, height }))} away.${details.map(d => ` Its ${words(d.key)} choice, now ${d.value}, also changes the shape.`).join('')}`,
    why: `This is an estimate for a smooth outline only. The flat sides may miss the true curve by ${TOLERANCE} of a pixel. A larger model or a nearer camera needs more. So does a narrower field of view (${fov}° here) or a taller viewport (${height} pixels here). This recipe takes ${segments.min} to ${segments.max}. Nothing changes until you choose Use.`,
    now: segments.value,
    rows: [...DISTANCES, view].map(distance => {
      const { needed, count, limit } = suggest({ radius, distance, fov, height }, segments, share)
      return { distance, count, limit, enough: sides >= needed, current: count === segments.value }
    })
  }
}

/** Fills the panel in index.html. read returns the studio's state. Call the result after each drawing. */
export function segmentPanel(read) {
  const $ = id => document.getElementById(id), panel = $('segments'), body = $('segment-rows')
  let measured, size, timer
  const rows = [...DISTANCES, null].map(distance => {
    const row = body.insertRow(), name = document.createElement('th'), use = document.createElement('button')
    name.scope = 'row'
    row.append(name)
    const cells = [row.insertCell(), row.insertCell()]
    row.insertCell().append(use)
    // The normal control takes the number, so the recipe follows its usual path.
    use.onclick = () => {
      const input = $('option-segments')
      input.value = use.value
      for (const type of ['input', 'change']) input.dispatchEvent(new Event(type, { bubbles: true }))
    }
    return { distance, name, cells, use }
  })
  function show() {
    const { catalog, kind, params, root, make, camera, height } = read()
    if (!root || !panel.open || !panel.getClientRects().length) return
    if (measured !== root) {
      size = roundSize(root, controlsOf(catalog.recipes[kind], params).segments, segments => make({ ...params, segments }).root)
      measured = root
    }
    const advice = adviceFor({ recipe: catalog.recipes[kind], params, size, view: camera.position.distanceTo(size.centre), fov: camera.fov, height })
    $('segment-intro').textContent = advice.intro
    $('segment-why').textContent = advice.why ?? ''
    $('segment-table').hidden = !advice.rows.length
    $('segment-now').textContent = advice.now ? 'Now ' + advice.now : ''
    for (const [i, { distance, count, limit, enough, current }] of advice.rows.entries()) {
      const { name, cells, use } = rows[i]
      name.textContent = rows[i].distance ? distance + ' m' : `This view, ${metres(distance)}`
      cells[0].textContent = count + (limit ? ` (${limit})` : '')
      cells[1].textContent = enough ? 'Enough' : 'Too few'
      use.value = count
      use.textContent = current ? 'In use' : 'Use'
      use.setAttribute('aria-label', `${use.textContent}: ${count} segments`)
    }
  }
  const update = () => {
    if (!panel.open) return
    clearTimeout(timer)
    timer = setTimeout(show, 80)
  }
  panel.addEventListener('toggle', show)
  return update
}

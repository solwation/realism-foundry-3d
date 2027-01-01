import { Color, Raycaster, Vector2 } from 'three'
import { openSecretary } from '../src/secretary.js'
import { openWardrobe } from '../src/wardrobe.js'

const states = ['closed', 'open'], clamp = v => Math.min(1, Math.max(0, v))

/**
 * What can be moved from outside on a model, generated or loaded from a file: the node to click, its name, what its two
 * ends are called, how far it stands now and `set(0..1)`. The list of animations and the click use the same.
 */
export function movingParts(kind, options, root) {
  const list = [], find = name => root.getObjectByName(name)
  const part = (name, label, rest, set, ends = states) => { const node = find(name); if (node) list.push({ name, label, node, states: ends, rest: clamp(rest), set }) }
  // Turned from the pose it has, since a loaded file's angles can be written in another way.
  const hinged = (name, label, axis, angle, rest = 0) => {
    const node = find(name), start = node?.quaternion.clone()
    part(name, label, rest, v => { node.quaternion.copy(start); node[axis](angle * (v - rest)) })
  }
  // Past a right angle a loaded file writes the same turn with other Euler angles.
  const turned = (name, angle) => 2 * Math.acos(Math.min(1, Math.abs(find(name)?.quaternion.w ?? 1))) / angle
  if (kind === 'fridge') hinged('Door', 'Door', 'rotateY', 1.15)
  if (kind === 'escooter') hinged('Hatch', 'Service hatch', 'rotateY', 2, options.hatch)
  if (kind === 'secretary') {
    part('Flap', 'Flap', turned('Flap', Math.PI / 2), flap => openSecretary(root, { flap }))
    part('Door', 'Door', turned('Door', Math.PI / 1.8), door => openSecretary(root, { door }))
  }
  if (kind === 'wardrobe') {
    part('LeftDoor', 'Left door', turned('LeftDoor', Math.PI * .55), left => openWardrobe(root, { left }))
    part('RightDoor', 'Right door', turned('RightDoor', Math.PI * .55), right => openWardrobe(root, { right }))
  }
  const bed = kind === 'loftBed' && find('Duvet')?.morphTargetInfluences
  if (bed) part('Duvet', 'Duvet', bed[0], v => { bed[0] = v }, ['made', 'unmade'])
  return list
}

/** How far a part has come `seconds` into a slow move to its other end and back. */
export const there = (rest, seconds) => rest + ((rest > .5 ? 0 : 1) - rest) * (1 - Math.cos(Math.PI * seconds / 2)) / 2

const SECONDS = .8
const MARK = new Color(0xe08a4a)
// A finger is less steady than a mouse. A turn of the view goes further than this.
const STEADY = { mouse: 5, pen: 8, touch: 12 }

/**
 * Plays a part to its other end when it is clicked on the model or chosen in the list of buttons, and marks the one
 * under the pointer. `before` is called before a part moves.
 */
export function partControls({ canvas, camera, panel, draw, before, blocked = () => false }) {
  const row = panel.querySelector('#part-buttons'), group = panel.querySelector('#parts'), ray = new Raycaster(), at = new Vector2()
  let list = [], root, still = false, frame, marked, over, looked, press
  const moving = new Map()

  // A part shares its materials with the rest of the model, so it is lit with copies of them.
  // The tint shows on a white door and the light on a dark one.
  function mark(part) {
    if (marked?.part === part) return
    if (marked) {
      for (const [mesh, material, lit] of marked.meshes) { mesh.material = material; for (const m of [lit].flat()) m.dispose() }
      marked = null
    }
    if (part) {
      const light = m => {
        const lit = m.clone()
        // clone() leaves these out.
        lit.onBeforeCompile = m.onBeforeCompile
        lit.customProgramCacheKey = m.customProgramCacheKey
        lit.color?.lerp(MARK, .4)
        if (lit.emissive) { if (!lit.emissiveIntensity) { lit.emissive.setScalar(0); lit.emissiveIntensity = 1 } lit.emissive.add(MARK.clone().multiplyScalar(.07 / lit.emissiveIntensity)) }
        return lit
      }
      marked = { part, meshes: [] }
      part.node.traverse(mesh => {
        if (!mesh.isMesh) return
        const { material } = mesh, lit = Array.isArray(material) ? material.map(light) : light(material)
        marked.meshes.push([mesh, material, lit])
        mesh.material = lit
      })
    }
    draw()
  }

  /** The part that is seen at a place on the canvas. What stands in front of it hides it. */
  function partAt({ clientX, clientY }) {
    const box = canvas.getBoundingClientRect()
    ray.setFromCamera(at.set((clientX - box.left) / box.width * 2 - 1, 1 - (clientY - box.top) / box.height * 2), camera)
    for (const { object } of ray.intersectObject(root, true)) {
      let seen = true, part
      for (let node = object; node; node = node.parent) { seen &&= node.visible; part ??= list.find(p => p.node === node) }
      if (seen) return part
    }
  }

  function tell(part) {
    part.button.textContent = `${part.label}: ${part.states[+(part.goal > .5)]}`
  }
  function place(part, share) { part.share = share; part.set(share) }
  function step(now) {
    frame = null
    for (const [part, move] of moving) {
      move.start ??= now
      const t = clamp((now - move.start) / (1000 * move.seconds))
      place(part, t === 1 ? part.goal : move.from + (part.goal - move.from) * t * t * (3 - 2 * t))
      if (t === 1) moving.delete(part)
    }
    draw()
    if (moving.size) frame = requestAnimationFrame(step)
  }
  function toggle(part) {
    if (blocked()) return
    before()
    part.goal = part.goal > .5 ? 0 : 1
    tell(part)
    if (still) { place(part, part.goal); return draw() }
    // A part that turns back halfway takes half the time.
    moving.set(part, { from: part.share, seconds: Math.max(.2, SECONDS * Math.abs(part.goal - part.share)) })
    frame ??= requestAnimationFrame(step)
  }

  /** Puts every part where the model was made with it. Returns what opens them again. */
  function reset() {
    cancelAnimationFrame(frame)
    frame = null
    moving.clear()
    mark(null)
    const was = list.filter(part => part.goal !== part.rest).map(part => [part, part.goal])
    const put = (part, goal) => { part.goal = goal; place(part, goal); tell(part) }
    for (const [part] of was) put(part, part.rest)
    if (was.length) draw()
    return () => { for (const [part, goal] of was) if (list.includes(part)) put(part, goal); if (was.length) draw() }
  }
  function clear() {
    cancelAnimationFrame(frame)
    frame = null
    moving.clear()
    if (marked) { const { meshes } = marked; marked = null; for (const [mesh, material, lit] of meshes) { mesh.material = material; for (const m of [lit].flat()) m.dispose() } }
    list = []
    root = press = null
    point()
    row.replaceChildren()
    group.hidden = true
  }
  function load(kind, options, model, reduced) {
    clear()
    root = model.root
    still = reduced
    list = movingParts(kind, options, root)
    for (const part of list) {
      part.share = part.goal = part.rest
      part.button = document.createElement('button')
      part.button.type = 'button'
      part.button.onclick = () => toggle(part)
      part.button.onfocus = () => { if (part.button.matches(':focus-visible')) mark(part) }
      part.button.onblur = () => mark(null)
      part.button.onpointerenter = e => { if (e.pointerType === 'mouse') mark(part) }
      part.button.onpointerleave = () => mark(null)
      tell(part)
      row.append(part.button)
    }
    group.hidden = !list.length
  }

  function point(part) { canvas.classList.toggle('on-part', !!part) }
  function look() {
    looked = null
    if (!over || press || !list.length || blocked()) return
    const part = partAt(over)
    point(part)
    mark(part)
  }
  const leave = () => { over = null; point(); mark(null) }
  canvas.addEventListener('pointerdown', e => {
    // A second finger makes it a pinch, and a pinch never ends in a click.
    press = list.length && e.isPrimary && !e.button ? { id: e.pointerId, x: e.clientX, y: e.clientY, steady: true } : press && { ...press, steady: false }
    if (e.pointerType !== 'mouse') leave()
  })
  canvas.addEventListener('pointermove', e => {
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > (STEADY[e.pointerType] ?? STEADY.mouse)) {
      if (press.steady) leave()
      press.steady = false
    }
    if (e.pointerType !== 'mouse' || e.buttons) return
    over = { clientX: e.clientX, clientY: e.clientY }
    looked ??= requestAnimationFrame(look)
  })
  canvas.addEventListener('pointerup', e => {
    if (e.pointerId !== press?.id) return
    const { steady } = press
    press = null
    const part = steady && list.length && !blocked() && partAt(e)
    if (part) toggle(part)
  })
  canvas.addEventListener('pointercancel', () => { press = null; leave() })
  canvas.addEventListener('pointerleave', leave)
  return { load, clear, reset, reduce: v => { still = v } }
}

import { Color, Quaternion, Raycaster, Vector2, Vector3 } from 'three'
import { rackMotion } from '../src/bar-tools.js'
import { umbrellaMotion } from '../src/belongings.js'
import { onGround, poseCycle } from '../src/cycle-parts.js'
import { openSecretary } from '../src/secretary.js'
import { openWardrobe } from '../src/wardrobe.js'

const states = ['closed', 'open'], clamp = v => Math.min(1, Math.max(0, v)), TAU = 2 * Math.PI
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0)
const ease = (v, from, to) => { const t = clamp((v - from) / (to - from)); return t * t * (3 - 2 * t) }

/**
 * What can be used from outside on a model, generated or loaded from a file. The list of animations and the click use the same.
 * `nodes` are what to click, `label` its name and `states` what its two ends are called. `rest` is how far it stands now and
 * `set(0..1)` moves it. A part with `once` has no other end: it does its thing in that many seconds and is back.
 * `run(seconds)` goes on as long as the part is at its far end, and `sound` is heard at the start.
 */
export function movingParts(kind, options, root) {
  const list = [], find = name => root.getObjectByName(name)
  const matching = pattern => root.getObjectsByProperty('isObject3D', true).filter(node => pattern.test(node.name))
  function part(name, label, rest, set, more) {
    const nodes = [name].flat().map(find).filter(Boolean)
    if (nodes.length) list.push({ name: [name].flat()[0], label, nodes, states, rest: clamp(rest), set, ...more })
  }
  // Turned from the pose it has, since a loaded file's angles can be written in another way.
  const turning = (name, axis, angle, rest = 0) => {
    const node = find(name), start = node?.quaternion.clone()
    return v => { if (!node) return; node.quaternion.copy(start); if (v !== rest) node[axis](angle * (v - rest)) }
  }
  const lifting = (name, far) => { const node = find(name), y = node?.position.y; return v => { if (node) node.position.y = y + far(v) } }
  const all = (...moves) => v => { for (const move of moves) move(v) }
  const hinged = (name, label, axis, angle, ends = states, rest = 0) => part(name, label, rest, turning(name, axis, angle, rest), { states: ends })
  // Past a right angle a loaded file writes the same turn with other Euler angles.
  const turned = (name, angle) => 2 * Math.acos(Math.min(1, Math.abs(find(name)?.quaternion.w ?? 1))) / angle
  const numbered = (prefix, each) => matching(new RegExp(`^${prefix}-\\d+$`)).forEach(node => each(node, `${prefix} ${node.name.split('-').pop()}`))

  if (kind === 'fridge') hinged('Door', 'Door', 'rotateY', 1.15)
  if (kind === 'escooter') hinged('Hatch', 'Service hatch', 'rotateY', 2, states, options.hatch)
  if (kind === 'bicycle' || kind === 'escooter') {
    const rack = kind === 'bicycle' && options.stand === 'wheel-rack'
    const leg = find('Stand')
    const vehicle = find('RearWheel')?.parent, from = vehicle?.clone(false)
    let stand = leg?.userData.start, steered = 0
    // Ground contact depends on both controls. They may reset in either order.
    const place = () => {
      if (stand !== undefined) return poseCycle(root, { stand })
      // Without a leg only the handlebar moves the frame.
      if (steered) return onGround(vehicle)
      vehicle.position.copy(from.position)
      vehicle.quaternion.copy(from.quaternion)
    }
    if (!rack) part('Steering', 'Handlebar', 0, all(turning('Steering', 'rotateY', .45), v => { steered = v; place() }), { states: ['straight', 'turned'] })
    if (kind === 'bicycle' && !rack) {
      // Two whole turns of the wheel for one of the cranks, close to its gear, so that both end where they began.
      part('Crank', 'Turn the pedals', 0, all(turning('Crank', 'rotateZ', -TAU), turning('RearWheel', 'rotateZ', -2 * TAU),
        ...['PedalLeft', 'PedalRight'].map(name => turning(name, 'rotateZ', TAU)),
        // A stand movement may have grounded the tyre partway through this turn.
        v => { if (v === 0) place() }), { once: 2.4 })
    }
    if (stand !== undefined) part('Stand', 'Kickstand', stand, v => { stand = v; place() }, { states: ['folded', 'down'] })
  }
  if (kind === 'secretary') {
    part('Flap', 'Flap', turned('Flap', Math.PI / 2), flap => openSecretary(root, { flap }))
    part('Door', 'Door', turned('Door', Math.PI / 1.8), door => openSecretary(root, { door }))
  }
  if (kind === 'wardrobe') {
    part('LeftDoor', 'Left door', turned('LeftDoor', Math.PI * .55), left => openWardrobe(root, { left }))
    part('RightDoor', 'Right door', turned('RightDoor', Math.PI * .55), right => openWardrobe(root, { right }))
  }
  const bed = kind === 'loftBed' && find('Duvet')?.morphTargetInfluences
  if (bed) part('Duvet', 'Duvet', bed[0], v => { bed[0] = v }, { states: ['made', 'unmade'] })

  const lid = ['on', 'off']
  // The signs hang on the levers and stay upright.
  if (kind === 'taps') numbered('Lever', (lever, label) => part(lever.name, label, 0, all(turning(lever.name, 'rotateX', -.32),
    ...lever.children.filter(({ name }) => name.startsWith('Hanger-')).map(({ name }) => turning(name, 'rotateX', .32))), { states: ['up', 'pulled'] }))
  if (kind === 'shaker' || kind === 'toolMat') {
    const height = find('Cap')?.position.y
    if (height) part('Cap', 'Shaker cap', 0, lifting('Cap', v => height * .17 * v), { states: lid })
  }
  if (kind === 'bottle') {
    if (find('Tab')) part(['Tab', 'Score'], 'Tab', 0, all(turning('Tab', 'rotateX', 1.15), turning('Score', 'rotateX', -1.3)))
    else if (find('Foil')) part(['Foil', 'Cork'], 'Foil and cork', 0, all(lifting('Foil', v => .061 * v), lifting('Cork', v => .035 * Math.max(0, 2 * v - 1))), { states: lid })
    else if (find('Stopper')) part('Stopper', 'Stopper', 0, lifting('Stopper', v => .035 * v), { states: lid })
    else if (find('Dasher')) part('Dasher', 'Dasher', 0, lifting('Dasher', v => .02 * v), { states: lid })
    else part('Cap', 'Cap', 0, lifting('Cap', v => .028 * v), { states: lid })
  }
  if (kind === 'corkscrew') {
    const names = ['Worm', 'Left', 'Right'], nodes = names.map(find)
    if (find('Rack') && nodes.every(Boolean)) {
      const pose = rackMotion(nodes[0], nodes.slice(1)), rest = clamp(options.drive ?? 0), y = nodes[0].position.y, start = nodes.map(node => node.quaternion.clone())
      part(names, 'Screw and wings', rest, v => {
        pose(v)
        if (v !== rest) return
        nodes[0].position.y = y
        nodes.forEach((node, i) => node.quaternion.copy(start[i]))
      }, { states: ['up', 'driven in'] })
    } else {
      part(['Left', 'Right'], 'Wings', 0, all(turning('Left', 'rotateZ', -1.2), turning('Right', 'rotateZ', 1.2)), { states: ['down', 'raised'] })
      part('Worm', 'Turn the screw', 0, turning('Worm', 'rotateY', TAU), { once: 2 })
    }
  }
  if (kind === 'espresso') {
    numbered('Paddle', ({ name }, label) => hinged(name, label, 'rotateZ', -.95, ['off', 'on']))
    numbered('Wand', ({ name, position }, label) => hinged(name, 'Steam ' + label.toLowerCase(), 'rotateZ', Math.sign(position.x) * .55, ['in', 'out']))
    numbered('Portafilter', ({ name }, label) => hinged(name, label, 'rotateY', .45, ['locked', 'turned']))
  }
  if (kind === 'gramophone') {
    const arm = find('Tone-arm'), head = find('Arm-lift'), platter = find('Platter')
    if (arm && head && platter) {
      const { start, end } = arm.userData, { raised } = head.userData, angle = arm.quaternion.clone(), lift = head.quaternion.clone()
      const at = new Quaternion(), up = new Quaternion().setFromAxisAngle(X, raised), down = new Quaternion(), spin = turning('Platter', 'rotateY', -TAU)
      let crossed = 0
      part(['Platter', 'Tone-arm'], 'Record', 0, v => {
        // The needle goes up, over to the groove and down.
        arm.quaternion.slerpQuaternions(angle, at.setFromAxisAngle(Y, start + (end - start) * crossed), ease(v, .25, .75))
        if (v < .5) head.quaternion.slerpQuaternions(lift, up, ease(v, 0, .25))
        else head.quaternion.slerpQuaternions(up, down, ease(v, .75, 1))
      }, {
        states: ['stopped', 'playing'],
        // One side lasts three minutes. Null puts the record back where it was made.
        run(seconds, side = 180) {
          crossed = Math.min(1, (seconds ?? 0) / side)
          spin(seconds === null ? 0 : seconds / 1.8)
          if (seconds !== null) arm.quaternion.setFromAxisAngle(Y, start + (end - start) * crossed)
        }
      })
    }
    part('Crank', 'Wind the crank', 0, turning('Crank', 'rotateX', -TAU), { once: 2 })
    hinged('Horn', 'Horn', 'rotateY', .65, ['as set', 'turned'])
  }
  if (kind === 'bell') {
    const button = find('Button')
    const deep = button && button.userData.rest - button.userData.travel - button.position.y, press = v => v % 1 ? deep * Math.sin(Math.PI * v) : 0
    if (button) part(['Button', 'Dome'], 'Ring the bell', 0, lifting('Button', press), { once: .4, sound: 'bell' })
  }
  if (kind === 'chalkboard') {
    const strut = find('Strut')
    if (strut) hinged('Strut', 'Strut', 'rotateX', strut.userData.folded - strut.userData.open, ['out', 'folded'])
    if (find('Hook')) { const push = turning('Board', 'rotateZ', 1); part('Board', 'Push the board', 0, v => push(.09 * Math.sin(3 * TAU * v) * (1 - v)), { once: 4 }) }
  }
  if (kind === 'belongings' && options.item === 'umbrella') {
    // Made when it is first opened, and let go when it is closed.
    let motion
    part('umbrella', 'Umbrella', 0, v => { if (v) (motion ??= umbrellaMotion(root))?.set(v); else { motion?.dispose(); motion = null } })
  }
  if (kind === 'spotlights') matching(/^Spot\d+$/).forEach((spot, i) => {
    const head = spot.getObjectByName('Head' + (i + 1)), aimed = Math.abs(head.rotation.x)
    part(head.name, 'Spot ' + (i + 1), 0, turning(head.name, 'rotateX', aimed > .35 ? aimed : -.9), { states: ['as set', 'turned'] })
  })
  if (['lamp', 'lampshade', 'spotlights'].includes(kind)) {
    const lit = new Map(), flames = matching(/^(Flame|Core)$/)
    root.traverse(({ material }) => { for (const m of [material ?? []].flat()) if (m.emissiveIntensity && m.emissive.getHex()) lit.set(m, m.emissiveIntensity) })
    // A lamp made without light has nothing to turn on.
    if (lit.size && root.children.length) list.push({ name: 'Light', label: 'Light', nodes: [root], states: ['off', 'on'], rest: 1, set(v) {
      for (const [m, full] of lit) m.emissiveIntensity = full * v
      for (const flame of flames) flame.visible = v > 0
    } })
  }
  return list
}

/** How far a part has come `seconds` into a slow move to its other end and back. */
export const there = (rest, seconds) => rest + ((rest > .5 ? 0 : 1) - rest) * (1 - Math.cos(Math.PI * seconds / 2)) / 2

/** The list's own version of a part: slowly there and back, or round and round. Null puts it back. */
export function demonstration(part, wait = 0) {
  const { rest, set, once, run } = part
  const move = t => {
    if (run) {
      // On for eight seconds of twelve, and across the whole record.
      const at = (t ?? 0) % 12
      run(t === null ? null : Math.min(8, Math.max(0, at - 2)), 8)
      return set(t === null ? 0 : clamp(Math.min(at / 2, (12 - at) / 2)))
    }
    set(t === null ? rest : once ? t / once % 1 : there(rest, Math.max(0, t - wait)))
  }
  return Object.assign(move, { part: part.name })
}

/** A struck desk bell: a few partials that are not in tune with each other and die out at their own pace. */
let audio
function ring() {
  audio ??= new (globalThis.AudioContext ?? globalThis.webkitAudioContext)()
  audio.resume()
  const now = audio.currentTime
  for (const [pitch, loud, lasts] of [[2093, .16, 1.8], [2101, .07, 1.5], [4430, .07, .8], [6960, .03, .4]]) {
    const tone = audio.createOscillator(), gain = audio.createGain()
    tone.frequency.value = pitch
    gain.gain.setValueAtTime(loud, now)
    gain.gain.exponentialRampToValueAtTime(1e-4, now + lasts)
    tone.connect(gain).connect(audio.destination)
    tone.start(now)
    tone.stop(now + lasts)
  }
}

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
  const moving = new Map(), running = new Map()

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
      for (const node of part.nodes) node.traverse(mesh => {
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
      for (let node = object; node; node = node.parent) { seen &&= node.visible; part ??= list.find(p => p.nodes.includes(node)) }
      if (seen) return part
    }
  }

  function tell(part) {
    part.button.textContent = part.once ? part.label : `${part.label}: ${part.states[+(part.goal > .5)]}`
  }
  function place(part, share) { part.share = share; part.set(share) }
  function step(now) {
    frame = null
    for (const [part, move] of moving) {
      move.start ??= now
      const t = clamp((now - move.start) / (1000 * move.seconds))
      place(part, t === 1 ? part.goal : move.from + ((part.once ? 1 : part.goal) - move.from) * ease(t, 0, 1))
      if (t < 1) continue
      moving.delete(part)
      if (part.run && part.goal) running.set(part, null)
    }
    for (const [part, since] of running) {
      if (since == null) running.set(part, now)
      part.run((now - (since ?? now)) / 1000)
    }
    draw()
    if (moving.size || running.size) frame = requestAnimationFrame(step)
  }
  function toggle(part) {
    if (blocked()) return
    before()
    // The light of a marked part is a copy, and would not follow.
    mark(null)
    if (part.sound) ring()
    if (!part.once) part.goal = part.goal > .5 ? 0 : 1
    running.delete(part)
    tell(part)
    if (still) { place(part, part.goal); return draw() }
    // A part that turns back halfway takes half the time.
    moving.set(part, { from: part.once ? 0 : part.share, seconds: part.once ?? Math.max(.2, (part.run ? 2.2 : SECONDS) * Math.abs(part.goal - part.share)) })
    frame ??= requestAnimationFrame(step)
  }

  /** Puts every part where the model was made with it. Returns what opens them again. */
  function reset() {
    cancelAnimationFrame(frame)
    frame = null
    mark(null)
    const was = list.filter(part => part.goal !== part.rest).map(part => [part, part.goal]), half = [...moving.keys()]
    const put = (part, goal) => { part.goal = goal; place(part, goal); tell(part) }
    for (const part of new Set([...half, ...was.map(([part]) => part)])) { part.run?.(null); put(part, part.rest) }
    moving.clear()
    running.clear()
    if (was.length || half.length) draw()
    return () => {
      for (const [part, goal] of was) if (list.includes(part)) { put(part, goal); if (part.run && goal && !still) { running.set(part, null); frame ??= requestAnimationFrame(step) } }
      if (was.length) draw()
    }
  }
  function clear() {
    cancelAnimationFrame(frame)
    frame = null
    moving.clear()
    running.clear()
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
    mark(moving.has(part) ? null : part)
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
    if (!steady || !list.length || blocked()) return
    // A fingertip covers a small lever, so what is closest beside it counts too.
    let part = partAt(e)
    if (e.pointerType === 'touch') for (let i = 0; !part && i < 16; i++) {
      const a = i * Math.PI / 4, r = i < 8 ? 9 : 18
      part = partAt({ clientX: e.clientX + r * Math.cos(a), clientY: e.clientY + r * Math.sin(a) })
    }
    if (part) toggle(part)
  })
  canvas.addEventListener('pointercancel', () => { press = null; leave() })
  canvas.addEventListener('pointerleave', leave)
  return { load, clear, reset, reduce: v => { still = v } }
}

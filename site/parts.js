import { Color, Quaternion, Raycaster, Triangle, Vector2, Vector3 } from 'three'
import { bodyDrag } from './body-drag.js'
import { rackMotion } from '../src/bar-tools.js'
import { umbrellaMotion } from '../src/belongings.js'
import { openPart } from '../src/cabinet.js'
import { slideDrawer } from '../src/chest.js'
import { onGround, poseCycle } from '../src/cycle-parts.js'
import { openSecretary } from '../src/secretary.js'
import { openWardrobe } from '../src/wardrobe.js'
import { humanFace } from '../src/human-face.js'
import { faceParts } from './face-parts.js'
import { numbered as counted, t } from './words.js'

const states = ['closed', 'open'], clamp = v => Math.min(1, Math.max(0, v)), TAU = 2 * Math.PI
const X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0)
const ease = (v, from, to) => { const t = clamp((v - from) / (to - from)); return t * t * (3 - 2 * t) }

/**
 * What can be used from outside on a model, generated or loaded from a file. The list of animations and the click use the same.
 * `nodes` are what to click, `label` its name and `states` what its two ends are called. `rest` is how far it stands now and
 * `set(0..1)` moves it. A part with `once` has no other end: it does its thing in that many seconds and is back.
 * `run(seconds)` goes on as long as the part is at its far end, and `sound` is heard at the start. A part with neither
 * `once` nor `run` can also be pulled along its way, unless `pull` is false.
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

  if (kind === 'chest') for (const { name, position, userData } of matching(/^Drawer\d+$/)) {
    if (!userData.travel) continue
    const number = Number(name.slice(6)), z = position.z, rest = z / userData.travel
    part(name, 'Drawer ' + number, rest, v => {
      if (v === rest) position.z = z
      else slideDrawer(root, number - 1, v)
    })
  }
  if (kind === 'cabinet') for (const { name, position, userData } of matching(/^(Door|Drawer)\d+$/)) {
    const { closed, travel, swing, out } = userData, { x, z } = position
    const rest = swing ? turned(name, Math.abs(swing)) : out ? z / out : (x - closed) / travel
    part(name, name.replace(/\d+/, ' $&'), rest, v => {
      if (!swing && v === rest) position.set(x, position.y, z)
      else openPart(root, name, v)
    })
  }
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
        // The pose below turns around one axis only, and a turn put back can be written with three.
        for (const node of nodes) node.rotation.set(0, 0, 0)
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
  if (kind === 'blaster') {
    const along = (name, axis, share) => { const node = find(name), from = node?.position[axis]; return v => { if (node) node.position[axis] = from + node.userData.travel * share(v) } }
    const back = clamp(options.slide ?? 0), pulled = clamp(options.trigger ?? 0), spin = turning('Drum', 'rotateZ', TAU)
    part('Slide', 'Slide', back, along('Slide', 'z', v => v - back), { states: ['forward', 'back'] })
    part('Trigger', 'Trigger', 0, along('Trigger', 'z', v => Math.sin(Math.PI * clamp(v)) * (v < 1 ? 1 : 0) * (1 - 2 * pulled)), { once: .45 })
    part('Drum', 'Drum', 0, spin, { once: 1.8 })
    part('Clip', 'Clip', 0, along('Clip', 'y', v => v), { states: ['in', 'out'] })
  }
  if (kind === 'lightSabre') {
    const blade = find('Blade'), from = blade?.scale.y ?? 0
    if (blade) part(['Button', 'Blade'], 'Blade', from > .001 ? from : 0, v => { blade.scale.y = Math.max(1e-4, v); blade.visible = v > 0 }, { states: ['off', 'on'], pull: false })
  }
  if (kind === 'sandToys') {
    const handle = find('Handle'), low = handle?.userData.down
    if (handle) part('Handle', 'Handle', 1 - handle.rotation.x / low, v => { handle.rotation.x = (1 - v) * low }, { states: ['down', 'up'] })
  }
  if (kind === 'chalkboard') {
    const strut = find('Strut')
    if (strut) hinged('Strut', 'Strut', 'rotateX', strut.userData.folded - strut.userData.open, ['out', 'folded'])
    if (find('Hook')) { const push = turning('Board', 'rotateZ', 1); part('Board', 'Push the board', 0, v => push(.09 * Math.sin(3 * TAU * v) * (1 - v)), { once: 4 }) }
  }
  if (kind === 'belongings' && options.item === 'umbrella') {
    // Made when it is first opened, and let go when it is closed.
    let motion
    part('umbrella', 'Umbrella', 0, v => { if (v) (motion ??= umbrellaMotion(root))?.set(v); else { motion?.dispose(); motion = null } }, { pull: false })
  }
  if (kind === 'spotlights') matching(/^Spot\d+$/).forEach((spot, i) => {
    const head = spot.getObjectByName('Head' + (i + 1)), aimed = Math.abs(head.rotation.x)
    part(head.name, 'Spot ' + (i + 1), 0, turning(head.name, 'rotateX', aimed > .35 ? aimed : -.9), { states: ['as set', 'turned'] })
  })
  if (['lamp', 'lampshade', 'spotlights'].includes(kind)) {
    const lit = new Map(), flames = matching(/^(Flame|Core)$/)
    root.traverse(({ material }) => { for (const m of [material ?? []].flat()) if (m.emissiveIntensity && m.emissive.getHex()) lit.set(m, m.emissiveIntensity) })
    // A lamp made without light has nothing to turn on.
    if (lit.size && root.children.length) list.push({ name: 'Light', label: 'Light', nodes: [root], states: ['off', 'on'], rest: 1, pull: false, set(v) {
      for (const [m, full] of lit) m.emissiveIntensity = full * v
      for (const flame of flames) flame.visible = v > 0
    } })
  }
  return list
}

/** How far a part has come `seconds` into a slow move to its other end and back. */
export const there = (rest, seconds) => rest + ((rest > .5 ? 0 : 1) - rest) * (1 - Math.cos(Math.PI * seconds / 2)) / 2

/** The way a point on a part goes from its first end to its other, as places in the world. `hit` is where a ray met it. */
export function pathOf(part, { object, face, point }, share, steps = 40) {
  let where
  if (object.morphTargetInfluences) {
    // The cloth of a duvet bends, so the point is held by the three corners around it.
    const corners = [face.a, face.b, face.c], at = corners.map(i => object.getVertexPosition(i, new Vector3()))
    const held = Triangle.getBarycoord(object.worldToLocal(point.clone()), ...at, new Vector3()) ?? new Vector3(1, 0, 0)
    where = () => corners.reduce((sum, i, k) => sum.addScaledVector(object.getVertexPosition(i, at[k]), held.getComponent(k)), new Vector3())
  } else {
    const held = object.worldToLocal(point.clone())
    where = () => held.clone()
  }
  const path = Array.from({ length: steps + 1 }, (_, i) => {
    part.set(i / steps)
    object.updateWorldMatrix(true, false)
    return object.localToWorld(where())
  })
  part.set(share)
  object.updateWorldMatrix(true, false)
  return path
}

const at = (points, share) => {
  const k = share * (points.length - 1), i = Math.min(points.length - 2, Math.floor(k))
  return points[i].clone().lerp(points[i + 1], k - i)
}
const length = points => points.reduce((sum, p, i) => sum + (i && p.distanceTo(points[i - 1])), 0)
// A small part seen from far away would fly open at a touch. All the way takes at least this many pixels.
const PULL = 140

/**
 * The path as it is pulled along on a canvas of this size, in pixels, from where the part is held at `share`. The part
 * stays under the pointer, except where the screen shows too little of its way:
 * - Straight at the camera, towards the viewer is down, as when a drawer is pulled out over a table.
 * - Where it turns back over its own way, as a door seen from its edge, the pointer goes on ahead.
 * - A short way is made longer.
 */
export function pullPath(path, camera, { width, height }, share = 0, least = PULL) {
  camera.updateMatrixWorld()
  const scale = height / 2 * camera.projectionMatrix.elements[5], seen = path.map(p => p.clone().applyMatrix4(camera.matrixWorldInverse))
  const near = p => Math.max(camera.near, -p.z), first = seen[0], unit = scale / near(first)
  const flat = seen.map(p => new Vector2(width / 2 + p.x / near(p) * scale, height / 2 - p.y / near(p) * scale))
  const held = at(flat, share), lean = 1 - ease(length(flat) / (length(seen) * unit || 1), .2, .45)
  flat.forEach((p, i) => p.setY(p.y + lean * (seen[i].z - first.z) * unit))
  const go = ahead(flat, share), from = at(go, share), longer = Math.max(1, least / (length(go) || least))
  return go.map(p => p.sub(from).multiplyScalar(longer).add(held))
}

/** A way that is flat and turns back over itself, unfolded from the held point to both sides. A wide bend stays. */
function ahead(points, share) {
  const middle = points.reduce((sum, p) => sum.add(p), new Vector2()).divideScalar(points.length)
  let xx = 0, xy = 0, yy = 0
  for (const p of points) { const x = p.x - middle.x, y = p.y - middle.y; xx += x * x; xy += x * y; yy += y * y }
  // How wide the way is for its length.
  const half = (xx + yy) / 2, off = Math.hypot((xx - yy) / 2, xy), bent = ease(Math.sqrt(Math.max(0, half - off) / (half + off || 1)), .12, .3)
  if (bent === 1) return points
  const along = new Vector2(1, 0).rotateAround(new Vector2(), Math.atan2(2 * xy, xx - yy) / 2), out = points.map(p => p.clone()), k = Math.round(share * (points.length - 1))
  const sign = v => v < 0 ? -1 : 1
  // The longer side decides which way it goes, so that the other goes on the opposite way.
  const ahead = k < points.length / 2, heading = sign(along.dot(points[k + (ahead ? 1 : -1)].clone().sub(points[k]))) * (ahead ? 1 : -1)
  for (const way of [1, -1]) for (let i = k + way; points[i]; i += way) {
    const move = points[i].clone().sub(points[i - way]), v = move.dot(along)
    out[i].copy(out[i - way]).add(move.addScaledVector(along, way * heading * Math.abs(v) - v))
  }
  return out.map((p, i) => p.lerp(points[i], bent))
}

/** How far along a path, 0 to 1, lies nearest to a place. Where it passes twice, the turn nearest to `now` is taken. */
export function nearest(points, { x, y }, now) {
  let best = now, least = Infinity
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], dx = points[i].x - a.x, dy = points[i].y - a.y
    const t = clamp(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)), share = (i - 1 + t) / (points.length - 1)
    const off = Math.hypot(a.x + t * dx - x, a.y + t * dy - y) + 4 * Math.abs(share - now)
    if (off < least) { least = off; best = share }
  }
  return best
}

/** The one of several ways that goes most in the direction of a pull, from where each part stands now. */
export function along(ways, { x, y }) {
  const fits = ({ path, share }) => Math.max(...[.1, -.1].map(by => {
    const to = share + by
    if (to < -.001 || to > 1.001) return -1
    const way = at(path, clamp(to)).sub(at(path, share)), far = way.length()
    return far ? (way.x * x + way.y * y) / far / Math.hypot(x, y) : -1
  }))
  return ways.reduce((best, way) => fits(way) > fits(best) ? way : best)
}

/** Where a part stays when it is let go at `share`. So near an end that it cannot be seen, it goes there. */
export function settle(points, share) {
  const here = at(points, share), k = share * (points.length - 1)
  const left = length([...points.slice(0, Math.ceil(k)), here]), right = length([here, ...points.slice(Math.floor(k) + 1)])
  return Math.min(left, right) > 4 ? share : left < right ? 0 : 1
}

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
 * Plays a part to its other end when it is clicked on the model or chosen in the list of buttons, lets it follow a
 * pointer that pulls it, and marks the one under the pointer. `before` is called before a part moves.
 * Make it after the controls that turn the view: a pull is kept from them.
 * `awaken` changes a person that cannot move for one that looks the same and can, and loads that one here.
 */
export function partControls({ canvas, camera, panel, draw, before, awaken, blocked = () => false }) {
  const row = panel.querySelector('#part-buttons'), group = panel.querySelector('#parts'), ray = new Raycaster(), spot = new Vector2()
  let list = [], root, body, still = false, frame, marked, over, looked, press, pull, handed, face, asleep = false, close = false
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

  /** The part that is seen at a place on the canvas, and where it was met. What stands in front of it hides it. */
  function hitAt(event) {
    const { clientX, clientY } = event
    const box = canvas.getBoundingClientRect()
    ray.setFromCamera(spot.set((clientX - box.left) / box.width * 2 - 1, 1 - (clientY - box.top) / box.height * 2), camera)
    if (face || body) {
      const limb = body?.hit(ray, camera, box, event), feature = face?.at(ray.ray, camera, box.height)
      // A hand may be in front of the face.
      return feature && (!limb || limb.head || limb.far > ray.ray.origin.distanceTo(feature.hit.point)) ? feature : limb
    }
    for (const hit of ray.intersectObject(root, true)) {
      let seen = true, part
      for (let node = hit.object; node; node = node.parent) { seen &&= node.visible; part ??= list.find(p => p.nodes.includes(node)) }
      if (seen) return part && { part, hit, pulls: part.once || part.run || part.pull === false ? [] : [part] }
    }
  }
  // A fingertip covers a small lever, so what is closest beside it counts too.
  function under(e) {
    let found = hitAt(e)
    if (!body && !face && e.pointerType === 'touch') for (let i = 0; !found && i < 16; i++) {
      const a = i * Math.PI / 4, r = i < 8 ? 9 : 18
      found = hitAt({ clientX: e.clientX + r * Math.cos(a), clientY: e.clientY + r * Math.sin(a) })
    }
    return found
  }

  function tell(part) {
    const { label, states, goal, between, rest } = part
    const now = () => between && goal === rest ? t(between) : goal > 0 && goal < 1 ? t('{0}% {1}', Math.round(100 * goal), t(states[1])) : t(states[+(goal > .5)])
    part.button.textContent = part.once ? counted(label) : `${counted(label)}: ${now()}`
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
    if (pull?.path) {
      // It comes after the pointer within a few frames, so that it never jumps.
      const { part, want } = pull, gap = want - part.share
      place(part, still || Math.abs(gap) < .001 ? want : part.share + gap * (1 - Math.exp(-Math.min(50, now - (pull.time ?? now - 16)) / 40)))
      pull.time = now
    }
    draw()
    if (moving.size || running.size || pull?.path && pull.part.share !== pull.want) frame = requestAnimationFrame(step)
    else if (pull) pull.time = undefined
  }
  /** Changes to the person that can move, with everything as it stood. Returns the same part of that one. */
  function wake({ name, button }) {
    const was = list.filter(({ goal, rest }) => goal !== rest), posed = body?.targets(), held = press, focused = document.activeElement === button
    if (!awaken?.()) return
    press = held
    if (posed) body?.pose(posed)
    for (const { name, goal, left } of was) { const now = list.find(p => p.name === name); if (now) { Object.assign(now, { goal, left }); place(now, goal); tell(now) } }
    const now = list.find(p => p.name === name && !p.asleep)
    if (focused) now?.button.focus()
    return now
  }
  function toggle(part) {
    if (blocked()) return
    if (part.asleep && !(part = wake(part))) return
    before()
    // The light of a marked part is a copy, and would not follow.
    mark(null)
    if (part.sound) ring()
    // One that was let go on the way goes to the nearer end.
    // One that is made between its ends goes round to both, and back there.
    if (part.between && !part.left) part.goal = part.goal === part.rest ? 1 : part.goal === 1 ? 0 : part.rest
    else if (!part.once) part.goal = +(part.left ? part.goal > .5 : part.goal <= .5)
    part.left = false
    running.delete(part)
    tell(part)
    if (still) { place(part, part.goal); return draw() }
    // A part that turns back halfway takes half the time.
    moving.set(part, { from: part.once ? 0 : part.share, seconds: part.once ?? Math.max(.2, (part.run ? 2.2 : SECONDS) * Math.abs(part.goal - part.share)) })
    frame ??= requestAnimationFrame(step)
  }

  function send(part, goal, seconds) {
    part.goal = goal
    tell(part)
    if (still) { place(part, goal); return draw() }
    moving.set(part, { from: part.share, seconds })
    frame ??= requestAnimationFrame(step)
  }

  /** The pointer has gone so far that this is a pull. */
  function take({ clientX, clientY }) {
    before()
    if (pull.pulls?.[0].asleep) {
      const { pulls, hit, side } = pull
      pull = null
      if (!wake(pulls[0])) return
      pull = { hit, side, pulls: pulls.map(({ name }) => list.find(p => p.name === name)) }
    }
    canvas.classList.add('pulling')
    window.addEventListener('keydown', giveUp, true)
    if (pull.drag) { pull.handle = pull.drag(press); return }
    const { width, height } = canvas.getBoundingClientRect(), { hit, side } = pull
    const ways = pull.pulls.map(part => ({ part, share: part.share, path: pullPath(part.way ? face.way(part, hit.point, side, part.share) : pathOf(part, hit, part.share), camera, { width, height }, part.share, part.least) }))
    const { part, path } = along(ways, { x: clientX - press.x, y: clientY - press.y })
    moving.delete(part)
    Object.assign(pull, { part, path, from: { share: part.share, goal: part.goal, left: part.left } })
    pull.want = part.share
    // The point that was taken hold of stays under the pointer.
    const held = at(pull.path, part.share)
    pull.off = { x: press.x - held.x, y: press.y - held.y }
  }
  function follow({ clientX, clientY }) {
    pull.want = nearest(pull.path, { x: clientX - pull.off.x, y: clientY - pull.off.y }, pull.want)
    pull.part.goal = pull.want
    pull.part.left = true
    tell(pull.part)
    frame ??= requestAnimationFrame(step)
  }
  /** Lets go of the part, where the pointer has brought it or where it was before. */
  function drop(back) {
    const was = pull
    pull = null
    canvas.classList.remove('pulling')
    window.removeEventListener('keydown', giveUp, true)
    if (was?.handle && back) { was.handle.cancel(); draw() }
    if (!was?.path) return
    const { part, from } = was
    if (back) {
      part.left = from.left
      return send(part, from.goal, .2)
    }
    const goal = settle(was.path, was.want)
    part.left = goal > 0 && goal < 1
    send(part, goal, .1)
  }
  function giveUp(e) {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopPropagation()
    press = null
    drop(true)
  }

  /** Puts every part where the model was made with it. Returns what opens them again. */
  function reset() {
    cancelAnimationFrame(frame)
    frame = null
    mark(null)
    if (pull?.drag) { press = null; drop() }
    const owner = body, restore = body?.reset()
    if (restore) draw()
    const was = list.filter(part => part.goal !== part.rest).map(part => [part, part.goal, part.left]), half = [...moving.keys()]
    if (pull?.path) { half.push(pull.part); pull.path = press = null; drop() }
    const put = (part, goal, left = false) => { part.goal = goal; part.left = left; place(part, goal); tell(part) }
    for (const part of new Set([...half, ...was.map(([part]) => part)])) { part.run?.(null); put(part, part.rest) }
    moving.clear()
    running.clear()
    if (was.length || half.length) draw()
    return () => {
      if (restore && body === owner) { restore(); draw() }
      for (const [part, goal, left] of was) if (list.includes(part)) { put(part, goal, left); if (part.run && goal && !still) { running.set(part, null); frame ??= requestAnimationFrame(step) } }
      if (was.length) draw()
    }
  }
  function clear() {
    if (pull) { pull.path = null; drop() }
    cancelAnimationFrame(frame)
    frame = null
    moving.clear()
    running.clear()
    if (marked) { const { meshes } = marked; marked = null; for (const [mesh, material, lit] of meshes) { mesh.material = material; for (const m of [lit].flat()) m.dispose() } }
    list = []
    root = body = face = press = null
    asleep = false
    point()
    row.replaceChildren()
    group.hidden = true
  }
  function load(kind, options, model, reduced) {
    clear()
    root = model.root
    body = bodyDrag(kind, options, root)
    still = reduced
    list = movingParts(kind, options, root)
    if (kind === 'human' || kind === 'child') {
      asleep = !humanFace(root)
      face = faceParts(root)
      if (face) list.push(...face.list)
    }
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
    offer()
  }
  // The parts of a face have their buttons when the face fills the view.
  function offer() {
    for (const part of list) part.button.hidden = !!part.face && !close
    group.hidden = list.every(part => part.button.hidden)
  }

  function point(part) { canvas.classList.toggle('on-part', !!part) }
  function look() {
    looked = null
    if (!over || press || (!list.length && !body) || blocked()) return
    const found = hitAt(over), part = found?.part
    point(found)
    mark(moving.has(part) ? null : part)
  }
  const leave = () => { over = null; point(); mark(null) }
  // Before the controls of the view hear of it. What they never see cannot turn the view.
  canvas.addEventListener('pointerdown', e => {
    if (handed) return
    if (pull && e.pointerId !== press?.id) {
      // A second finger: the part stays where it is, and both fingers go to the view.
      const { id, last } = press
      press = null
      drop()
      handed = true
      canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: id, pointerType: last.pointerType, isPrimary: true, clientX: last.clientX, clientY: last.clientY, button: 0, buttons: 1, bubbles: true, cancelable: true }))
      handed = false
      return
    }
    if ((!list.length && !body) || !e.isPrimary || e.button || e.ctrlKey || e.metaKey || e.shiftKey || blocked()) return
    // Along both sides the view can always be turned, also when a door fills the screen.
    const { left, width } = canvas.getBoundingClientRect()
    if (Math.abs(e.clientX - left - width / 2) > .42 * width) return
    const found = under(e)
    if (!found?.drag && !found?.pulls?.length) return
    e.stopImmediatePropagation()
    canvas.focus({ preventScroll: true })
    canvas.setPointerCapture(e.pointerId)
    pull = found
    begin(e)
  }, true)
  canvas.addEventListener('pointerdown', begin)
  function begin(e) {
    // A second finger makes it a pinch, and a pinch never ends in a click.
    press = (body || list.length) && e.isPrimary && !e.button ? { id: e.pointerId, x: e.clientX, y: e.clientY, steady: !handed, last: e } : press && { ...press, steady: false }
    if (e.pointerType !== 'mouse') leave()
  }
  canvas.addEventListener('pointermove', e => {
    if (press && e.pointerId === press.id && Math.hypot(e.clientX - press.x, e.clientY - press.y) > (STEADY[e.pointerType] ?? STEADY.mouse)) {
      const { steady } = press
      press.steady = false
      if (steady) { leave(); if (pull) take(e) }
    }
    if (press && e.pointerId === press.id) {
      press.last = e
      if (pull?.path) follow(e)
      if (pull?.handle) { pull.handle.move(e); draw() }
    }
    if (e.pointerType !== 'mouse' || e.buttons) return
    over = { clientX: e.clientX, clientY: e.clientY }
    looked ??= requestAnimationFrame(look)
  })
  canvas.addEventListener('pointerup', e => {
    if (e.pointerId !== press?.id) return
    const { steady } = press, click = pull?.click
    press = null
    drop()
    if (steady && click && !blocked()) { before(); click(); draw() }
    const found = steady && list.length && !blocked() && under(e)
    if (found) toggle(found.part)
  })
  canvas.addEventListener('pointercancel', () => { press = null; drop(); leave() })
  canvas.addEventListener('pointerleave', leave)
  return { load, clear, reset, asleep: () => asleep, reduce: v => { still = v }, close: v => { close = v; offer() } }
}

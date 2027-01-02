import { Plane, Raycaster, Vector2, Vector3 } from 'three'
import { trail } from '../src/track-gaits.js'

// Walking, weather and time on a piece of ground in the Studio. They write in its log, as a host would.

const long = 11
/** The movements of a piece, by seconds. Null puts it back as its settings say. */
export function trackMoves({ log, refresh, walk, settings }) {
  const inSnow = settings.surface === 'snow'
  let shown
  // `act` is called once for each of `steps` even steps, over the first eight seconds.
  const play = (steps, act) => seconds => {
    if (seconds === null) { if (shown !== undefined) walk(1); shown = undefined; return }
    const step = Math.min(steps, Math.floor(seconds % long/8*steps))
    if (step === shown) return
    if (shown === undefined || step < shown) { walk(1); shown = 0 }
    while (shown < step) act(++shown/steps)
    refresh()
  }
  const cross = seconds => { const at = seconds === null ? 1 : Math.min(1, seconds % long/8); shown = undefined; walk(at) }
  if (!inSnow) return { cross, rise: play(24, () => log.tick(log.time + log.rise*.22)) }
  const deep = log.deepAt(0, 0)
  return { cross, fall: play(16, () => log.change({ snow: .004 })), thaw: play(16, () => log.change({ melt: deep/15 })) }
}

const pace = { bicycle: 2.4, escooter: 2.4, car: 2.4, pony: 1.4, hedgehog: .35, duck: .5, bird: .4, cat: .9 }
/** A click on the ground sends whoever has been there to where it hits. `model` gives the piece that is shown, if it is one. */
export function walkByClick({ canvas, camera, model, draw, before }) {
  const ray = new Raycaster(), ground = new Plane(new Vector3(0, 1, 0)), hit = new Vector3()
  let from = null, piece = null, place, heading, queue = [], start = 0, running = false
  const step = now => {
    running = queue.length > 0 && model() === piece
    if (!running) return
    const gone = (now - start)/1000*(pace[piece.who.by] ?? 1.1)
    let any = false
    while (queue.length && queue[0][0] <= gone) { queue.shift()[1](piece.log); any = true }
    if (any) { piece.refresh(); draw() }
    requestAnimationFrame(step)
  }
  canvas.addEventListener('pointerdown', e => { from = e.isPrimary && !e.button ? [e.clientX, e.clientY] : null })
  canvas.addEventListener('pointerup', e => {
    const began = from, now = model()
    from = null
    if (!began || !now?.who || Math.hypot(e.clientX - began[0], e.clientY - began[1]) > 6) return
    const box = canvas.getBoundingClientRect()
    ray.setFromCamera(new Vector2((e.clientX - box.left)/box.width*2 - 1, 1 - (e.clientY - box.top)/box.height*2), camera)
    ground.constant = -now.log.deepAt(0, 0)
    const half = now.settings.size/2
    if (!ray.ray.intersectPlane(ground, hit) || Math.max(Math.abs(hit.x), Math.abs(hit.z)) > half + .1) return
    before()
    for (const [, lay] of queue) lay(piece.log)
    // The first one comes in from the side that is furthest from the click.
    if (now !== piece) { piece = now; place = [hit.x > 0 ? -half*.9 : half*.9, hit.z > 0 ? -half*.5 : half*.5]; heading = Math.atan2(hit.x - place[0], hit.z - place[1]) }
    const dx = hit.x - place[0], dz = hit.z - place[1], far = Math.hypot(dx, dz)
    if (far < .05) return
    const soft = Math.min(.4, far*.35), by = piece.who.by
    queue = trail({ ...piece.who, points: [place, [place[0] + Math.sin(heading)*soft, place[1] + Math.cos(heading)*soft], [hit.x, hit.z]], seed: Math.floor(far*1000), name: 'click-' + by })
    place = [hit.x, hit.z]
    heading = Math.atan2(dx, dz)
    start = performance.now()
    if (!running) requestAnimationFrame(step)
  })
}

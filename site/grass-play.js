import { Plane, Raycaster, Vector2, Vector3 } from 'three'

// Grazing and mowing in the Studio. They cut a generated piece of grass by its length map, as a host would.

/** The movements of a piece of grass, by seconds. Each ends with the grass grown back, and null puts it back at once. */
export function grassMoves({ length: map, refresh, settings }) {
  let before, last
  const size = map.width*map.cell, short = Math.min(.5, .02/settings.top), long = 10
  const play = (bites, cut) => seconds => {
    if (seconds === null) {
      if (before) { map.load(before); refresh() }
      before = last = null
      return
    }
    before ??= map.bytes.slice()
    const t = seconds % long, done = Math.min(bites, Math.floor(t/6*bites)), grown = Math.floor(Math.max(0, t - 7)*8)/24, now = done + grown
    if (now === last) return
    last = now
    map.load(before)
    for (let n = 0; n < done; n++) cut(n/bites, n)
    if (grown) { const full = before.slice(); map.grow(grown); map.load(map.bytes.map((v, i) => Math.min(v, full[i]))) }
    refresh()
  }
  return {
    graze: play(40, (_, n) => { const r = size*.3*Math.sqrt(n/40), a = n*2.4; map.cut(r*Math.cos(a), r*Math.sin(a), .09, short) }),
    mow: play(30, t => { const lane = Math.floor(t*3), along = t*3 - lane, side = lane % 2 ? -1 : 1, x = size*(lane - 1)*.3, from = -side*size*.55; map.mow([x, from], [x, from + side*size*1.1*(along + .1)], size*.155, Math.min(1, settings.mown ? .55 : .04/settings.top)) })
  }
}

/** A click on the grass takes a bite where it hits. `model` gives the piece that is shown, if it is one. */
export function grazeByClick({ canvas, camera, model, draw, before }) {
  const ray = new Raycaster(), ground = new Plane(new Vector3(0, 1, 0)), at = new Vector3()
  let from = null
  canvas.addEventListener('pointerdown', e => { from = e.isPrimary && !e.button ? [e.clientX, e.clientY] : null })
  canvas.addEventListener('pointerup', e => {
    const start = from, piece = model()
    from = null
    if (!start || !piece?.refresh || Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 6) return
    const box = canvas.getBoundingClientRect(), { length: map, settings } = piece
    ray.setFromCamera(new Vector2((e.clientX - box.left)/box.width*2 - 1, 1 - (e.clientY - box.top)/box.height*2), camera)
    // Long grass is hit near its top, and not at the ground behind it.
    ground.constant = -settings.height*.6
    if (!ray.ray.intersectPlane(ground, at)) return
    before()
    if (map.cut(at.x, at.z, .09 + .2*settings.height, Math.min(.5, .02/settings.top))) { piece.refresh(); draw() }
  })
}

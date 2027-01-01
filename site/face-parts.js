import { Box3, Matrix4, Ray, Vector3 } from 'three'
import { expressionRanges, gazeRange, humanFace } from '../src/human-face.js'

// How far apart the eyes have to be on the screen, in pixels, before a pointer can choose between them and the mouth.
const CLOSE = 45
// Seen from further aside or behind than this, a face cannot be pulled.
const FACING = .35
// The eyes of an adult are this far apart. Everything else in a face is measured from them.
const EYES = .062

/** Where the eyes and the mouth are, in the head that carries them. Null for a figure whose face cannot be found. */
function places(root) {
  const head = root.getObjectByName('head') ?? root, at = new Vector3()
  root.updateMatrixWorld(true)
  const own = p => root.worldToLocal(p), eyes = [new Box3(), new Box3()], mouth = new Box3(), surface = name => root.getObjectByName(name)
  const each = (mesh, use) => { for (let i = 0; i < mesh.geometry.attributes.position.count; i++) use(own(mesh.localToWorld(mesh.getVertexPosition(i, at)))) }
  if (surface('Eyes')?.isMesh) each(surface('Eyes'), p => eyes[+(p.x > 0)].expandByPoint(p))
  else for (const [i, name] of ['rightEye', 'leftEye'].entries()) if (surface(name)) eyes[i].expandByPoint(own(surface(name).getWorldPosition(at)))
  if (eyes.some(box => box.isEmpty())) return null
  const [right, left] = eyes.map(box => box.getCenter(new Vector3())), unit = (left.x - right.x) / EYES
  if (surface('Mouth')?.isMesh) each(surface('Mouth'), p => mouth.expandByPoint(p))
  const middle = mouth.isEmpty() ? new Vector3(0, (left.y + right.y) / 2 - .072 * unit, left.z + .012 * unit) : mouth.getCenter(new Vector3()).setX((left.x + right.x) / 2)
  const into = head.matrixWorld.clone().invert().multiply(root.matrixWorld)
  return { head, unit, eye: (left.x - right.x) / 2, middle: (left.x + right.x) / 2, level: (left.y + right.y) / 2, mouth: middle, front: Math.max(...eyes.map(box => box.max.z)), into, back: into.clone().invert() }
}

/**
 * What can be pulled in a face, for a figure with or without live expressions. One without is `asleep`: its parts have
 * places but nothing to move. `at` tells what lies under a point on the figure: the part that a click plays, and
 * those that a pull chooses between by its direction.
 */
export function faceParts(root) {
  const found = places(root)
  if (!found) return null
  const { head, unit, eye, middle, level, mouth, front, into, back } = found, face = humanFace(root), asleep = !face
  const was = face?.get() ?? {}, [lowest, highest] = expressionRanges.browLift, mm = unit / 1000
  // The way is given in millimetres in the face of an adult, and is pulled along at least this many pixels.
  const part = (name, label, states, rest, set, way, more) => ({ name, label, nodes: [], states, rest, set: face ? set : () => {}, asleep, least: 90, face: true, ...more,
    way: way && (side => [[0, 0, 0], way].map(([x, y, z]) => new Vector3(side * x * mm, y * mm, z * mm))) })
  const express = name => v => face.set({ [name]: v })
  let shut = was.blink ?? 0
  const jaw = part('Chin', 'Mouth', ['closed', 'open'], was.speech ?? 0, express('speech'), [0, -7, -2])
  const smile = part('MouthCorner', 'Smile', ['none', 'wide'], was.smile ?? 0, express('smile'), [5.5, 8, -3])
  const lips = part('Lips', 'Lips', ['relaxed', 'puckered'], was.pucker ?? 0, express('pucker'), [-7.6, 0, 2.5])
  const brows = part('Brow', 'Brows', ['lowered', 'raised'], ((was.browLift ?? 0) - lowest) / (highest - lowest),
    v => face.set({ browLift: lowest + v * (highest - lowest) }), [0, 8.4, 0], { between: 'level' })
  const lids = part('Eyelid', 'Eyelids', ['open', 'closed'], shut, v => { shut = v; face.set({ blink: v }) }, [0, -11, 0])
  // Toward the figure's own left is to the right of who looks at it.
  const gaze = part('Eye', 'Eyes', ['to their right', 'to their left'], .5, v => face.look((2 * v - 1) * gazeRange.side), [7, 0, 0], { between: 'ahead', oneWay: true })
  const blink = part('Blink', 'Blink', ['', ''], 0, v => face.set({ blink: shut + (1 - shut) * (v % 1 ? Math.sin(Math.PI * v) : 0) }), null, { once: .35 })
  // A face is flat at the eyes and round at the mouth. Each step meets the plane at the depth of the last place.
  const near = new Ray(), turn = new Matrix4()
  function meet(ray) {
    head.updateWorldMatrix(true, false)
    near.copy(ray).applyMatrix4(turn.copy(head.matrixWorld).invert()).applyMatrix4(back)
    if (-near.direction.z < FACING) return null
    const p = new Vector3()
    for (let i = 0, z = front; i < 4; i++) {
      near.at((z - near.origin.z) / near.direction.z, p)
      const x = (p.x - middle) / mm, up = (p.y - level) / mm, t = Math.min(1, Math.max(0, (-20 - up) / 30))
      z = front + mm * ((1 - t) * Math.min(9, Math.max(0, up / 2)) + t * (15 - 11 * Math.min(1, Math.abs(x) / 27) ** 2))
    }
    return head.localToWorld(p.applyMatrix4(into))
  }
  const at = new Vector3(), list = [jaw, smile, lips, brows, lids, gaze, blink]

  return {
    list,
    /** What a ray meets on the face, and where. Measured on a simple surface, since a figure has too many triangles for every move of a pointer. Hair and glasses in front are no hindrance. */
    at(ray, camera, height) {
      const point = meet(ray)
      if (!point) return null
      head.updateWorldMatrix(true, false)
      const apart = EYES * unit * height / 2 * camera.projectionMatrix.elements[5] / camera.position.distanceTo(point)
      if (apart < CLOSE) return null
      at.copy(point)
      head.worldToLocal(at).applyMatrix4(back)
      const x = at.x - middle, side = x < 0 ? -1 : 1, aside = Math.abs(x) / mm, up = (at.y - level) / mm, lip = (at.y - mouth.y) / mm
      const within = (v, far) => Math.abs(v) < far
      const pick = (click, ...pulls) => ({ part: click, pulls, side, hit: { point } })
      if (within(aside - 27, 15) && within(lip, 14)) return pick(smile, smile, lips)
      if (within(aside - eye / mm, 18) && within(up, 12)) return pick(blink, lids, gaze)
      if (within(aside - eye / mm, 26) && up >= 12 && up < 34) return pick(brows, brows)
      if (aside < 27 && lip < 8 && lip > -56) return pick(jaw, jaw)
      return null
    },
    /** The way of a part from a point on the face, as places in the world. */
    way(part, point, side, share, steps = 40) {
      head.updateWorldMatrix(true, false)
      const from = head.worldToLocal(point.clone()).applyMatrix4(back), [, end] = part.way(part.oneWay ? 1 : side)
      return Array.from({ length: steps + 1 }, (_, i) => head.localToWorld(from.clone().addScaledVector(end, i / steps - share).applyMatrix4(into)))
    }
  }
}

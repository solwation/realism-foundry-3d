// Reads a cat's face and body from its geometry the way they were read from photographs: the face from in front and a
// little above, in distances between the pupils, and the standing body from the side, in heights of its back. Usage: node tools/cat-face.js [breed …]
import { pathToFileURL } from 'node:url'
import { BufferGeometry, DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three'
import { cat } from '../src/cat.js'

/** Averages over upright portraits in the Oxford-IIIT Pet set, as measured for issues #433, #436, #437, #438 and #440. `rise` is the height of the
 * ear tips over the eyes of four house cats (COCO 2017: 1.41, 1.43, 1.44 and 1.58), as measured for issue #435. */
export const portraits = {
  shorthair: { eye: .44, face: 2.31, ears: 2.56, rise: 1.47, nose: .69 },
  siamese: { eye: .38, face: 2.24, ears: 2.43, nose: .7 },
  british: { eye: .36, face: 2.57, ears: 2.38, nose: .49 }, // British Shorthair 111, 119, 128 and 135, issue #437
  // A long coat hides the width of the face.
  'maine-coon': { eye: .41, ears: 2.63, nose: .69 },
  persian: { eye: .37, ears: 2.54, nose: .28 },
  // Six cats in YFCC100M whose owners call them Norwegian Forest Cats, for issue #439: eye .385 .42 .43 .36 .35 .38, nose .57 .51 .61 .84 .73 .68,
  // and five of them: ears 2.61 2.53 2.57 2.34 2.42, rise 1.32 1.18 1.45 1.77 1.52, wedge .77 .79 .78 .86 .83. The ruff hides the width of the face.
  norwegian: { eye: .39, ears: 2.49, rise: 1.45, nose: .66, wedge: .8 },
  // Sphynx 82, 116, 173, 252, 125 and 40 of that set, for issue #441: eye .39 .36 .37 .42 .40 .41, face 1.64 1.69 1.65 1.84 1.79 1.69,
  // ears 2.72 2.41 2.55 2.17 – 2.27, rise 1.49 1.72 1.41 1.56 – 1.52, nose .63 .74 .53 .49 .59 .62.
  sphynx: { eye: .39, face: 1.72, ears: 2.42, rise: 1.54, nose: .6 }
}
/** The mean of four kittens in the same set (Bengal 194 and 196, Ragdoll 105 and 106), for issue #442: eye .45 .40 .42 .41,
 * ears 2.84 2.96 2.93 2.84, rise 1.5 1.69 1.6 1.58, nose .66 .59 .55 .47. Their ages are not stated; they look six to ten weeks old. */
export const kittens = { shorthair: { eye: .42, ears: 2.89, rise: 1.59, nose: .57 } }
/** Averages over four standing house cats from the side (COCO 2017, issue #435): the depth of the trunk halfway between the
 * legs (.55, .60, .64 and .70) and the width of the middle of the forearm (.12, .13, .13 and .16). */
export const profiles = {
  shorthair: { depth: .62, forearm: .135 },
  // Four standing cats in YFCC100M, issue #439, with the coat: .71, .64, .66 and .77.
  norwegian: { furred: .7 },
  // Sphynx 3, 237, 243, 192 and 233 of the Oxford-IIIT Pet set, issue #441: .45, .52, .51, .45 and .47. The forearm of four: .125, .135, .11 and .105.
  sphynx: { depth: .48, forearm: .12 }
}

// Only the triangles round the eye, as plain points in the world, so that the rays have little to meet.
function patch(m, at) {
  const index = m.geometry.index, P = [], v = [0, 1, 2].map(() => new Vector3())
  for (let i = 0; i < index.count; i += 3) {
    v.forEach((p, k) => m.getVertexPosition(index.getX(i + k), p).applyMatrix4(m.matrixWorld))
    if (v[0].distanceTo(at) < .03) v.forEach(p => P.push(...p.toArray()))
  }
  return Object.assign(new Mesh(new BufferGeometry().setAttribute('position', new Float32BufferAttribute(P, 3)), new MeshBasicMaterial({ side: DoubleSide })), { name: m.name })
}

/** The widths of an open eye, the face below the eyes and the ear tips, how high the ear tips stand, and the nose below the line of the eyes, all in pupil distances.
 * `wedge` is the triangle of the head: from the outer base of an ear to the chin, in distances between those bases. `pupils` is that distance in centimetres. */
export function faceOf(options = {}, above = 22, far = 1.5) {
  const { root, joints } = cat({ ...options, detail: 'full', meshes: 'parts' }), get = name => root.getObjectByName(name), v = new Vector3()
  root.updateMatrixWorld(true)
  const coat = get('Coat'), names = coat.skeleton.bones.map(b => b.name)
  const pupil = name => {
    const m = get(name), p = m.geometry.attributes.position, sum = new Vector3(), count = Math.floor(p.count/14) // the first ring
    for (let i = 0; i < count; i++) sum.add(v.fromBufferAttribute(p, i))
    return sum.divideScalar(count).applyMatrix4(m.matrixWorld)
  }
  const left = pupil('EyeLeft'), right = pupil('EyeRight'), middle = left.clone().add(right).divideScalar(2), a = above*Math.PI/180
  const camera = new PerspectiveCamera(10, 1, .01, 10)
  camera.position.set(0, Math.sin(a), Math.cos(a)).multiplyScalar(far).add(middle)
  camera.lookAt(middle)
  camera.updateMatrixWorld(true)
  const seen = p => { const { x, y } = p.clone().project(camera); return [x, y] }, [lx, ly] = seen(left), P = lx - seen(right)[0]
  const share = (m, i, bones) => { const { skinIndex: index, skinWeight: weight } = m.geometry.attributes; let sum = 0; for (let k = 0; k < 4; k++) if (bones.test(names[index.getComponent(i, k)])) sum += weight.getComponent(i, k); return sum }
  const each = (m, use) => { for (let i = 0; i < m.geometry.attributes.position.count; i++) { m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld); use(...seen(v), i) } }
  let face = 0, top = -Infinity, tip = 0, nose = 0, count = 0, chin = Infinity
  const edge = []
  for (const m of [coat, get('Fur')]) if (m) each(m, (x, y, i) => {
    const ear = share(m, i, /^Ear/), up = (y - ly)/P
    if (m === coat && ear > .5 && x > 0 && y > top) [top, tip] = [y, x]
    if (m === coat && ear > .5 && x > 0) edge.push([x, y])
    if (m === coat && Math.abs(x) < .2*P && share(m, i, /Jaw/) > .5) chin = Math.min(chin, y)
    if (ear < .02 && share(m, i, /Head|Jaw/) > .6 && up < .15 && up > -1.3) face = Math.max(face, x)
  })
  const low = Math.min(...edge.map(p => p[1])), base = edge.filter(p => p[1] < low + .3*(top - low)).reduce((a, p) => p[0] > a[0] ? p : a)
  // The leather of the nose: well in front of the eyes, or the foremost skin on a flat face.
  const skin = get('Skin')
  let tipOf = -Infinity
  each(skin, (x, y, i) => { if (share(skin, i, /Head/) > .5) tipOf = Math.max(tipOf, v.z) })
  each(skin, (x, y, i) => { if (share(skin, i, /Head/) > .5 && v.z > Math.min(middle.z + .012, tipOf - .008)) { nose += y; count++ } })
  // The open eye is what a ray from the camera meets first.
  const ray = new Raycaster(), near = [get('EyeLeft'), coat, ...['UpperLidLeft', 'LowerLidLeft'].flatMap(name => joints[name].children.filter(m => m.isMesh))].map(m => patch(m, left)), step = .018
  let from = Infinity, to = -Infinity
  for (let i = -18; i <= 18; i++) for (let j = -8; j <= 8; j++) {
    ray.setFromCamera(new Vector2(lx + i*step*P, ly + j*.03*P), camera)
    if (ray.intersectObjects(near, false)[0]?.object.name === 'EyeLeft') [from, to] = [Math.min(from, i), Math.max(to, i)]
  }
  return { pupils: 100*left.distanceTo(right), eye: (to - from + 1)*step, face: 2*face/P, ears: 2*tip/P, rise: (top - ly)/P, nose: (ly - nose/count)/P, wedge: Math.hypot(base[0], base[1] - chin)/(2*base[0]) }
}

/** The depth of the standing trunk without (`depth`) and with its hair (`furred`), and the width of the forearm, in heights of the back. */
export function sideOf(options = {}) {
  const { root, joints } = cat({ ...options, detail: 'full', meshes: 'parts' }), coat = root.getObjectByName('Coat'), v = new Vector3(), points = []
  root.updateMatrixWorld(true)
  for (let i = 0; i < coat.geometry.attributes.position.count; i++) points.push(coat.getVertexPosition(i, v).applyMatrix4(coat.matrixWorld).toArray())
  const at = name => joints[name].getWorldPosition(new Vector3()), elbow = at('ForearmLeft'), wrist = at('WristLeft'), z = (wrist.z + at('HockLeft').z)/2, y = (elbow.y + wrist.y)/2
  const range = (list, k) => { const all = list.map(p => p[k]); return [Math.min(...all), Math.max(...all)] }
  const [bottom, top] = range(points.filter(p => Math.abs(p[2] - z) < .008), 1), [back, front] = range(points.filter(p => p[0] > 0 && Math.abs(p[1] - y) < .006 && Math.abs(p[2] - (elbow.z + wrist.z)/2) < .04), 2)
  // A long coat is measured with its hair, as on a photograph. The last hairs stand alone and do not count.
  const hair = root.getObjectByName('Fur'), heights = []
  if (hair) for (let i = 0; i < hair.geometry.attributes.position.count; i++) { hair.getVertexPosition(i, v).applyMatrix4(hair.matrixWorld); if (Math.abs(v.z - z) < .008) heights.push(v.y) }
  heights.sort((a, b) => a - b)
  const low = heights[Math.floor(.03*heights.length)] ?? bottom, high = heights[Math.floor(.97*heights.length)] ?? top
  return { depth: (top - bottom)/top, forearm: (front - back)/top, furred: (Math.max(top, high) - Math.min(bottom, low))/Math.max(top, high) }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) for (const breed of process.argv.length > 2 ? process.argv.slice(2) : ['shorthair']) console.log(breed, Object.entries({ ...faceOf({ breed }), ...sideOf({ breed }) }).map(([name, x]) => `${name} ${x.toFixed(2)}`).join(', '))

import assert from 'node:assert/strict'
import test from 'node:test'
import { BufferAttribute, BufferGeometry, DoubleSide, Euler, Mesh, MeshBasicMaterial, Quaternion, Raycaster, Vector3 } from 'three'
import { figurePart } from '../src/merged-figure.js'
import { child, human } from '../src/people.js'

const rad = Math.PI/180, spots = [[1/3, 1/3, 1/3], [.6, .2, .2], [.2, .6, .2], [.2, .2, .6]]
/** A part with its vertices where the bones put them now. */
function posed(root, name) {
  const part = figurePart(root, name), own = root.getObjectByName(name), figure = own ?? root.getObjectByName('Figure'), first = own ? 0 : figure.userData.parts[name][0]
  const { count } = part.geometry.attributes.position, at = new Float32Array(3*count), p = new Vector3()
  for (let i = 0; i < count; i++) figure.getVertexPosition(first + i, p).applyMatrix4(figure.matrixWorld).toArray(at, 3*i)
  return new BufferGeometry().setAttribute('position', new BufferAttribute(at, 3)).setIndex(part.geometry.index)
}

/** The area in cm² of the skin round the left shoulder that is under the shirt at rest and comes out through it in a pose. */
function exposed(root, poses) {
  const bone = name => root.getObjectByName('left' + name), skin = figurePart(root, 'Skin'), { skinIndex, skinWeight } = skin.geometry.attributes, index = skin.geometry.index.array
  const near = ['UpperArm', 'Shoulder'].map(name => skin.skeleton.bones.indexOf(bone(name)))
  const held = i => [0, 1, 2, 3].reduce((sum, k) => sum + (near.includes(skinIndex.getComponent(i, k)) ? skinWeight.getComponent(i, k) : 0), 0)
  const all = Array.from({ length: index.length/3 }, (_, t) => index.subarray(3*t, 3*t + 3)).filter(corners => corners.some(i => held(i) > .1)), ray = new Raycaster()
  const look = (pose, use) => {
    const [ahead, out, twist] = pose, arm = bone('UpperArm')
    arm.quaternion.setFromEuler(new Euler(-ahead*rad, 0, out*rad)).multiply(new Quaternion().setFromAxisAngle(bone('LowerArm').position.clone().normalize(), twist*rad))
    root.updateMatrixWorld(true)
    const cloth = ['Shirt', 'Bindings'].map(name => new Mesh(posed(root, name), new MeshBasicMaterial({ side: DoubleSide }))), { position } = posed(root, 'Skin').attributes
    const hit = (from, way, far) => { ray.set(from, way); ray.far = far; return ray.intersectObjects(cloth).length > 0 }
    all.forEach((corners, t) => {
      const [a, b, c] = Array.from(corners, i => new Vector3().fromBufferAttribute(position, i)), normal = b.clone().sub(a).cross(c.clone().sub(a)), area = normal.length()/2
      if (area < 1e-9) return
      normal.normalize()
      spots.forEach(([u, v, w], k) => use(4*t + k, new Vector3().addScaledVector(a, u).addScaledVector(b, v).addScaledVector(c, w), normal, hit, area/4))
    })
  }
  const covered = new Set()
  look([0, 0, 0], (key, p, normal, hit) => { if (hit(p, normal, .04)) covered.add(key) })
  assert.ok(covered.size > 200, 'skin under the shirt: ' + covered.size)
  return poses.map(pose => {
    let sum = 0
    look(pose, (key, p, normal, hit, area) => { if (covered.has(key) && !hit(p, normal, .1) && hit(p, normal.clone().negate(), .03)) sum += area*1e4 })
    return sum
  })
}

test('an upper arm that turns about itself leaves the shoulder under the shirt (#315)', () => {
  const poses = [[60, 0, 46], [60, 0, 70], [30, 40, 70]]
  for (const [make, options] of [[human, { figure: 1, detail: 'low', meshes: 'merged' }], [human, { figure: 1, detail: 'medium' }], [human, { figure: 0, detail: 'medium' }], [human, { figure: 1, detail: 'high' }], [child, { detail: 'medium' }]])
    exposed(make({ skeleton: 'humanoid', top: 't-shirt', ...options }).root, poses).forEach((area, i) => assert.ok(area < .5, `${make.name} ${JSON.stringify(options)} at ${poses[i]}: ${area.toFixed(1)} cm²`))
})

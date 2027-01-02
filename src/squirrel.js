import * as THREE from 'three'
import { squirrelRigGeometry, SQUIRREL_JOINTS, TAIL } from './squirrel-coat.js'

// Lunden joint order and pivots, in metres relative to the parent.
const layout = [
  [-1, 0, 0, 0],
  [0, 0, 0.075, -0.065],
  [1, 0, 0.02, 0.065],
  [2, 0, 0.02, 0.055],
  [3, 0, 0.02, 0.038],
  [4, 0, -0.012, 0.045],
  [4, 0.021, 0.028, -0.01],
  [4, -0.021, 0.028, -0.01],
  [3, 0.026, -0.045, 0.015],
  [8, 0, -0.03, 0.015],
  [9, 0, -0.025, 0.01],
  [3, -0.026, -0.045, 0.015],
  [11, 0, -0.03, 0.015],
  [12, 0, -0.025, 0.01],
  [1, 0.04, -0.015, 0.005],
  [14, 0, -0.05, 0.015],
  [1, -0.04, -0.015, 0.005],
  [16, 0, -0.05, 0.015],
  ...TAIL.rest.map(([y, z], i) =>
    i ? [17 + i, 0, y - TAIL.rest[i - 1][0], z - TAIL.rest[i - 1][1]] : [1, 0, 0, -0.035],
  ),
]
const coats = {
  summer: { colours: { back: 0x7a4428, flank: 0x8c5230, leg: 0x91573a, face: 0x875339, belly: 0xe9ddc9, ear: 0xa08473, tail: 0x74391f, tailRoot: 0x4a2617, tip: 0xa56f48, tuft: 0x4b291b, eye: 0x0d0a09, nose: 0x4a332c, claw: 0x2b2320, whisker: 0x2e2420 } },
  winter: { winter: true, colours: { back: 0x6d6159, flank: 0x7d6656, leg: 0x85573f, face: 0x796152, belly: 0xf0e9dd, ear: 0x9b8b81, tail: 0x5f3b2c, tailRoot: 0x3c261e, tip: 0x957766, tuft: 0x42291f, eye: 0x0d0a09, nose: 0x4a332c, claw: 0x2b2320, whisker: 0x2e2420 } },
}

// Local X angles in radians. The back feet stay planted as the torso rises.
const sit = { Haunch: -0.91, Head: 0.68, Thigh_L: 0.91, Thigh_R: 0.91, Tail_0: 0.61 }
const poses = {
  standing: {},
  sitting: { ...sit, Arm_L: -0.23, Arm_R: -0.23, Forearm_L: -0.48, Forearm_R: -0.48 },
  holding: { ...sit, Head: 0.88, Arm_L: -0.54, Arm_R: -0.54, Forearm_L: -1.03, Forearm_R: -1.03 },
  hop: { Arm_L: -0.87, Arm_R: -0.87, Thigh_L: 0.84, Thigh_R: 0.84, Tail_0: -0.43, Tail_2: -0.28 },
  ascending: { Root: -Math.PI / 2, Arm_L: -0.32, Arm_R: 0.19, Thigh_R: 0.32, Thigh_L: -0.19, Tail_0: -0.55 },
  descending: { Root: Math.PI / 2, Arm_L: 0.19, Arm_R: -0.32, Thigh_L: 0.32, Thigh_R: -0.19, Tail_0: -0.55 },
}
export function squirrel({ coat = 'summer', detail = 'full', pose = 'standing' } = {}) {
  if (!Object.hasOwn(coats, coat) || !Object.hasOwn(poses, pose) || !['full', 'light'].includes(detail))
    throw Error('Unknown squirrel option')
  const root = new THREE.Group()
  root.name = 'Red squirrel'
  const mesh = new THREE.SkinnedMesh(
    squirrelRigGeometry(coats[coat], detail === 'light'),
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }),
  )
  mesh.name = 'Squirrel_Mesh'
  root.add(mesh)
  const bones = SQUIRREL_JOINTS.map((name) => Object.assign(new THREE.Bone(), { name }))
  layout.forEach(([parent, x, y, z], i) => {
    bones[i].position.set(x, y, z)
    ;(bones[parent] ?? root).add(bones[i])
  })
  root.updateMatrixWorld(true)
  mesh.bind(new THREE.Skeleton(bones))
  for (const bone of bones) bone.rotation.x = poses[pose][bone.name.slice(6)] ?? 0
  if (pose === 'holding') {
    for (const i of [9, 12]) bones[i].rotation.z = i === 9 ? -0.38 : 0.38
    const nut = new THREE.Mesh(
      new THREE.SphereGeometry(0.014, 12, 8),
      new THREE.MeshStandardMaterial({ color: 0x773819, roughness: 0.55 }),
    )
    nut.name = 'Hazelnut'
    nut.scale.y = 1.12
    nut.position.set(0, -0.003, 0.182)
    bones[1].add(nut)
  }
  root.updateMatrixWorld(true)
  mesh.computeBoundingSphere()
  mesh.computeBoundingBox()
  const bounds = new THREE.Box3().setFromObject(root, true)
  root.position.y = -bounds.min.y
  if (pose === 'ascending') root.position.z = -bounds.max.z
  if (pose === 'descending') root.position.z = -bounds.min.z
  root.updateMatrixWorld(true)
  return { root, mesh, bones }
}

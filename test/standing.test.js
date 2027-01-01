import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, MathUtils, Vector3 } from 'three'
import { child, human } from '../src/people.js'

const plain = { skeleton: 'humanoid', detail: 'low', hair: 'none' }
const joint = (root, name) => { let bone; root.traverse(o => { if (o.isBone && o.name === name) bone ??= o }); return bone.getWorldPosition(new Vector3()) }
const ring = (root, name, y, near) => {
  const { position } = root.getObjectByName(name).geometry.attributes, z = []
  for (let i = 0; i < position.count; i++) if (position.getX(i) > .02 && Math.abs(position.getY(i) - y) < near) z.push(position.getZ(i))
  return (Math.min(...z) + Math.max(...z))/2
}

test('adults and children stand with nearly straight legs at every height and build', () => {
  const people = [[human, { figure: 0 }], [human, { figure: 1 }], [human, { height: 1.5 }], [human, { height: 2, weight: 1 }], [human, { weight: -1, age: 85 }], [human, { muscle: 1 }],
    [child, { age: 4 }], [child, { age: 9 }], [child, { age: 14, weight: 1 }]]
  for (const [make, options] of people) {
    const { root: figure } = make({ ...plain, ...options })
    figure.updateMatrixWorld(true)
    for (const side of ['left', 'right']) {
      const [hip, knee, ankle] = ['UpperLeg', 'LowerLeg', 'Foot'].map(name => joint(figure, side + name)), bend = MathUtils.radToDeg(knee.clone().sub(hip).angleTo(ankle.clone().sub(knee)))
      assert.ok(bend > 3 && bend < 6.5, `${JSON.stringify(options)} ${side} ${bend}`)
      // Still bent forwards, so that a knee folds the right way.
      assert.ok(knee.z > (hip.z + ankle.z)/2)
    }
    assert.ok(Math.abs(new Box3().setFromObject(figure, true).min.y) < 1e-3)
  }
})

test('the trousers and the bare leg follow the knee, and the hands stay', () => {
  for (const [name, options] of [['Trousers', {}], ['Legs', { trousers: 'none' }]]) {
    const { root } = human({ ...plain, ...options })
    root.updateMatrixWorld(true)
    const knee = joint(root, 'leftLowerLeg'), hand = joint(root, 'leftHand')
    assert.ok(Math.abs(ring(root, name, knee.y, .03) - knee.z) < .03, `${name} ${ring(root, name, knee.y, .03)} ${knee.z}`)
    assert.ok(hand.z > knee.z - .01, 'the hand hangs at the front of the thigh')
  }
})

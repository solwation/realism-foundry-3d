import test from 'node:test'
import assert from 'node:assert/strict'
import { Box3, Raycaster, Vector3 } from 'three'
import { chalkboard, chalkLayout } from '../src/chalkboard.js'
import { CAP, chalkStrokes, chalkText } from '../src/chalk-hand.js'

const near = (a, b, e = 1e-5) => assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`)
const stands = ['none', 'plinth', 'easel', 'hook']
const meshes = root => root.getObjectsByProperty('isMesh', true)
const triangles = root => meshes(root).reduce((sum, { geometry: g }) => sum + (g.index?.count ?? g.attributes.position.count) / 3, 0)
const pixels = board => board.map.image.data
// How much of the slate is chalk, in a part of its height.
function chalked({ map: { image: { width, height, data } } }, from = 0, to = 1) {
  let n = 0
  for (let i = Math.floor(from * height) * width; i < Math.floor(to * height) * width; i++) if (data[4 * i] > 150) n++
  return n
}

test('the board stands on its base at the stated size, with the same parts in both details', () => {
  for (const stand of stands) {
    const all = ['full', 'light'].map(detail => chalkboard({ stand, detail, width: .24, height: .5 }).root)
    for (const root of all) {
      const box = new Box3().setFromObject(root, true)
      near(box.min.y, 0)
      const frame = new Box3().setFromObject(chalkboard({ width: .24, height: .5 }).root, true).getSize(new Vector3())
      near(frame.x, .24)
      near(frame.y, .5)
      root.updateMatrixWorld(true)
    }
    const [full, light] = all
    assert.deepEqual(meshes(light).map(m => m.name), meshes(full).map(m => m.name))
    for (const [i, a] of meshes(full).entries()) {
      const b = meshes(light)[i], [p, q] = [a, b].map(m => new Box3().setFromObject(m, true))
      a.matrixWorld.elements.forEach((n, k) => near(n, b.matrixWorld.elements[k], 1e-3))
      for (const end of ['min', 'max']) assert.ok(p[end].distanceTo(q[end]) < .004, `${stand} ${a.name} ${end}`)
    }
  }
})

test('a phone gets at most 400 triangles and a small texture', () => {
  for (const stand of stands) {
    for (const width of [.1, 1.2]) {
      const { root, map } = chalkboard({ stand, width, detail: 'light', text: '' })
      assert.ok(triangles(root) <= 400, `${stand}: ${triangles(root)}`)
      assert.ok(Math.max(map.image.width, map.image.height) === 512)
      for (const { material } of meshes(root)) assert.ok(!material.roughnessMap)
    }
    assert.ok(triangles(chalkboard({ stand, text: '' }).root) < 4000)
  }
})

test('faces look outward and normals are sound', () => {
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3()
  for (const stand of stands) for (const detail of ['full', 'light']) for (const size of [{}, { width: .1, height: .1 }, { width: 1.2, height: .3 }]) {
    for (const { name, geometry: g } of meshes(chalkboard({ stand, detail, text: '', ...size }).root)) {
      const { position, normal } = g.attributes, at = i => g.index ? g.index.getX(i) : i
      let bad = 0
      for (let i = 0; i < position.count; i++) near(n.fromBufferAttribute(normal, i).length(), 1, 1e-3)
      for (let i = 0; i < (g.index?.count ?? position.count); i += 3) {
        const [p, q, r] = [at(i), at(i + 1), at(i + 2)]
        a.fromBufferAttribute(position, p); b.fromBufferAttribute(position, q).sub(a); c.fromBufferAttribute(position, r).sub(a)
        b.cross(c)
        if (b.length() < 1e-12) continue
        n.fromBufferAttribute(normal, p).add(c.fromBufferAttribute(normal, q)).add(c.fromBufferAttribute(normal, r))
        if (b.dot(n) < 0) bad++
      }
      assert.equal(bad, 0, `${stand} ${detail} ${name}`)
    }
  }
})

test('the easel stands on three feet, carries the board and folds flat', () => {
  for (const detail of ['full', 'light']) for (const [width, height] of [[.3, .4], [.1, .1], [1.2, .3], [.15, 1.2]]) {
    const { root, strut } = chalkboard({ stand: 'easel', detail, width, height, text: '' })
    root.updateMatrixWorld(true)
    for (const name of ['Legs', 'Strut']) near(new Box3().setFromObject(root.getObjectByName(name), true).min.y, 0, 1e-4)
    // The board's lower edge is on the ledge.
    const board = root.getObjectByName('Board'), easel = root.getObjectByName('Easel')
    near(board.position.distanceTo(easel.position), 0)
    // The hinge is on the easel, behind the bar.
    const pin = easel.worldToLocal(strut.getWorldPosition(new Vector3())), bar = new Box3().setFromBufferAttribute(root.getObjectByName('Legs').geometry.attributes.position)
    near(pin.z, bar.min.z, 1e-4)
    near(strut.rotation.x, strut.userData.open)
    strut.rotation.x = strut.userData.folded
    strut.updateMatrixWorld(true)
    const { position } = strut.geometry.attributes, point = new Vector3()
    for (let i = 0; i < position.count; i++) assert.ok(easel.worldToLocal(strut.localToWorld(point.fromBufferAttribute(position, i))).z < pin.z + 1e-4)
  }
})

test('the board hangs from the hook by its cord', () => {
  for (const detail of ['full', 'light']) {
    const { root, board } = chalkboard({ stand: 'hook', detail, text: '' })
    root.updateMatrixWorld(true)
    const cord = new Box3().setFromObject(board.getObjectByName('Cord'), true), hook = new Box3().setFromObject(root.getObjectByName('Hook'), true)
    assert.ok(cord.intersectsBox(hook))
    assert.ok(cord.intersectsBox(new Box3().setFromObject(board.getObjectByName('Screw-eyes'), true)))
    // The wall plate and the back of the board share the wall.
    near(hook.min.z, new Box3().setFromObject(board.getObjectByName('Frame'), true).min.z, 1e-4)
    // The cord lies on the nail where it is lowest.
    const nail = new Raycaster(new Vector3(0, 1, 0), new Vector3(0, -1, 0)).intersectObject(root.getObjectByName('Hook'))[0]
    near(nail.point.y, board.position.y, 1e-3)
    near(cord.max.y - nail.point.y, 2 * .00126, 2e-3)
  }
})

test('the slate lies inside the frame and faces forward, the right way up', () => {
  const board = chalkboard({ text: 'Top\n---' }), { root, slate } = board
  root.updateMatrixWorld(true)
  const [hit] = new Raycaster(new Vector3(.05, .3, 1), new Vector3(0, 0, -1)).intersectObject(root)
  assert.equal(hit.object, slate)
  assert.ok(hit.uv.x > .5 && hit.uv.y < .5, 'V runs down')
  assert.ok(hit.point.z < new Box3().setFromObject(root.getObjectByName('Trim'), true).max.z)
  assert.ok(chalked(board, 0, .6) > 5 * chalked(board, .8, .95))
})

test('the chalk hand writes any text and leaves out what it cannot write', () => {
  assert.equal(chalkText('Åsa’s  smörgås – 4½ €'), "A\u030aSA'S SMO\u0308RGA\u030aS - 41/2 €")
  assert.equal(chalkText('ok 漢字 🍺 constructor'), 'OK CONSTRUCTOR')
  for (const c of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,\'"-/!?&+:;%=()*#°€$£ÅÄÖÉÈÊČÑŁØÆ') {
    const { strokes, width } = chalkStrokes(chalkText(c))
    assert.ok(strokes.length && width >= 0, c)
    for (const { points } of strokes.flat()) for (const [x, y] of points) assert.ok(x >= -1.5 && x <= width + 1.5 && y >= -1.5 && y <= CAP + 2, c)
  }
  assert.deepEqual(chalkStrokes(''), { strokes: [], width: 0 })
})

test('every line fits the slate and none overlap', () => {
  const long = 'A rather long line about the soup of the day with bread'
  for (const words of ['Hi', '# Welcome\nCome in', long, `# ${long}\n---\n${long}\n${long}`, 'x\n'.repeat(60), 'Supercalifragilisticexpialidocious']) {
    for (const [w, h] of [[700, 1000], [1000, 200], [120, 1000], [90, 90]]) {
      const rows = chalkLayout(words, w, h)
      assert.ok(rows.length)
      let last = 0
      for (const row of rows) {
        const wide = row.rule ? w - 2 * row.x : chalkStrokes(row.text).width / CAP * row.size * row.narrow
        assert.ok(row.size > 0 && row.x >= 0 && row.x + wide <= w + 1e-6, words)
        assert.ok(row.y - row.size >= last - 1e-6 && row.y <= h, words)
        last = row.y
      }
    }
  }
  assert.ok(chalkLayout(long, 700, 1000).length > 1)
  assert.deepEqual(chalkLayout('\n\n', 700, 1000), [])
})

test('the same words give the same board, and write replaces them', () => {
  const options = { detail: 'light', text: 'Soup' }, one = chalkboard(options), two = chalkboard(options)
  assert.deepEqual(pixels(one), pixels(two))
  const before = pixels(one).slice(), version = one.map.version
  one.write([{ text: 'Soup', size: 2, colour: 0x80c0ff }, { rule: true }])
  assert.notDeepEqual(pixels(one), before)
  assert.ok(one.map.version > version)
  one.write('Soup')
  assert.deepEqual(pixels(one), before)
  assert.deepEqual(pixels(chalkboard({ detail: 'light' }, { lines: 'Soup' })), before)
  assert.equal(chalked(chalkboard({ detail: 'light', text: '', dust: 0 })), 0)
})

test('a broader stick of chalk marks more of the slate in the same places', () => {
  const [thin, plain, broad] = [.5, 1, 1.5].map(chalk => chalkboard({ detail: 'light', text: 'Soup', dust: 0, chalk }))
  assert.ok(chalked(thin) < chalked(plain) && chalked(plain) < chalked(broad))
  assert.deepEqual(pixels(plain), pixels(chalkboard({ detail: 'light', text: 'Soup', dust: 0 })))
})
test('invalid and unknown options are refused', () => {
  for (const bad of [{ bogus: 1 }, { width: .09 }, { height: 1.3 }, { width: NaN }, { dust: -1 }, { chalk: 3 }, { stand: 'wall' }, { slate: 'red' }, { border: 'gold' }, { detail: 'low' }, { frame: 'oak' }, { trim: null }, { text: 5 }, { text: 'x'.repeat(401) }]) {
    assert.throws(() => chalkboard({ detail: 'light', ...bad }), RangeError, JSON.stringify(bad))
  }
  const { write, map } = chalkboard({ detail: 'light' }), before = map.image.data.slice()
  for (const bad of [5, null, [{ text: 5 }], [{ text: 'a', size: 9 }], [{ text: 'a', colour: 'red' }]]) assert.throws(() => write(bad), RangeError)
  assert.deepEqual(map.image.data, before)
})

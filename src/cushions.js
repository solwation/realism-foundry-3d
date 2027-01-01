import { BufferGeometry, Float32BufferAttribute, Mesh, MathUtils } from 'three'

// The lounge's seat grid, in metres from the wall. The two tight rows
// before the front roll form the cord at the edge.
// The raised board ends 165 mm from the wall. Leave half a millimetre
// behind the upholstery instead of running the skirt through the board.
const ROWS = [
  [.1655, 0], [.42, 0], [.56, 0], [.7, .001], [.737, .008, .6],
  [.752, .005, 1.35], [.759, .018, .6], [.7655, .04],
]
const EDGE = [[.001, .034, .08], [.009, .011, .42], [.03, 0, 1]]
const full = s => 1 - s ** 4
// Up close the padding is round all the way out, and a cord is sewn in along the front.
const FINE = {
  rows: [
    [.1655, .014, .6], [.19, .002], [.28, 0], [.42, 0], [.53, 0], [.6, .0005], [.65, .003], [.69, .0085], [.718, .016], [.7355, .0235, .9],
    [.7395, .0262, .5], [.7425, .0245, 1.1], [.7475, .0258, 1.2], [.7505, .0302, 1.1], [.7495, .035, .5], [.7535, .0375, .8], [.76, .05], [.7645, .063], [.7655, .074],
  ],
  edge: [[.0006, .052, .1], [.003, .036, .2], [.009, .0205, .42], [.019, .009, .7], [.034, .0025, .92], [.055, 0, 1]],
  swell: s => (1 - s * s) * (1 + .55 * s * s)
}
const CROWN = .024, TOP = .502

// A flat contact patch, fading into the neighbouring padding. Overlapping
// loads share the depression without driving the seat below the foam.
function givesAt(x, loads) {
  let most = 0
  for (const load of loads) {
    const falloff = MathUtils.smoothstep(Math.abs(x - load.x), .24, .42)
    most = Math.max(most, load.weight * (1 - falloff))
  }
  return most
}

function cushion(width, low) {
  const shape = low ? { rows: ROWS, edge: EDGE, swell: full } : FINE
  const edge = shape.edge.map(([inset, drop, tone]) => [width / 2 - inset, drop, tone])
  // Run from the left seam to the right, with a vertex at the crown.
  const inner = low ? 4 : 10, across = edge.map(([x, drop, tone]) => [-x, drop, tone])
  for (let i = 1; i < inner; i++) across.push([edge.at(-1)[0] * (2 * i / inner - 1), 0, 1])
  across.push(...edge.slice().reverse())
  const rows = shape.rows.length, columns = across.length
  const positions = [], uv = [], colors = [], indices = [], flat = [], swell = []
  function point(x, y, z, shade) {
    positions.push(x, y, z)
    uv.push(x / width + .5, z + TOP - y)
    colors.push(shade, shade, shade)
    return positions.length / 3 - 1
  }
  for (const [x, drop, tone] of across) {
    for (const [z, roll, tint = 1] of shape.rows) {
      flat.push(TOP - Math.max(drop, roll) - .3 * Math.min(drop, roll))
      swell.push(CROWN * shape.swell(2 * x / width) * shape.swell(Math.min(1, Math.max(-1, (z - .42) / .35))))
      const light = .16 + .84 * MathUtils.smoothstep(z, .3, .64)
      point(x, 0, z - .4 - (z > .7 ? .4 * drop : 0), Math.min(1, tone * tint * light))
    }
  }
  const quad = (a, b, c, d) => indices.push(a, b, c, b, d, c)
  for (let c = 0; c < columns - 1; c++) {
    for (let r = 0; r < rows - 1; r++) {
      const i = c * rows + r
      quad(i, i + 1, i + rows, i + rows + 1)
    }
  }
  // Close the rolled top with a skirt and a bottom fan, like Lunden's
  // seat shell. The lower welt stays put while the crown moves.
  const rim = []
  for (let r = 0; r < rows - 1; r++) rim.push(r)
  for (let c = 0; c < columns - 1; c++) rim.push(c * rows + rows - 1)
  for (let r = rows - 1; r > 0; r--) rim.push((columns - 1) * rows + r)
  for (let c = columns - 1; c > 0; c--) rim.push(c * rows)
  const rings = low ? [] : [[.428, 0, .82], [.424, .004, 1], [.42, 0, .7]]
  // Turn under at the plinth. The short return keeps the broad bottom
  // triangles from pulling the normals down across the visible skirt.
  rings.push([.405, 0, .6], [.4, 0, .54, .004])
  let last = rim
  for (const [y, bulge, tone, inset = 0] of rings) {
    const ring = rim.map(i => {
      const x = positions[i * 3], z = positions[i * 3 + 2]
      return point(x * (1 - 2 * inset / width), y, z * (1 - inset / .36) + (z > .34 ? bulge : 0), tone)
    })
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length
      quad(last[i], ring[i], last[j], ring[j])
    }
    last = ring
  }
  const base = point(0, .4, 0, .5)
  for (let i = 0; i < last.length; i++) indices.push(base, last[(i + 1) % last.length], last[i])

  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3))
  geometry.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geometry.setIndex(indices)
  return { geometry, flat, swell, rows }
}

export function cushions(root, cloth, length, bays, low) {
  const width = length / bays
  const { geometry, flat, swell, rows } = cushion(width, low)
  const seats = [], pads = []
  for (let i = 0; i < bays; i++) {
    const x = (i + .5 - bays / 2) * width
    const pad = new Mesh(geometry.clone(), cloth)
    pad.name = 'Cushion-' + (i + 1)
    pad.position.x = x
    pads.push(pad)
    root.add(pad)
    seats.push({ seat: [x, TOP, .02], feet: [[x - .1, 0, .55], [x + .1, 0, .55]] })
  }

  function setLoads(loads) {
    for (const { x, weight } of loads) {
      if (!Number.isFinite(x) || Math.abs(x) > length / 2 || !Number.isFinite(weight) || weight < 0 || weight > 1) {
        throw RangeError('Check load position and weight')
      }
    }
    for (const [i, pad] of pads.entries()) {
      const g = pad.geometry, p = g.attributes.position
      let changed = false
      for (let c = 0; c < flat.length; c += rows) {
        const give = givesAt(pad.position.x + p.getX(c), loads)
        for (let k = c; k < c + rows; k++) {
          const y = Math.fround(flat[k] + swell[k] * (1 - give))
          if (y === p.getY(k)) continue
          p.setY(k, y)
          changed = true
        }
      }
      seats[i].seat[1] = TOP + CROWN * (1 - givesAt(pad.position.x, loads))
      if (!changed) continue
      p.needsUpdate = true
      g.computeVertexNormals()
      g.computeBoundingSphere()
      g.computeBoundingBox()
    }
  }
  return { seats, setLoads }
}

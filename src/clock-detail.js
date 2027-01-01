import { BufferGeometry, LatheGeometry, Vector2, Float32BufferAttribute, ShapeGeometry, ExtrudeGeometry, Shape } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { digitShape } from './numerals.js'

// Compact Roman capitals, drawn top down like the tap figures. Keep the
// descending diagonal heavy and make room for the wide VIII at the baseline.
const capitals = {
  I: [[0,0],[32,0],[32,4],[23,6],[23,94],[32,96],[32,100],[0,100],[0,96],[9,94],[9,6],[0,4]],
  V: [[0,0],[32,0],[32,4],[24,6],[39,77],[55,6],[47,4],[47,0],[69,0],[69,4],[62,6],[39,100],[31,100],[8,6],[0,4]],
  X: [[0,0],[32,0],[32,4],[25,6],[39,40],[55,6],[47,4],[47,0],[69,0],[69,4],[62,6],
    [42,47],[62,94],[69,96],[69,100],[37,100],[37,96],[45,94],[30,57],[13,94],
    [21,96],[21,100],[0,100],[0,96],[6,94],[27,50],[8,6],[0,4]]
}
const roman = ['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI']

export function numerals(style, opening) {
  const latin = style === 'roman'
  const unit = opening * (latin ? .0018 : .00193)

  const print = []
  for (let i = 0; i < 12; i++) {
    const angle = i * Math.PI / 6
    // Pull the two wide, upright labels on the diagonal clear of the track.
    const radius = opening * (!latin && i >= 10 ? .72 : .742)
    const text = latin ? roman[i] : String(i || 12)
    const widths = [...text].map(c => latin ? (c === 'I' ? 32 : 69) : 60)
    const gap = latin ? 6 : 9
    let x = -(widths.reduce((sum, w) => sum + w, 0) + gap * (text.length - 1)) / 2
    for (const [j, c] of [...text].entries()) {
      const shape = latin ? new Shape(capitals[c].map(([u, v]) => new Vector2(u, v))) : digitShape(c)
      const g = new ShapeGeometry(shape, 6)
      // Flip from page to dial coordinates and restore front-face winding.
      g.translate(x, -50, 0).scale(unit, -unit, 1)
      g.index.array.reverse()
      if (latin) g.translate(0, radius, 0).rotateZ(-angle)
      else g.translate(radius * Math.sin(angle), radius * Math.cos(angle), 0)
      print.push(g)
      x += widths[j] + gap
    }
  }
  return mergeGeometries(print)
}

// Turn a radial section around the clock's Z axis. The case and the hands
// scale independently in Z, even for the thinnest 5 mm clock.
export function turned(profile, r, depth, sides = 96) {
  const section = profile.map(([x, z]) => new Vector2(x * r, z * depth))
  return new LatheGeometry(section, sides).rotateX(Math.PI / 2)
}

// Shade the face under the rim and spindle. Seat the edge just inside the
// wood, whose finer grain needs more segments around the same opening.
export function dial(radius, track) {
  const rule = track ? [[.898,.97],[.895,.54],[.891,.54],[.888,.98]] : []
  const rings = [[1.001,.53],[.97,.78],[.91,.96],...rule,[.84,1],[.12,1],[.05,.82],[0,.68]]
  const g = turned(rings.map(([x]) => [x, 0]), radius, 1, track ? 96 : 80)
  const { position } = g.attributes
  const rgb = []
  for (let i = 0; i < g.attributes.position.count; i++) {
    // A broad cool reflection from above and a warmer lower half.
    const light = (.8 * position.getY(i) - .6 * position.getX(i)) / radius
    const shade = rings[i % rings.length][1] * (.94 + .06 * light)
    rgb.push(shade, shade, shade * (.96 + .04 * light))
  }
  g.setAttribute('color', new Float32BufferAttribute(rgb, 3))
  return g
}

// A shallow convex crystal, with a returned edge and 1.5 mm of glass on
// the standard 40 mm case. Only the near face of the shell is drawn.
export function crystal(radius, depth) {
  const arc = Array.from({ length: 9 }, (_, i) => {
    const x = .99 * i / 8
    return [x, .99 - .15 * x * x]
  })
  return turned([
    ...arc.map(([x, z]) => [x, z - .0375]),
    [1, .813], [1, .834], ...arc.reverse()
  ], radius, depth)
}

// Short tails and spear points. Bevel in dial coordinates first, so that
// the bevel cannot swallow a thin tip on a deep case.
export function hand(r, depth, width, length, tail, thickness) {
  const w = width / 2, shoulder = length - width * 1.25
  const outline = new Shape()
  outline.moveTo(-w * .72, -tail)
  outline.lineTo(w * .72, -tail)
  outline.lineTo(w, .03)
  outline.lineTo(w * .55, shoulder)
  outline.lineTo(0, length)
  outline.lineTo(-w * .55, shoulder)
  outline.lineTo(-w, .03)
  outline.closePath()
  return new ExtrudeGeometry(outline, {
    depth: .6, bevelThickness: .2, bevelSize: w * .1, bevelSegments: 1
  }).translate(0, 0, -.3).scale(r, r, thickness * depth)
}

// A soft contact shadow below each hand. Fade to zero along all four
// edges so the silhouette survives export without a texture or shadow map.
export function handShadow(r, width, length, tail) {
  const g = new BufferGeometry()
  const positions = [], color = [], indices = []
  const rows = [[-tail - .012, .4, 0],[-tail, .4, .75],[.03, .5, 1],
    [length - width * 1.25, .28, .65],[length + .012, .08, 0]]
  for (const [j, [y, half, opacity]] of rows.entries()) {
    const w = width * half
    for (const [i, x] of [-w - .015, -w * .6, w * .6, w + .015].entries()) {
      positions.push(x * r, y * r, 0)
      color.push(1, 1, 1, i === 1 || i === 2 ? opacity : 0)
      const k = j * 4 + i
      if (i && j) indices.push(k - 5, k - 4, k, k - 5, k, k - 1)
    }
  }
  g.setIndex(indices)
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('color', new Float32BufferAttribute(color, 4))
  g.computeVertexNormals()
  return g
}

// Sample continuous grain in case coordinates. Vertex colours travel in the GLB
// and keep the front and sides aligned without a texture seam or external image.
export function walnutFrame(r,depth){
  const profile=[[.83,.85],[.84,.91],[.86,.97],[.88,1],[.94,1],[.98,.96],[1,.87],[1,.06],[.98,0],[.83,0],[.83,.85]]
  const path=[]
  for(let i=1;i<profile.length;i++){
    const [x,y]=profile[i-1],[u,v]=profile[i]
    const n=Math.ceil(Math.max(Math.abs(x-u),Math.abs(y-v)*depth/r)*120)
    for(let k=0;k<n;k++)path.push(new Vector2(r*(x+(u-x)*k/n),depth*(y+(v-y)*k/n)))
  }
  path.push(path[0])
  const geometry=new LatheGeometry(path.reverse(),640).rotateX(Math.PI/2)
  const p=geometry.attributes.position, rgb=[]
  for(let i=0;i<p.count;i++){
    const x=p.getX(i)/r,y=p.getY(i)/r,z=p.getZ(i)/r
    const grain=y+.048*Math.sin(4*x+2*y)+.017*Math.sin(10*x-3*y)+.3*z
    const dark=Math.pow(.5+.5*Math.sin(151*grain+3*Math.sin(grain*23)),4)
    const value=1.14-.54*dark+.24*Math.sin(31*grain)+.17*Math.sin(312*grain+6*x)
    rgb.push(value,value*.92,value*.82)
  }
  geometry.setAttribute('color',new Float32BufferAttribute(rgb,3))
  return geometry
}

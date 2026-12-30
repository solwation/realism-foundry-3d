import { LatheGeometry, Vector2, Vector3, Float32BufferAttribute, TubeGeometry, CatmullRomCurve3, ExtrudeGeometry, Shape } from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// A small original stroke alphabet. Coordinates run from cap line to baseline.
const glyphs={
  0:['3062686A3C0A0230'],1:['03303C','0C6C'],2:['0250616356480C6C'],
  3:['013061633566696B3C0B'],4:['5C500868'],
  5:['600005355667696B3C0B'],6:['601003080A3C6A67653506'],
  7:['00601C'],8:['306163653605020130','3607090B3C6B696736'],
  9:['66370503013062695B0C'],I:['303C','1060','1C6C'],V:['003C60'],X:['006C','600C']
}
const roman=['XII','I','II','III','IV','V','VI','VII','VIII','IX','X','XI']
export function numerals(style,r,depth){
  const strokes=[]
  for(let i=0;i<12;i++){
    const a=i*Math.PI/6, text=style==='roman'?roman[i]:String(i||12)
    const unit=r*(style==='roman' ? .009 : .013)
    const radius=r*(style==='roman' ? .592 : .64)
    for(const [j,c] of [...text].entries()){
      for(const line of glyphs[c]){
        const points=line.match(/../g).map(pair=>new Vector3(
          ((j-(text.length-1)/2)*8+parseInt(pair[0],16)-3)*unit,
          (6-parseInt(pair[1],16))*unit,0))
        const curve=new CatmullRomCurve3(points,false,'catmullrom',/[0689]/.test(c)?.48:.08)
        const stroke=new TubeGeometry(curve,Math.max(1,(points.length-1)*4),.72*unit,6)
        stroke.scale(1,1,Math.min(1,.004*depth/unit))
        stroke.translate(radius*Math.sin(a),radius*Math.cos(a),0)
        strokes.push(stroke)
      }
    }
  }
  return mergeGeometries(strokes)
}

// Turn a radial section around the clock's Z axis. The case and the hands
// scale independently in Z, even for the thinnest 5 mm clock.
export function turned(profile, r, depth, sides = 96) {
  const section = profile.map(([x, z]) => new Vector2(x * r, z * depth))
  return new LatheGeometry(section, sides).rotateX(Math.PI / 2)
}

// Shade the face under the rim and spindle. Seat the edge just inside the
// wood, whose finer grain needs more segments around the same opening.
export function dial(radius) {
  const rings = [[1.001,.53],[.97,.78],[.91,.96],[.84,1],[.12,1],[.05,.82],[0,.68]]
  const g = turned(rings.map(([x]) => [x, 0]), radius, 1)
  const rgb = []
  for (let i = 0; i < g.attributes.position.count; i++) {
    const shade = rings[i % rings.length][1]
    rgb.push(shade, shade, shade)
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

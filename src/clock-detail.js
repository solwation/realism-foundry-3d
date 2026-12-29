import { LatheGeometry, Vector2, Vector3, Float32BufferAttribute, TubeGeometry, CatmullRomCurve3 } from 'three'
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

// Sample continuous grain in case coordinates. Vertex colours travel in the GLB
// and keep the front and sides aligned without a texture seam or external image.
export function walnutFrame(r,depth){
  const profile=[[.83,.81],[.84,.89],[.86,.94],[.88,.95],[.94,.95],[.98,.91],[1,.82],[1,.06],[.98,0],[.83,0],[.83,.81]]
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

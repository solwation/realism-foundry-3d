import { Box3, BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute,
  DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three'
import { quayMap, WINDOW_SPAN, WATERLINE } from './quay.js'

// Pane metres, as in UntappdBolaget boats.ts. Positive X is the bow.
// Convert the shader's slabs to sections with a beam, retaining the forefoot,
// transom, house footprints and window pitch in the side elevation.
export const HULL = { draught: .016, deck: .017, heave: .0011 }
/** The ferry by the quay, in its own size (the crossing one's is `CROSSING.scale`). */
export const FERRY = { half: .27, top: .115, draught: .016, deck: .034, heave: .0008, roll: .0035 }
/** How much more everything moves in a full storm. */
export const STORM = 1.6
export const swell = (time, pace, phase) =>
  (.7 + .3 * Math.sin(.23 * pace * time + 2.1 * phase))
  * (.68 * Math.sin(pace * time + phase) + .32 * Math.sin(1.618 * pace * time + 2.7 * phase))
const paint = { navy: 0x254872, red: 0x9b3024, pine: 0x1d5751, ivory: 0xf0ebd8 }
const white = new Color(.83,.83,.8), dark = new Color(.07,.09,.11)

// Packet of solid fittings with one draw per finish, even for the saloon windows.
function batch() {
  const positions = [], normals = [], colours = [], indices = []
  function add(g, colour) {
    const { position, normal } = g.attributes
    const offset = positions.length/3
    for (const index of g.index.array) indices.push(offset + index)
    for (let i = 0; i < position.count; i++) {
      positions.push(position.getX(i), position.getY(i), position.getZ(i))
      normals.push(normal.getX(i), normal.getY(i), normal.getZ(i))
      colours.push(colour.r, colour.g, colour.b)
    }
  }
  function block(x0, y0, x1, y1, depth, colour, z = 0) {
    add(new BoxGeometry(x1-x0, y1-y0, depth).translate((x0+x1)/2, (y0+y1)/2, z), colour)
  }
  function mesh(name, options) {
    const g = new BufferGeometry()
    g.setIndex(indices)
    for (const [key, values] of [['position',positions],['normal',normals],['color',colours]]) {
      g.setAttribute(key, new Float32BufferAttribute(values, 3))
    }
    const result = new Mesh(g, new MeshStandardMaterial({ vertexColors:true, ...options }))
    result.name = name
    return result
  }
  return { add, block, mesh }
}

// Relative half-beam along the deck, shared by the sheer and the rail.
function breadth(t) {
  return (.8 + .2*Math.sin(Math.PI * t)) * (1-.97*t**5)
}

function hull(ferry, half, low, colour, evening) {
  const { deck, draught } = ferry ? FERRY : HULL
  const beam = ferry ? .057 : .022, stern = ferry ? .01-half : -half
  const levels = low ? [-draught,.011,deck] : [-draught,-.014,-.011,-.007,-.003,0,.0013,.011,deck]
  const segments = low ? 6 : 40
  const position = [], index = [], colours = []
  for (let j = 0; j < levels.length; j++) {
    const y = levels[j], drop = deck-y
    const fore = half - (ferry ? bow.ferry : bow.sail)*drop, aft = stern + (ferry ? 0 : bow.transom)*drop
    const tint = colour
    for (let i = 0; i <= segments; i++) {
      const t = i / segments
      // Bend the stem between the profile endpoints. Raise the gunwale
      // towards the ends without moving the waterline or house seats.
      const rise = low ? 0 : (ferry ? .006 : .003) * (t**5 + .45*(1-t)**4)
      const x = aft + t*(fore-aft) + (low ? 0 : .16*drop*(1-drop/(deck+draught))*t**5)
      const width = beam * breadth(t) * (1-.61*(drop/(deck+draught))**3)
      for (const s of [-1,1]) {
        const n = position.length/3
        position.push(x,y + rise*Math.max(0,(y-.011)/(deck-.011)),s*width)
        colours.push(tint.r,tint.g,tint.b)
        if (!i) continue
        if (s < 0) {
          if (!j) index.push(n-2,n,n+1,n-2,n+1,n-1)
          if (j === levels.length-1) index.push(n-2,n+1,n,n-2,n-1,n+1)
        }
        if (j) {
          const m = n-2*(segments+1)
          if (s > 0) index.push(m-2,m,n,m-2,n,n-2)
          else index.push(m-2,n,m,m-2,n-2,n)
        }
      }
    }
    if (j) {
      const a = j*2*(segments+1), b = a+2*segments, p = a-2*(segments+1)
      index.push(p,p+1,a+1,p,a+1,a, a-2,b,b+1,a-2,b+1,a-1)
    }
  }
  const g = new BufferGeometry()
  g.setIndex(index)
  g.setAttribute('position',new Float32BufferAttribute(position,3))
  g.setAttribute('color',new Float32BufferAttribute(colours,3))
  const faces = g.toNonIndexed()
  faces.computeVertexNormals()
  // Keep the boot stripe sharp and smooth the curved sides only. The deck,
  // flat bottom and transom have separate normals at the sheer.
  const smooth = new Map(), v = new Vector3()
  const { normal, color, position: points } = faces.attributes
  for (let i = 0; i < normal.count; i += 3) {
    const top = Math.max(points.getY(i), points.getY(i+1), points.getY(i+2))
    const bottom = Math.min(points.getY(i), points.getY(i+1), points.getY(i+2))
    const stripe = !low && top <= .00131 && bottom >= 0
    const cap = !low && bottom > .01101
    const tint = cap ? teak : stripe ? ochre : !low && top <= 0 ? antifouling :
      ferry && top > .011001 ? white : colour
    for (let k=i; k<i+3; k++) {
      color.setXYZ(k,tint.r,tint.g,tint.b)
      if (cap || Math.abs(normal.getZ(k)) < .01) continue
      const vertex = index[k]
      if (!smooth.has(vertex)) smooth.set(vertex,new Vector3())
      smooth.get(vertex).add(v.fromBufferAttribute(normal,k))
    }
  }
  for (let k=0; k<normal.count; k++) if (Math.abs(normal.getZ(k)) >= .01 && smooth.has(index[k]) && Math.abs(normal.getY(k)) < .99) {
    v.copy(smooth.get(index[k])).normalize()
    normal.setXYZ(k,v.x,v.y,v.z)
  }
  const mesh = new Mesh(faces,new MeshStandardMaterial({ vertexColors:true, roughness:.38,
    color:evening ? 0x898894 : 0xffffff }))
  mesh.name = 'Hull'
  return mesh
}

// The solid boat and its filtered side elevation use the same pane metres.
// Each rectangle is [left, bottom, right, top], seen from starboard.
const house = {
  mast: [.075,.08,.079,FERRY.top],
  funnel: [-.105,.07,-.06,.098],
  cap: [-.105,.098,-.06,.104],
  wheelhouse: [.05,.06,.125,.09],
  upper: [-.19,.058,.1,.08],
  saloon: [-.225,.03,.165,.059],
  edge: [-.225,.0565,.165,.059],
  bridgeGlass: [.07,.074,.123,.084]
}
const pitch = .0245
const lowerRow = [-.212,.041,.155,.053,.0165]
const upperRow = [-.178,.065,.04,.075,.0155]
const lamps = { mast:[.077,.114], stern:[-.257,.0395], side:[.127,.066] }
// Horizontal coordinates here are fractions of the boat's half length.
const sail = { mast:.12, boom:-.72, cabin:[-.5,.01,.42,.025], glass:[-.36,.017,.3,.022] }
const teak = new Color(0xb58052), ochre = new Color(0xe4b35e), antifouling = new Color(0x802d22)
const bow = { ferry:.8, sail:.45, transom:.15 }

// Each pane sits behind the lip of a four-sided rebate. The surrounding
// skin is continuous behind it so the cabin stays opaque from either side.
function framed(body, glass, x, y, end, top, beam, tint, sign) {
  const edge = Math.min(.0011,(top-y)*.12)
  const lip = sign*(beam + edge*.6)
  body.block(x-edge,y-edge,end+edge,y,edge*2,dark,lip)
  body.block(x-edge,top,end+edge,top+edge,edge*2,dark,lip)
  body.block(x-edge,y,x,top,edge*2,dark,lip)
  body.block(end,y,end+edge,top,edge*2,dark,lip)
  glass.block(x,y,end,top,edge,tint,sign*beam)
}

function rod(body, a, b, radius, colour) {
  const start = new Vector3(...a), delta = new Vector3(...b).sub(start)
  const tube = new CylinderGeometry(radius,radius,delta.length(),8)
  const mid = start.addScaledVector(delta,.5)
  tube.rotateX(Math.atan2(delta.z,Math.hypot(delta.x,delta.y)))
  tube.rotateZ(-Math.atan2(delta.x,delta.y))
  body.add(tube.translate(mid.x,mid.y,mid.z),colour)
}

function passengerDeck(body) {
  for (const [profile, tint] of [[house.funnel,antifouling],[house.cap,dark]]) {
    const [left,base,right,top] = profile
    body.add(new CylinderGeometry(1,1,top-base,32).scale((right-left)/2,1,.017)
      .translate((left+right)/2,(base+top)/2,0),tint)
  }
  body.block(.048,.09,.127,.092,.073,dark)
  for (const z of [-.02,0,.02]) body.block(.124,.074,.126,.084,.017,dark,z)
  body.block(-.193,.08,.05,.082,.065,white)
  for (const side of [-1,1]) {
    const z = side*.043
    for (let i=0;i<19;i++) {
      const x = -.218 + i*.021
      rod(body,[x,.059,z],[x,.069,z],.00062,white)
    }
    for (const y of [.064,.069]) rod(body,[-.218,y,z],[.16,y,z],.0007,y===.069 ? teak : white)
    let previous
    for (let i=0; i<=5; i++) {
      const t = .81 + .0375*i, x = FERRY.half - (1-t)*(2*FERRY.half-.01)
      const edge = side*.054*breadth(t)
      const y = FERRY.deck + .006*t**5
      const post = [x,y+.011,edge]
      rod(body,[x,y-.0005,edge],post,.00066,white)
      if (previous) rod(body,previous,post,.00083,teak)
      previous = post
    }
    // Blank sign with a brass surround on the bulwark.
    body.block(-.127,.018,-.067,.03,.004,ochre,side*.0534)
    body.block(-.125,.0195,-.069,.0285,.0006,dark,side*.05555)
    // Aft-facing bench on the promenade deck.
    for (const x of [-.215,-.199]) body.block(x,.059,x+.002,.065,.016,dark,side*.016)
    body.block(-.217,.065,-.194,.067,.016,teak,side*.016)
    body.block(-.196,.067,-.194,.075,.016,teak,side*.016)
  }
}

// Cut each panel on a triangular grid. The draft tapers towards the
// head, leaving the luff straight along the spar or forestay.
function canvas(root, name, tack, clew, head, evening) {
  const points = [], indices = [], steps = 20
  for (let row=0; row<=steps; row++) {
    const span = steps-row, v = row/steps
    for (let col=0; col<=span; col++) {
      const u = col/steps, w = 1-u-v, n = points.length/3
      points.push(w*tack[0]+u*clew[0]+v*head[0],w*tack[1]+u*clew[1]+v*head[1],
        -.032*w*u - .003*u*Math.sin(Math.PI*v))
      if (col < span) {
        const next = n+span+1
        indices.push(n,n+1,next)
        if (col+1<span) indices.push(n+1,next+1,next)
      }
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position',new Float32BufferAttribute(points,3))
  g.setIndex(indices)
  g.computeVertexNormals()
  const sailcloth = new Mesh(g,new MeshStandardMaterial({
    color:evening ? 0x918e85 : 0xfff5dc, roughness:.85, side:DoubleSide
  }))
  sailcloth.name = name
  root.add(sailcloth)
}

function rig(root, body, half, mast, evening) {
  const x = sail.mast*half, top = [x,mast,0]
  for (const sign of [-1,1]) {
    rod(body,[sign*.88*half,HULL.deck+.001,0],top,.00029,dark)
    rod(body,[x,HULL.deck,sign*.019],[x,.149,0],.00023,dark)
    body.block(-.071,.017,-.04,.023,.004,teak,sign*.012)
  }
  body.block(-.074,.017,-.04,.0185,.02,dark)
  body.block(-.074,.018,-.071,.023,.028,teak)
  body.block(-.04,.0245,.034,.027,.028,white)
  rod(body,[-.072,.022,0],[-.053,.026,0],.0011,teak)
  canvas(root,'Mainsail',[x-.0016,.041],[sail.boom*half,.041],[x-.0016,.176],evening)
  canvas(root,'Jib',[.068,.022],[.016,.036],[x+.003,.176],evening)
}

function boat(ferry, colour, low, evening) {
  const root = new Group(), body = batch(), glass = batch()
  const half = ferry ? FERRY.half : .079
  const { block } = body
  const lamp = (x,y,z,r,c) => {
    const g = new CylinderGeometry(r,r,2*r,low ? 4 : 10).translate(x,y,z)
    const m = new Mesh(g,new MeshStandardMaterial({ color:c, emissive:c, emissiveIntensity:evening ? 2.4 : 0 }))
    m.name = z === 0 ? x < 0 ? 'SternLight' : 'Masthead' : z > 0 ? 'Starboard' : 'Port'
    root.add(m)
  }
  function windows(start, bottom, end, top, width, beam, brightness) {
    for (let x = start, i = 0; x < end; x += pitch, i++) {
      const some = brightness*(.7+.3*Math.sin(i*2.4))
      const tint = evening ? new Color(some,.66*some,.32*some) : dark
      for (const side of [-1,1]) {
        if (low) glass.block(x,bottom,Math.min(end,x+width),top,.001,tint,side*beam)
        else framed(body,glass,x,bottom,Math.min(end,x+width),top,beam,tint,side)
      }
    }
  }
  if (ferry) {
    block(...house.mast,.004,dark)
    if (low) block(...house.funnel,.034,new Color(.42,.06,.035))
    if (low) block(...house.cap,.034,new Color(.05,.05,.05))
    block(...house.wheelhouse,.068,white)
    block(...house.upper,.062,white.clone().multiplyScalar(.9))
    block(...house.saloon,.084,white)
    block(...house.edge,.089,white.clone().multiplyScalar(.55))
    windows(...lowerRow,.042,1)
    windows(...upperRow,.031,.8)
    for (const sign of [-1,1]) {
      const tint = evening ? new Color(.15,.21,.2) : dark
      if (low) glass.block(...house.bridgeGlass,.001,tint,sign*.034)
      else framed(body,glass,...house.bridgeGlass,.034,tint,sign)
    }
    lamp(...lamps.mast,0,.004,0xffefd5)
    lamp(...lamps.stern,0,.0035,0xffefd5)
    lamp(...lamps.side,.034,.004,0x33ff75)
    lamp(...lamps.side,-.034,.004,0xff3420)
    if (!low) passengerDeck(body)
  } else {
    const mast = .185, [aft, base, fore, roof] = sail.cabin, [left, sill, right, head] = sail.glass
    body.add(new CylinderGeometry(.0016,.002,mast,low?5:12).translate(sail.mast*half,mast/2,0),white)
    body.add(new CylinderGeometry(.0035,.0035,(sail.mast-sail.boom)*half,low?5:12)
      .rotateZ(Math.PI/2).translate((sail.mast+sail.boom)*half/2,.0375,0),new Color(.62,.6,.55))
    block(aft*half,base,fore*half,roof,.026,white)
    for (const sign of [-1,1]) {
      const tint = evening ? new Color(1,.62,.27) : dark
      if (low) glass.block(left*half,sill,right*half,head,.001,tint,.013*sign)
      else {
        const span = (right-left)*half/3
        for (let i=0; i<3; i++) {
          const start = left*half + i*span
          framed(body,glass,start,sill+.001,start+span-.002,head,.013,tint,sign)
        }
      }
    }
    lamp(sail.mast*half,mast+.004,0,.004,0xffecd4)
    if (!low) rig(root,body,half,mast,evening)
  }
  root.add(hull(ferry,half,low,new Color(paint[colour]),evening),
    body.mesh('Deckhouse',{roughness:.58, color:evening ? 0x898894 : 0xffffff}),
    glass.mesh('CabinLights',{roughness:.17,emissive:evening ? 0xe9b46b : 0}))
  return root
}

// Restore the controller from glTF extras. Sampling an app clock never
// accumulates a delta or overwrites the placement chosen by the caller.
export function waterfrontMotion(root) {
  const vessels = []
  root.traverse(node => { if (node.userData.voyage) vessels.push(node) })
  return function sample(seconds, wind = .35) {
    if (!(seconds === null || Number.isFinite(seconds)) || !Number.isFinite(wind) || wind < 0 || wind > 1)
      throw RangeError('Check time and wind')
    for (const vessel of vessels) {
      const { home, ferry, passing, phase } = vessel.userData.voyage
      vessel.position.fromArray(home)
      vessel.rotation.z = 0
      if (seconds === null) continue
      const much = 1 + STORM*wind
      const pace = ferry ? .9 : 1.8
      const heave = ferry ? FERRY.heave * swell(seconds, passing ? 1.1 : pace, passing ? 0 : phase)
        : HULL.heave * swell(seconds, .8*pace, phase+1.9)
      const lean = ferry ? FERRY.roll * (passing ? swell(seconds,.9,2) : .6*swell(seconds,.8*pace,phase+2))
        : .028*swell(seconds,pace,phase)
      vessel.position.y += heave * much * vessel.scale.y
      vessel.rotation.z = -lean * much
      if (passing) {
        const travel = seconds * .115, span = WINDOW_SPAN.width + 2
        vessel.position.x += travel - span * Math.round(travel/span)
      }
    }
  }
}

export function waterfront({
  item = 'ferry', colour = 'navy', size = 1, motion = 'moored', light = 'evening', detail = 'high'
} = {}) {
  if (!['ferry','sailboat','quay','harbour'].includes(item) || !Object.hasOwn(paint,colour)
    || !['day','evening'].includes(light) || !['low','high'].includes(detail)
    || !['moored','passing'].includes(motion) || !Number.isFinite(size) || size < .5 || size > 2)
    throw RangeError('Check waterfront options')
  const root = new Group(), frame = new Group(), low = detail === 'low', evening = light === 'evening'
  root.name = 'Waterfront'
  root.add(frame)
  const scene = item === 'harbour' || item === 'quay'
  if (scene) {
    const map = quayMap(!evening,low)
    const panel = new Mesh(new BoxGeometry(WINDOW_SPAN.width, WINDOW_SPAN.height, .012),
      new MeshStandardMaterial({ color:0, emissive:0xffffff, emissiveMap:map, roughness:1 }))
    panel.name = 'Quay'
    panel.position.y = WINDOW_SPAN.height * (.5-WATERLINE)
    frame.add(panel)
  }
  function launch(name, ferry, scale, x, y, z, passing, phase, tint) {
    const vessel = boat(ferry,tint,scene || low,evening)
    vessel.name = name
    vessel.position.set(x,y,z)
    vessel.scale.setScalar(scale)
    vessel.userData.voyage = { home:[x,y,z], ferry, passing, phase }
    frame.add(vessel)
  }
  if (item !== 'quay') {
    const ferry = item !== 'sailboat', passing = motion === 'passing'
    launch(ferry ? 'Ferry' : 'Sailboat', ferry, size, 0, scene ? -.082 : 0, scene ? .19 : 0, passing, 1.3, colour)
    if (scene) {
      const berths = low ? [.61,1.94,5.08,6.81] : [.61,1.94,2.18,4.82,5.08,5.34,6.81,7.06]
      berths.forEach((at,i) => launch('Mooring-'+i,false,.8+.2*Math.sin(i),at-WINDOW_SPAN.width/2,
        -.028,.045,false,i*2.7,i%3 ? 'ivory' : 'pine'))
    }
  }
  const bounds = new Box3().setFromObject(root,true)
  bounds.getCenter(frame.position).negate()
  frame.position.y = -bounds.min.y
  root.updateMatrixWorld(true)
  return { root, sample:waterfrontMotion(root) }
}

/** Pixel-filtered elevations in local metres for a distant view. The host
 * supplies the pixel footprint and composites the surface and lamp light.
 * Expand the lamp footprints slightly so distant lights survive filtering. */
export function boatElevationGlsl() {
  const glsl = n => n.toFixed(4)
  const rectangle = ([x,y,r,t]) => `vec2(${glsl(x)}, ${glsl(y)}), vec2(${glsl(r)}, ${glsl(t)})`
  const row = r => `${rectangle(r)}, ${glsl(pitch)}, ${glsl(r[4])}`
  const light = ([x,y],a,b,c,d) => rectangle([x+a,y+b,x+c,y+d])
  const [aft,base,fore,roof] = sail.cabin, [left,sill,right,head] = sail.glass
  return /* glsl */ `
  /** How much of a pixel \`w\` wide lies between a and b. */
  float slab(float x, float a, float b, float w) {
    return max(min(b, x + .5 * w) - max(a, x - .5 * w), 0.) / w;
  }
  float block(vec2 q, vec2 a, vec2 b, vec2 w) { return slab(q.x, a.x, b.x, w.x) * slab(q.y, a.y, b.y, w.y); }
  /** A row of windows \`wide\` across, every \`pitch\`, from a to b. */
  float panes(vec2 q, vec2 a, vec2 b, float pitch, float wide, vec2 w) {
    vec2 at = q.x - a.x + vec2(-.5, .5) * w.x;
    vec2 sum = floor(at / pitch) * wide + min(mod(at, pitch), wide);
    return block(q, a, b, w) * clamp((sum.y - sum.x) / w.x, 0., 1.);
  }
  void coat(inout vec4 body, vec3 albedo, float cover) { body = mix(body, vec4(albedo, 1.), cover); }

  void yacht(vec2 q, vec2 w, float reach, vec4 is, inout vec4 body, inout vec3 shine) {
    vec3 hull = mix(vec3(.13, .07, .04), vec3(.8, .81, .8), is.z);
    float fore = reach - ${glsl(bow.sail)} * max(${glsl(HULL.deck)} - q.y, 0.);
    if (is.y > 0.) {
      // The mast stands a little forward, a furled sail lies along the boom.
      coat(body, vec3(.72, .72, .7), block(q, vec2(${glsl(sail.mast)} * reach - .002, 0.), vec2(${glsl(sail.mast)} * reach + .002, is.y), w));
      coat(body, vec3(.62, .6, .55), block(q, vec2(${glsl(sail.boom)} * reach, .034), vec2(${glsl(sail.mast)} * reach, .041), w));
    }
    float roof = is.y > 0. ? ${glsl(roof)} : .036;
    coat(body, vec3(.7, .69, .66), block(q, vec2(${glsl(aft)} * reach, ${glsl(base)}), vec2(${glsl(fore)} * reach, roof), w));
    // Extend the sill a millimetre for distant panes.
    float cabin = block(q, vec2(${glsl(left)} * reach, roof - ${glsl(roof-sill+.001)}), vec2(${glsl(right)} * reach, roof - ${glsl(roof-head)}), w);
    coat(body, vec3(.08, .1, .12), cabin);
    coat(body, hull, slab(q.x, -reach + ${glsl(bow.transom)} * max(${glsl(HULL.deck)} - q.y, 0.), fore, w.x) * slab(q.y, -${glsl(HULL.draught)}, ${glsl(HULL.deck)}, w.y));
    shine = mix(shine, vec3(0.), body.a);
    shine += is.w * vec3(1., .62, .27) * 1.1 * cabin;
    // A riding light at the masthead.
    if (is.y > 0.) shine += is.w * vec3(1., .86, .62) * 1.3 * block(q, vec2(${glsl(sail.mast)} * reach - .004, is.y), vec2(${glsl(sail.mast)} * reach + .004, is.y + .008), w);
  }

  void ferry(vec2 q, vec2 w, float heads, inout vec4 body, inout vec3 shine) {
    vec3 white = vec3(.83, .83, .8);
    float fore = ${glsl(FERRY.half)} - ${glsl(bow.ferry)} * max(${glsl(FERRY.deck)} - q.y, 0.);
    coat(body, vec3(.5, .5, .48), block(q, ${rectangle(house.mast)}, w));
    coat(body, vec3(.42, .06, .035), block(q, ${rectangle([...house.funnel.slice(0,3),house.cap[3]])}, w));
    coat(body, vec3(.05), block(q, ${rectangle(house.cap)}, w));
    coat(body, white, block(q, ${rectangle(house.wheelhouse)}, w));
    coat(body, white * .9, block(q, ${rectangle(house.upper)}, w));
    coat(body, white, block(q, ${rectangle(house.saloon)}, w));
    // Each deck's edge, a thin shade under the next.
    coat(body, white * .55, block(q, ${rectangle(house.edge)}, w) * .8);
    coat(body, white * .94, slab(q.x, -${glsl(FERRY.half - .01)}, fore, w.x) * slab(q.y, -${glsl(FERRY.draught)}, ${glsl(FERRY.deck)}, w.y));
    coat(body, vec3(.05, .12, .24), slab(q.x, -${glsl(FERRY.half - .01)}, fore, w.x) * slab(q.y, -${glsl(FERRY.draught)}, .011, w.y));
    float saloon = panes(q, ${row(lowerRow)}, w);
    float upper = panes(q, ${row(upperRow)}, w);
    float bridge = block(q, ${rectangle(house.bridgeGlass)}, w);
    coat(body, vec3(.07, .09, .11), max(saloon, max(upper, bridge)));
    shine = mix(shine, vec3(0.), body.a);
    float some = .7 + .3 * sin(floor((q.x - (${glsl(lowerRow[0])})) / ${glsl(pitch)}) * 2.4);
    shine += vec3(1., .66, .32) * (1.15 * saloon + .8 * upper) * some + vec3(.3, .42, .4) * .5 * bridge;
    // Masthead and stern lights, and the side light: green to starboard, red to port.
    shine += vec3(1., .92, .78) * 1.6 * (block(q, ${light(lamps.mast,-.005,-.004,.005,.004)}, w) + .6 * block(q, ${light(lamps.stern,-.005,-.0035,.004,.0035)}, w));
    shine += (heads > 0. ? vec3(.06, 1., .32) : vec3(1., .08, .04)) * 1.4 * block(q, ${light(lamps.side,-.001,-.004,.009,.004)}, w);
  }
`
}

import { clamp, ease, mix, normalsOf, Shell, spineOn, tangentsOf } from './bird-kit.js'

// The shape of the perching birds, gulls and pigeons, in plain numbers: centimetres, the middle of the body at 0, facing +Z.
// One closed shell runs along the spine from the rump to the bill. Wings, tail, bill and legs are fixed to it.

/** The open wing from above: how far out, then its front and its back edge in shares of its width at the root. */
const wings = {
  gull: { lead: [[0, .35], [.18, .42], [.4, .72], [.5, .72], [.7, .42], [.9, -.06], [1, -.4]], trail: [[0, -.62], [.2, -.6], [.4, -.42], [.55, -.42], [.75, -.46], [.9, -.48], [1, -.47]], fingers: .05 },
  corvid: { lead: [[0, .4], [.2, .45], [.42, .68], [.52, .66], [.75, .45], [.9, .15], [1, -.25]], trail: [[0, -.58], [.3, -.62], [.45, -.58], [.62, -.66], [.8, -.72], [.92, -.62], [1, -.4]], fingers: .36 },
  short: { lead: [[0, .38], [.2, .42], [.42, .58], [.55, .55], [.8, .3], [.93, 0], [1, -.3]], trail: [[0, -.6], [.3, -.62], [.5, -.6], [.7, -.68], [.87, -.62], [1, -.38]], fingers: .2 },
  pigeon: { lead: [[0, .38], [.2, .45], [.4, .68], [.5, .66], [.75, .32], [.92, -.08], [1, -.42]], trail: [[0, -.58], [.3, -.58], [.48, -.46], [.65, -.5], [.85, -.56], [1, -.47]], fingers: .12 }
}
/** A bill from the side: how its ridge falls, its belly rises, its tip droops and hooks, and the angle under a gull's. */
const bills = {
  gull: { ridge: 4.6, under: 3, droop: .06, hook: .36, angle: .25 }, crow: { ridge: 2.1, under: 1.7, droop: .16, hook: .12, angle: 0 }, seed: { ridge: 1.35, under: 1.3, droop: .04, hook: 0, angle: 0 },
  fine: { ridge: 1.5, under: 1.2, droop: .08, hook: .05, angle: 0 }, pigeon: { ridge: 1.5, under: 1.3, droop: .14, hook: .2, angle: 0 }, stub: { ridge: 2.4, under: 1.8, droop: .2, hook: .2, angle: 0 }
}

/**
 * Each bird in centimetres. `long` is from the bill to the end of the tail and `span` from wing tip to wing tip, both as measured on real birds.
 * trunk: from the rump to the breast. deep, wide: the body. head: its height, width and length. neck: its thickness. face: where the middle of
 * the head is, before the breast and above the back. bill: length, height, width, kind. tail: length, width when closed, how much the outer
 * feathers are shorter (less than 0 is notched). wing: outline, width at the root, where its tip lies when folded (0 rump, 1 end of the tail).
 * shank and toe: the legs. pitch: how upright it sits.
 */
export const builds = {
  gull: { long: 60, span: 140, trunk: 30.5, deep: 13.4, wide: 12, head: [6.5, 5.6, 8.6], neck: 6.7, chin: 0.4, fill: [.25, .35, .1], face: [1.9, 5.2], bill: [3.88, 1.51, 0.96, 'gull'], tail: [16.5, 5.5, .06], wing: ['gull', 20, 1.18], shank: 6.6, toe: 5.4, cover: 1.2, eye: [11, 0.420, 0.181], pitch: -.1, web: true, hip: .02 },
  commonGull: { long: 42, span: 115, trunk: 20.5, deep: 9.4, wide: 8.8, head: [5.1, 4.5, 6.6], neck: 5.1, chin: 0.3, fill: [.25, .4, .15], face: [1.2, 3.4], bill: [2.96, 1.03, 0.75, 'gull'], tail: [12, 4.2, .05], wing: ['gull', 15.5, 1.24], shank: 5.1, toe: 4.2, cover: 1.25, eye: [11.3, 0.463, 0.227], pitch: -.1, web: true, hip: .02 },
  crow: { long: 46, span: 98, trunk: 20, deep: 11, wide: 10.4, head: [5.7, 5, 7.6], neck: 6, fill: [.3, .45, .25], face: [3.4, 3.9], bill: [5.10, 2.38, 2.04, 'crow'], tail: [17.5, 5.6, .09], wing: ['corvid', 19, .86], shank: 5.9, toe: 4.7, chin: 0.35, cover: 1.35, eye: [11.6, 0.452, 0.186], pitch: -.3 },
  jackdaw: { long: 33.5, span: 70, trunk: 14.8, deep: 8.5, wide: 8, head: [4.9, 4.4, 5.9], neck: 5.2, fill: [.35, .45, .25], face: [2, 3.1], bill: [3.08, 1.28, 1.11, 'crow'], tail: [12.4, 4.2, .06], wing: ['corvid', 13.8, .9], shank: 4.5, toe: 3.6, chin: 0.45, cover: 1.3, eye: [12.3, 0.397, 0.160], pitch: -.32 },
  magpie: { long: 45, span: 56, trunk: 14.6, deep: 8.3, wide: 7.7, head: [4.6, 4, 5.9], neck: 4.6, fill: [.3, .4, .2], face: [2.2, 3.2], bill: [3.78, 1.93, 1.56, 'crow'], tail: [24, 3.6, .55], wing: ['short', 13.4, .22], shank: 4.9, toe: 3.5, chin: 0.4, cover: 1.15, eye: [11.6, 0.469, 0.189], pitch: -.24, lift: .1 },
  sparrow: { long: 14.8, span: 23.5, trunk: 6.9, deep: 4.3, wide: 4.1, head: [2.75, 2.6, 3], neck: 3, fill: [.35, .5, .25], face: [.9, 1.15], bill: [0.90, 0.63, 0.55, 'seed'], tail: [5.5, 1.5, -.05], wing: ['short', 5.5, .28], shank: 1.9, toe: 1.6, chin: 0.8, eye: [11.4, 0.439, 0.161], pitch: -.38 },
  blueTit: { long: 11.8, span: 18.5, trunk: 5.5, deep: 3.55, wide: 3.5, head: [2.89, 2.4, 2.6], neck: 2.75, fill: [.35, .5, .3], face: [.6, .95], bill: [0.54, 0.33, 0.27, 'seed'], tail: [4.9, 1.2, -.06], wing: ['short', 4.7, .28], shank: 1.65, toe: 1.4, chin: 0.7, eye: [11, 0.500, 0.111], pitch: -.4 },
  greatTit: { long: 14, span: 24, trunk: 6.3, deep: 4, wide: 3.8, head: [2.7, 2.55, 2.95], neck: 3, fill: [.35, .5, .25], face: [.75, 1.1], bill: [0.69, 0.36, 0.30, 'seed'], tail: [6.2, 1.4, -.05], wing: ['short', 5.5, .24], shank: 2, toe: 1.65, chin: 0.7, eye: [11, 0.492, 0.125], pitch: -.4 },
  robin: { long: 13.8, span: 21, trunk: 6.3, deep: 4.5, wide: 4.4, head: [2.7, 2.55, 2.95], neck: 3.35, fill: [.35, .5, .3], face: [.55, 1.15], bill: [0.76, 0.30, 0.31, 'fine'], tail: [5.6, 1.4, -.03], wing: ['short', 5.2, .26], shank: 2.5, toe: 1.6, chin: 0.85, eye: [11, 0.400, 0.199], pitch: -.45 },
  blackbird: { long: 25, span: 36.5, trunk: 11.4, deep: 6.4, wide: 6, head: [3.7, 3.35, 4.3], neck: 4.1, fill: [.35, .45, .2], face: [1.9, 2], bill: [1.35, 0.59, 0.54, 'fine'], tail: [10.6, 2.7, .05], wing: ['short', 8.6, .3], shank: 3.4, toe: 2.7, chin: 0.5, cover: 1.15, eye: [11, 0.455, 0.176], pitch: -.26, lift: .1 },
  pigeon: { long: 33, span: 66, trunk: 17.5, deep: 9.4, wide: 9.2, head: [3.7, 3.1, 4.3], neck: 4.1, chin: 0.25, fill: [.25, .5, .25], face: [1.5, 4.3], bill: [1.78, 0.70, 0.58, 'pigeon'], tail: [11, 4, .05], wing: ['pigeon', 13.5, .66], shank: 2.9, toe: 2.9, cover: 1.5, eye: [11.5, 0.471, 0.209], pitch: -.3 },
  woodPigeon: { long: 41, span: 77, trunk: 21, deep: 11.2, wide: 10.8, head: [4, 3.4, 4.7], neck: 4.7, chin: 0.25, fill: [.3, .5, .3], face: [2, 4.7], bill: [1.62, 0.71, 0.62, 'pigeon'], tail: [15.5, 4.8, .05], wing: ['pigeon', 15.5, .52], shank: 2.9, toe: 3.1, cover: 1.5, eye: [11.5, 0.436, 0.159], pitch: -.22 },
  bullfinch: { long: 15.5, span: 24, trunk: 7.2, deep: 5, wide: 4.8, head: [3.17, 2.95, 3.3], neck: 3.7, fill: [.4, .5, .35], face: [.6, 1.15], bill: [0.75, 0.71, 0.68, 'stub'], tail: [6.3, 1.5, -.06], wing: ['short', 5.6, .3], shank: 1.7, toe: 1.55, chin: 0.85, eye: [11.6, 0.381, 0.112], pitch: -.42 },
  waxwing: { long: 19.5, span: 33, trunk: 8.8, deep: 5.4, wide: 5.1, head: [3.1, 2.9, 3.5], neck: 3.7, fill: [.35, .5, .3], face: [1, 1.4], bill: [0.96, 0.49, 0.52, 'stub'], tail: [7, 1.9, 0], wing: ['pigeon', 6.9, .5], shank: 2, toe: 1.8, chin: 0.7, eye: [11, 0.478, 0.156], pitch: -.42, crest: 1.5 }
}
/** How finely each level is built. */
export const details = {
  full: { along: 28, round: 20, fold: [12, 6], open: [3, [0, .13, .26, .38, .5]], tail: 10, bill: [7, 10], eye: [4, 12], leg: 6, toe: 2, pictures: 512 },
  light: { along: 10, round: 8, fold: [3, 2], open: [1, [0, .28, .52, .8, 1]], tail: 1, bill: [1, 3], leg: 3, toe: 0 }
}
/** The bones in the order of the rig, whatever the bird. Left is +X. The first 11 are those that hosts know since before. */
export const jointNames = ['Body', 'Head', 'Tail', 'Wing_R', 'Wrist_R', 'Leg_R', 'Foot_R', 'Wing_L', 'Wrist_L', 'Leg_L', 'Foot_L', 'Neck', 'Folded_R', 'Folded_L', 'Leg_R_Shank', 'Leg_L_Shank']
export const parentOf = name => ({ Body: null, Head: 'Neck', Tail: 'Body', Neck: 'Body' })[name] ?? (({ Wrist: 'Wing_', Foot: 'Leg_' })[name.split('_')[0]] ? name.replace(/(Wrist|Foot)_(.)/, (_, a, s) => a === 'Foot' ? `Leg_${s}_Shank` : 'Wing_' + s) : name.endsWith('Shank') ? name.slice(0, 5) : name === 'Body' ? null : 'Body')

/** Where each picture lies in the texture: u, v, width and height, in shares. */
export const islands = { body: [0, 0, 1, .42], folded: [0, .425, 1, .2], top: [0, .63, .5, .23], under: [.5, .63, .5, .23], tail: [0, .865, .36, .135], bill: [.37, .865, .2, .135], leg: [.58, .865, .14, .135], thigh: [.73, .865, .16, .135], eye: [.9, .865, .1, .135] }
const inside = (name, u, v) => { const [x, y, w, h] = islands[name], e = .003; return [x + e + clamp(u)*(w - 2*e), y + e + clamp(v)*(h - 2*e)] }

/** A row of the spine from a point on the back, one on the belly and a half width. The middle lies `part` of the way down. */
const between = ([z0, y0], [z1, y1], w, part = .5) => { const l = Math.hypot(z1 - z0, y1 - y0); return [mix(z0, z1, part), mix(y0, y1, part), Math.atan2(z1 - z0, y0 - y1)*180/Math.PI, w, part*l, (1 - part)*l] }
const edgesOf = ([z, y, tilt, , up, down]) => { const a = tilt*Math.PI/180; return [[z - up*Math.sin(a), y + up*Math.cos(a)], [z + down*Math.sin(a), y - down*Math.cos(a)]] }

/** The rows of the spine: z, y, tilt in degrees, half width, height above and below. Row 6 is the breast, 11 the middle of the head, 14 the root of the bill. */
export function rowsOf(name) {
  const b = builds[name], T = b.trunk, D = b.deep/2, W = b.wide/2, [high, broad, deep] = b.head.map(v => v/2), z = .42*T + b.face[0], y = D*.72 + b.face[1], n = b.neck/2
  const body = [[-.72, .31, -2, .14, .05, .07], [-.56, .3, -5, .34, .2, .32], [-.43, .22, -6, .64, .48, .66], [-.26, .1, -3, .89, .77, .9], [-.06, .02, 1, 1, .93, 1.03], [.13, .06, 9, .99, .93, 1.02], [.28, .24, 24, .88, .86, .94]].map(([a, c, tilt, w, up, down]) => [a*T, c*D, tilt, w*W, up*D, down*D])
  const root = [b.bill[2]*.5, b.bill[1]*.57, b.bill[1]*.5]
  const head = [[z - deep*.2, y, 9, broad, high*.99, high*.98], [z + deep*.2, y + high*.03, 3, broad*.95, high*.93, high*.9], [z + deep*.56, y - high*.04, -4, broad*.75, high*.72, high*.7], [z + deep*.84, y - high*.13, -6, ...[broad*.5, high*.46, high*.46].map((v, i) => Math.max(v, root[i]*1.08))], [z + deep*1.03, y - high*.2, -7, ...root.map(v => v*1.04)]]
  // The nape and the throat are two curves that leave the back and the belly as those run and end in the head. `fill` is how far each holds its
  // course first: most birds have no neck to be seen. With a full `chin` the throat reaches the bill, as on small birds, and with none the jaw stands free.
  const [nape, throat, hang] = b.fill, chin = b.chin ?? 0, [[a4, b4], [a0, b0]] = [body[4], body[5]].map(edgesOf), edges = head.map(edgesOf), a1 = edges[0][0], far = chin*3, jaw = Math.min(2, Math.floor(far)), b1 = edges[jaw][1].map((v, i) => mix(v, edges[jaw + 1][1][i], far - jaw)), short = 1 - .3*chin
  const curve = (o, p, q, lead, reach, turn) => { const size = Math.hypot(q[0] - p[0], q[1] - p[1]), l = Math.hypot(p[0] - o[0], p[1] - o[1]), c = p.map((v, i) => v + (v - o[i])/l*size*lead), d = [q[0] + Math.sin(turn)*size*reach, q[1] - Math.cos(turn)*size*reach]; return t => p.map((v, i) => (1 - t)**3*v + 3*t*(1 - t)**2*c[i] + 3*t*t*(1 - t)*d[i] + t**3*q[i]) }
  const upper = curve(a4, a0, a1, nape, .34, -1.12), lower = curve(b4, b0, b1, throat, .45, hang)
  body.pop()
  for (const [t, wide] of [[.22, W*.95], [.45, mix(W*.92, n, .4)*1.03], [.68, mix(n, broad, .3)*1.06], [.87, broad*.98]]) {
    const top = upper(t), up = (b.crest ?? 0)*ease(t, .6, .87)
    body.push(between([top[0] - 1.1*up, top[1] + .3*up], lower(t*short), wide))
  }
  head.slice(0, 3).forEach((row, i) => { const top = edges[i][0], end = i < far ? lower(mix(.87*short, 1, (i + 1)/(far + 1))) : edges[i][1]; body.push(between(top, end, row[3], row[4]/Math.hypot(end[0] - top[0], end[1] - top[1]))) })
  body.push(head[3], head[4])
  return body
}
const along = (table, x) => { let i = 0; while (i < table.length - 2 && x > table[i + 1][0]) i++; const [a, b] = [table[i], table[i + 1]], t = clamp((x - a[0])/(b[0] - a[0])); return a.slice(1).map((v, k) => mix(v, b[k + 1], t)) }
/** The folded wing from the side: how far back, then its upper and lower edge in shares of half the body's height. */
const FOLD = [[0, .2, .06], [.03, .38, -.1], [.08, .6, -.27], [.18, .78, -.44], [.38, .84, -.42], [.58, .72, -.16], [.76, .56, .1], [.9, .42, .24], [1, .33, .29]]

/** The bones at rest, wings spread, in centimetres. */
export function restOf(name) {
  const b = builds[name], spine = spineOn(rowsOf(name)), D = b.deep/2, W = b.wide/2, p = row => { const s = spine.at(row); return [0, s.y, s.z] }, ground = -(D*1.0 + b.shank*.8), out = { Body: [0, 0, 0], Neck: p(6.5), Head: p(9.6), Tail: p(.8) }
  for (const [side, s] of [['L', 1], ['R', -1]]) {
    const root = [s*W*.66, D*.56, .2*b.trunk]
    out['Wing_' + side] = root; out['Wrist_' + side] = [s*b.span*.24, D*.56, .2*b.trunk + .12*b.wing[1]]; out['Folded_' + side] = [s*W*.5, D*.3, .18*b.trunk]
    out['Leg_' + side] = [s*W*.42, -.42*D, .02*b.trunk]; out[`Leg_${side}_Shank`] = [s*W*.44, ground + b.shank*.9, -.04*b.trunk - .1*b.shank]; out['Foot_' + side] = [s*W*.46, ground + b.toe*.06, -.04*b.trunk + .3*b.shank]
  }
  return { ...out, ground }
}

/** The whole bird: { position, normal, tangent, uv, index, joints, weights, parts, rest } in typed arrays and centimetres. */
export function birdShape({ species, detail = 'full' }) {
  const b = builds[species], L = details[detail], light = detail === 'light', spine = spineOn(rowsOf(species)), rest = restOf(species), s = new Shell(jointNames), { last } = spine, D = b.deep/2, W = b.wide/2
  const carry = row => { const neck = ease(row, 5, 8), head = ease(row, 7.6, 10.2); return [['Body', 1 - neck], ['Neck', neck*(1 - head)], ['Head', head]] }
  // More rows where the head is.
  const places = [...Array(L.along + 1)].map((_, i) => { const t = i/L.along; return light ? [0, 1.1, 2.6, 4.4, 6, 7.4, 8.8, 10, 11.2, 12.6, 14][i] : t < .46 ? t/.46*7.2 : 7.2 + (t - .46)/.54*(last - 7.2) })
  s.part('Body', () => {
    s.net(L.along, L.round, (i, j) => { const row = places[Math.round(i*L.along)], turn = j*2, half = turn <= 1 ? turn : 2 - turn, p = spine.on(row, half); return [[turn <= 1 ? p[0] : -p[0], p[1], p[2]], inside('body', row/last, half), carry(row)] }, { round: true })
    const c = spine.at(0), first = s.index.length, middle = s.add([0, c.y, c.z - .01*b.trunk], inside('body', 0, .5), carry(0))
    for (let j = 0; j < L.round; j++) s.index.push(middle, j, (j + 1) % L.round)
    s.face(first, [0, 0, -1])
    const face = spine.at(last), front = s.index.length, end = s.add([0, face.y, face.z + .02*b.head[2]], inside('body', 1, .5), carry(last))
    for (let j = 0; j < L.round; j++) s.index.push(end, L.along*L.round + j, L.along*L.round + (j + 1) % L.round)
    s.face(front, [0, 0, 1])
  })
  // The tail, half spread. Its bone narrows and widens it.
  s.part('Tail', () => {
    const c = spine.at(.8), [long, wide, shorter] = b.tail, back = c.z - (-.5*b.trunk) + long, n = L.tail
    for (const side of light ? [1] : [1, -1]) s.net(light ? 1 : 2, light ? 2 : n*2, (i, j) => {
      const q = 2*j - 1, notch = light || Math.round(j*n*2) % 2 ? 0 : .035*ease(i, .6, 1), l = back*i*(1 - (shorter > 0 ? shorter*Math.abs(q)**1.4 : -shorter*(1 - Math.abs(q)))*i - notch), w = wide*mix(.36, .95, i)*q
      return [[w, c.y + .1*D - .03*l*i - .3*w*w/wide + (light ? 0 : (side > 0 ? .05 : -.16)*D*(1 - i)**2), c.z - l], inside('tail', j, side > 0 ? i*.5 : .5 + i*.5), [['Tail', 1]]]
    }, { out: [0, side, 0] })
  })
  // Nine long feathers with a gap between each at the tip of the wing, and a smooth edge nearer the body.
  const stops = light ? L.open[1] : [...L.open[1], ...[...Array(18)].map((_, k) => .5 + (k + 1)/36)]
  const shape = wings[b.wing[0]], chord = b.wing[1], reach = b.span/2, start = W*.62
  const rowAtZ = z => { let a = 0, c = 7; for (let k = 0; k < 18; k++) { const m = (a + c)/2; if (spine.at(m).z < z) a = m; else c = m } return (a + c)/2 }
  for (const [side, sign] of [['L', 1], ['R', -1]]) {
    const flip = ([x, y, z]) => [sign*x, y, z]
    s.part('Folded wing ' + side, () => {
      const front = .36*b.trunk, back = mix(-.5*b.trunk, -.5*b.trunk - b.tail[0], b.wing[2]), tail = b.tail[1]*.36
      s.net(...L.fold, (i, j) => {
        const a = light ? mix(.07, 1, i) : mix(i, i*i*(3 - 2*i), .6), z = mix(front, back, a), [up, low] = along(FOLD, a), y0 = mix(up, low < 0 ? low*(b.cover ?? 1) : low, j)*D, tip = ease(a, .62, 1)
        const c = spine.at(rowAtZ(Math.max(z, -.5*b.trunk))), y = y0 + .5*(c.y - .05*D)*(1 - tip), h = (y - c.y)/(y > c.y ? c.up : c.down), on = z > -.56*b.trunk ? c.w*Math.sqrt(Math.max(.03, 1 - Math.min(.97, h*h))) : 0
        // Over the tail the long feathers of both wings nearly meet.
        const edge = 1 - Math.abs(2*j - 1)**3, lift = light ? (.05 + .16*edge)*(1 - .5*tip) - (i ? 0 : .05) : mix(-.07 - .14*(1 - ease(a, 0, .14)), .1*(1 - .4*tip), ease(1 - Math.abs(2*j - 1), 0, .36)*ease(a, 0, .09)), x = Math.max(on, mix(W*.62, tail, ease(a, .5, 1))) + W*lift
        return [flip([x, y, z]), inside('folded', i, j), [['Folded_' + side, 1]]]
      }, { out: [sign, .5, 0] })
    })
    for (const face of light ? [1] : [1, -1]) s.part((face > 0 ? 'Wing ' : 'Wing under ') + side, () => s.net(L.open[0], stops.length - 1, (i, j) => {
      const column = Math.round(j*(stops.length - 1)), x = stops[column], root = x < .52 ? x : .52 + (x - .52)*.6, [lead] = along(shape.lead, root), [trail] = along(shape.trail, x), tip = ease(x, .55, .98), notch = light || x < .5 || column % 2 || j === 1 ? 0 : mix(.03, shape.fingers, tip)*ease(i, .45, 1)
      const q = i*(1 - notch), z = mix(lead, trail, q)*chord, arch = .07*chord*Math.sin(Math.PI*Math.min(1, i*1.3)**.7)*(1 - .6*tip), wrist = ease(x, .4, .6), high = D*.56 + arch + face*.012*chord*(1 - i)*(1 - tip) + .03*reach*Math.sin(x*Math.PI) - .05*reach*tip*i
      return [flip([mix(start, reach, mix(root, x, q**.8)), high, .2*b.trunk + z*.92]), inside(face > 0 ? 'top' : 'under', x, i), [['Wing_' + side, 1 - wrist], ['Wrist_' + side, wrist]]]
    }, { out: [0, face, 0] }))
    // Only the cap of the eye rises out of the head. Its outermost ring lies under the skin.
    const { row, turn, size } = eyeOf(species), eye = spine.on(row, turn), r = size*b.head[0]/2, step = (a, q) => { const d = a.map((v, k) => v - q[k]), l = Math.hypot(...d); return d.map(v => v/l) }
    const cross = (p, q) => [p[1]*q[2] - p[2]*q[1], p[2]*q[0] - p[0]*q[2], p[0]*q[1] - p[1]*q[0]], unit = (v, g = 1) => { const l = Math.hypot(...v)*g; return v.map(q => q/l) }, skin = cross(step(spine.on(row, turn + .03), spine.on(row, turn - .03)), step(spine.on(row + .15, turn), spine.on(row - .15, turn)))
    const out = unit(skin, Math.sign(skin[0])), down = unit(cross([0, 0, 1], out), -1), ahead = unit(cross(out, down), -1)
    if (!light) s.part('Eye ' + side, () => s.net(...L.eye, (i, j) => {
      const [wide, high] = [[1.2, -.12], [.99, .07], [.82, .21], [.49, .33], [0, .38]][Math.round(i*4)], t = j*2*Math.PI
      return [flip(eye.map((v, k) => v + r*(wide*(Math.cos(t)*ahead[k] + Math.sin(t)*down[k]) + high*out[k]))), inside('eye', .5, i), [['Head', 1]]]
    }, { round: true, out: [sign, 0, 0] }))
    s.part('Leg ' + side, () => {
      const hip = rest['Leg_' + side].map((v, q) => q ? v : sign*v), heel = rest[`Leg_${side}_Shank`].map((v, q) => q ? v : sign*v), toe = rest['Foot_' + side].map((v, q) => q ? v : sign*v), thick = light ? b.shank*.055 + b.deep*.008 : Math.max(.055, .035*b.deep - .08)
      const tube = (from, to, rings, bones, name, close) => {
        const first = s.count, n = L.leg, d = to.map((v, q) => v - from[q]), l = Math.hypot(...d), u = [1, 0, 0], k = d[0]/l, e = u.map((v, q) => v - k*d[q]/l), el = Math.hypot(...e), A = e.map(v => v/el), B = [d[1]*A[2] - d[2]*A[1], d[2]*A[0] - d[0]*A[2], d[0]*A[1] - d[1]*A[0]].map(v => v/l)
        s.net(rings.length - 1, n, (i, j) => { const [t, r0, flat = 1] = rings[Math.round(i*(rings.length - 1))], a = j*2*Math.PI, c = from.map((v, q) => mix(v, to[q], t)); return [flip(c.map((v, q) => v + r0*Math.cos(a)*A[q] + r0*flat*Math.sin(a)*B[q])), inside(name, t, Math.abs(2*j - 1)), bones(t)] }, { round: true })
        return [first, close]
      }
      if (light) { tube(hip, toe, [[0, thick*2.2], [1, thick]], t => [[t ? `Leg_${side}_Shank` : 'Leg_' + side, 1]], 'leg') } else {
        tube(hip, heel, [[-.15, .2*b.deep, 1.3], [.35, .15*b.deep, 1.2], [.74, Math.max(.07*b.deep, thick*1.7)], [1.03, thick*1.2]], t => [['Leg_' + side, 1 - .5*ease(t, .8, 1)], [`Leg_${side}_Shank`, .5*ease(t, .8, 1)]], 'thigh')
        tube(heel, toe, [[0, thick*1.25], [.16, thick*.95], [1, thick*.95]], () => [[`Leg_${side}_Shank`, 1]], 'leg')
      }
      const hold = [['Foot_' + side, 1]], flat = b.web ? .8 : 1, T = b.toe
      for (const [angle, share] of light ? [[0, 1]] : [[.5, .82], [0, 1], [-.46, .8], [Math.PI, b.web ? .2 : .58]]) {
        const size = T*share, to = [toe[0] + Math.sin(angle)*size, rest.ground + .03*T, toe[2] + Math.cos(angle)*size]
        if (light) { const first = s.index.length, a = s.add(flip([toe[0], rest.ground + .1*T, toe[2] - .5*T]), inside('leg', .9, .3), hold), c = s.add(flip([to[0] + .3*T, rest.ground, to[2]]), inside('leg', .9, .3), hold), d = s.add(flip([to[0] - .3*T, rest.ground, to[2]]), inside('leg', .9, .3), hold); s.index.push(a, c, d); s.face(first, [0, 1, 0]); continue }
        // A toe is a wedge that ends in a claw.
        const dir = [Math.sin(angle), 0, Math.cos(angle)], across = [dir[2], 0, -dir[0]], w = thick*.82
        s.net(3, 4, (i, j) => { const k = Math.round(i*3), [t, r0, y] = [[-.04, 1, .5], [.45, .8, .42], [.8, .62, .36], [1.02, .06, .05]][k], a = j*2*Math.PI + Math.PI/4, c = [toe[0] + dir[0]*size*t, 0, toe[2] + dir[2]*size*t]; return [flip([c[0] + across[0]*w*r0*Math.cos(a), Math.max(rest.ground, rest.ground + w*y*1.9 + w*r0*Math.sin(a)*.9), c[2] + across[2]*w*r0*Math.cos(a)]), inside('leg', k === 3 ? .99 : .55 + .35*t, Math.abs(2*j - 1)), hold] }, { round: true })
      }
      if (b.web && !light) for (const face of [1, -1]) s.net(1, 2, (i, j) => { const a = mix(-.46, .5, j), l = i ? T*(1 - .2*Math.abs(2*j - 1))*flat*1.14 : T*.06; return [flip([toe[0] + Math.sin(a)*l, rest.ground + .012*T + (1 - i)*.05*T + face*.004*T, toe[2] + Math.cos(a)*l]), inside('leg', .7, .2), hold] }, { out: [0, face, 0] })
    })
  }
  // The bill, shut. The picture draws the line of the mouth.
  s.part('Bill', () => {
    const [long, high, wide, kind] = b.bill, K = bills[kind], c = spine.at(last), from = s.count, [more, round] = L.bill, rows = more - (b.web && !light ? 1 : 0), z0 = c.z - .14*long
    const top = t => high*.56*(1 - t**K.ridge), low = t => high*.44*(1 - t**K.under) + K.angle*high*Math.exp(-(((t - .68)/.14)**2))*.4, mouth = t => -K.droop*high*t*t - K.hook*high*ease(t, .78, 1)*.5
    s.net(rows, round, (i, j) => {
      const t = light ? i*.999 : 1 - (1 - i)**1.25, a = j*2*Math.PI, e = Math.cos(a), x = Math.sin(a), w = wide/2*(1 - t**1.5)**.75 + .02*wide
      return [[w*x, c.y + mouth(t) + (e > 0 ? top(t) : low(t))*e, z0 + t*1.14*long - (e < 0 ? .05*long*t : 0)], inside('bill', t, .5 - .5*e), [['Head', 1]]]
    }, { round: true })
    void from
  })
  const normal = normalsOf(s.position, s.index), tangent = light ? [] : tangentsOf(s, normal)
  return { species, detail, position: new Float32Array(s.position), normal: new Float32Array(normal), tangent: new Float32Array(tangent), uv: new Float32Array(s.uv), index: new Uint16Array(s.index), joints: new Uint16Array(s.joints), weights: new Float32Array(s.weights), parts: s.parts, rest }
}
/** The eye: a row of the spine, a turn from the crown (0) to the chin (1), and its width in shares of the head's height. */
export const eyeOf = species => { const [row, turn, size] = builds[species].eye ?? [11.35, .42, .2]; return { row, turn, size } }

import { bump, clamp, ease, mix, mixed, near, paintSteps, rgb, shingles } from './bird-kit.js'
import { birds, islands, spineOf } from './duck-body.js'
import { noise } from './noise.js'
import { never } from './steps.js'

// The plumage of a duck, painted feather by feather into three pictures: colour, relief and shine. Only numbers in byte
// arrays, so a worker or another engine can use them. u and v are those of duck-body.js.

/** The colours of each bird, as sRGB. */
export const plumages = {
  drake: { head: 0x0b4129, sheen: 0x1a3a6c, ring: 0xf1ede3, breast: 0x361b16, flank: 0xbdbab2, line: 0x77746d, belly: 0xcbc8c0, back: 0x6b6053, mantle: 0x948d81, rump: 0x101514, tail: 0xd9d4c8, tailMiddle: 0x6d6257, wing: 0x776e63, wingEdge: 0x989084, flight: 0x51483f, blue: 0x303b7c, under: 0xe3dfd6, bill: 0xa89c3c, billDark: 0x1f1d17, leg: 0xd2501c, eye: 0x1c100a, curl: 0x0d1012 },
  hen: { head: 0x96794f, sheen: 0x3d2c1f, ring: 0xb89b72, breast: 0x997650, flank: 0xa88c68, line: 0x3a2a1e, belly: 0xb39a78, back: 0x8a6c48, mantle: 0x91734d, rump: 0x7f6343, tail: 0xc3ad88, tailMiddle: 0x6d5439, wing: 0x7e6a51, wingEdge: 0xb79c75, flight: 0x5d4e3f, blue: 0x343f7c, under: 0xddd6c8, bill: 0xc9702a, billDark: 0x33281e, leg: 0xd56a2a, eye: 0x1c100a, curl: 0x4a3626 },
  duckling: { head: 0xe8c774, sheen: 0x493726, ring: 0xecca72, breast: 0xeaca78, flank: 0xe0c078, line: 0x3f2f1d, belly: 0xf0dda0, back: 0x5a4733, mantle: 0x5a4733, rump: 0x55432f, tail: 0x6a5439, tailMiddle: 0x33261a, wing: 0x604c36, wingEdge: 0xe6c26c, flight: 0x4a3822, blue: 0x4a3822, under: 0xe8d08a, bill: 0x4d4a47, billDark: 0x2c2a29, leg: 0x4a4436, eye: 0x0c0807, curl: 0x3b2b1a }
}

function painters(bird) {
  const P = Object.fromEntries(Object.entries(plumages[bird]).map(([k, v]) => [k, rgb(v)])), spine = spineOf(bird), chick = bird === 'duckling', drake = bird === 'drake', { long } = spine, unit = long/62
  const fine = bird === 'hen' ? .68 : 1, size = row => fine*sizes(row), sizes = row => chick ? .55 : row < 1.5 ? 1.9 : row < 6.3 ? mix(2.4, 1.5, ease(row, 3.5, 6.3)) : row < 9 ? mix(1.5, .75, ease(row, 6.3, 8.6)) : mix(.75, .45, ease(row, 9, 11))
  const tips = [-1], counts = [], round = row => { const p = spine.at(row); return Math.PI*Math.sqrt((p.w**2 + ((p.up + p.down)/2)**2)/2) }
  while (tips.at(-1) < long) tips.push(tips.at(-1) + size(spine.rowAt(clamp(tips.at(-1)/long)))*(chick ? 1 : .8))
  for (const s of tips) { const row = spine.rowAt(clamp(s/long)); counts.push(Math.max(2, Math.round(round(row)/size(row)))) }
  const skin = shingles(tips, i => counts[i]), wingRows = [-.05, .035, .1, .17, .24, .33, .44, .5, .555, .61, .665, .72, .775, .83, .885, .94, 1]
  const folded = shingles(wingRows.map(x => x*26), i => i < 8 ? 3 : i < 11 ? 5 : 8), coverts = shingles([-.2, 0, .9, 1.7, 2.4, 3.1, 3.7, 4.3, 4.9], i => 26 + 4*i)
  const white = [.94, .93, .89], black = rgb(0x14130f), dark = P.line
  const eyeTurn = birds[bird].eye.turn, loose = chick ? 0 : drake ? .3 : .55 // how far the feathers lie out of their rows

  const body = (ink, u, v) => {
    const row = spine.rowAt(u), s = u*long, n = noise(s*.9, v*14, 3), f = skin(s + loose*noise(s*.45, v*9, 11), v + .012*loose*noise(s*.5, v*8, 12)), fine = noise(s*3.2, v*50, 8), head = ease(row, drake ? 8.9 : 8.3, drake ? 9.3 : 9.9)
    if (chick) {
      // Down: no feathers, just soft hairs along the body.
      ink.set(P.flank)
      ink.over(P.belly, ease(v + .05*n, .6, .8)*(1 - head)); ink.over(P.breast, ease(row, 6, 8)); ink.over(P.head, head)
      const upper = 1 - ease(v + .06*n, mix(.52, .3, ease(row, 5, 8.6)), mix(.66, .42, ease(row, 5, 8.6)))
      ink.over(P.back, upper*(1 - ease(row, 9.5, 10.6)))
      for (const [r, t, wide, high] of [[3.9, .47, .42, .15], [2, .3, .5, .1]]) ink.over(P.ring, ease(1.15*bump(row - r + .6*(v - t), wide)*bump(v - t + .02*n, high) + .12*noise(s*6, v*60, 6), .3, .6))
      // A dark cap, a line through the eye and a spot on the cheek.
      ink.over(P.sheen, head*(1 - ease(v + .03*n, .23, .32))*(1 - .6*ease(row, 14.7, 15))); ink.over(P.sheen, .95*ease(row, 11.2, 11.7)*bump(v - eyeTurn - .01*n, .045)); ink.over(P.sheen, .7*bump(row - 11.9, .35)*bump(v - .6, .045))
      // Short soft wisps, each a little to one side of the next.
      const hair = noise(s*7 + 2.5*n, v*84 + 1.6*noise(s*3, v*20, 7), 5)
      ink.times(1 + .1*hair + .06*fine + .05*n); ink.h = .3*hair + .16*fine; ink.rough = 1
      return
    }
    if (drake) {
      ink.set(P.flank)
      ink.over(P.belly, ease(v, .7, .9))
      // Fine wavy lines across the flanks and shoulders.
      const wave = Math.sin(s*23 + 2.2*noise(s*1.4, v*26, 1) + 5*f.across*f.across), lines = near(row, 2.6, 6.7, .3)
      ink.over(P.line, lines*(.2 + .34*ease(wave, -.1, .8))*(1 - .6*ease(v, .68, .86)))
      ink.over(P.mantle, near(v, .1, .3, .05)*near(row, 2.4, 7, .4)*.75)
      ink.over(P.back, (1 - ease(v + .03*n, .15, .27))*near(row, 1.6, 7.3, .4))
      ink.over(P.rump, (1 - ease(row + .2*n, 1.9, 2.5)))
      ink.over(white, .85*near(row, 1.9, 2.6, .18)*near(v, .42, .72, .05))
      ink.over(P.breast, ease(row + .22*n + .5*bump(v - .5, .25), 6.35, 6.9)*(1 - head))
      // Small soft feathers, so close that only their edges catch a little light.
      ink.times(1 + .1*fine*(1 - head)); ink.feather(f, (1 - .95*head)*mix(.26, .2, ease(row, 6.3, 7)), .4*(1 - head))
      const ring = near(row + .06*n, 8.84, 9.16, .06)*ease(v, .05, .16), green = ease(row + .05*n, 9.08, 9.2)
      ink.over(P.head, green)
      if (green > 0) {
        // The gloss turns to blue and violet on the cheek and the neck.
        ink.over(P.sheen, green*(.12 + .26*ease(noise(s*.25, v*3, 9), -.2, .6))*(1 - .7*ease(row, 12.3, 13.6))); ink.over(black, green*(.28*(1 - ease(v, .08, .24)) + .5*ease(row, 14.3, 15)))
        ink.rough = mix(ink.rough, .4, green); ink.metal = .55*green
        const soft = green*(1 - .85*ease(row, 13.9, 14.8)); ink.times(1 + soft*(.16*noise(s*2.2, v*60, 5) + .08*fine)); ink.h += soft*.14*noise(s*2, v*80, 6)
      }
      ink.over(P.ring, ring)
      if (ring > .3) { ink.metal *= 1 - ring; ink.rough = mix(ink.rough, .85, ring) }
      if (row < 2.3) { ink.rough = .48; ink.metal = .2*(1 - ease(row, 1.9, 2.4)) }
      return
    }
    // The hen: each feather dark with a pale rim and a pale arrow inside.
    ink.set(P.flank)
    ink.over(P.breast, ease(row, 6, 7.5)); ink.over(P.belly, .7*ease(v, .72, .9)); ink.over(P.back, 1 - ease(v, .18, .36))
    const e = f.edge/f.long, a = Math.abs(f.across), heart = ease(e - .1*a + .03*n, .12, .26), arrow = .8*ease(row, 1, 2)*(1 - ease(row, 5.5, 6.5))*bump(e - .62 - .35*a, .1), much = mix(.92, .5, ease(v, .68, .9))*(1 - .9*ease(row, 7.6, 9.6))*(.8 + .2*f.id), pale = ease(f.id, .25, .45)
    ink.over(dark, much*heart*(1 - .75*arrow*pale)); ink.times(1 + .07*fine)
    ink.feather(f, .5*(1 - head), .6*(1 - head))
    // Head: pale with fine dark streaks, a dark cap and a dark line through the eye.
    ink.over(P.head, head); ink.over(P.ring, head*ease(v, .6, .8)*.8)
    const streak = ease(noise(s*1.5, v*95, 4), .02, .5)
    ink.over(P.sheen, head*streak*mix(.72, .22, ease(v, .55, .8))); ink.over(P.sheen, head*.35*ease(noise(s*3.4, v*130, 6), 0, .5)*(1 - ease(v, .6, .85))); ink.over(P.sheen, head*.85*(1 - ease(v + .02*n, .14, .23))*(1 - ease(row, 14.7, 15)))
    ink.over(P.sheen, .88*ease(row, 11.1, 11.8)*bump(v - eyeTurn - .008 - .012*n, .042)); ink.over(P.ring, head*.6*ease(row, 12, 12.6)*bump(v - eyeTurn + .1, .04))
    ink.h += head*.14*noise(s*2, v*80, 6)
  }

  const wing = (ink, u, v) => {
    const n = noise(u*18, v*7, 2), f = folded(u*26, v)
    ink.set(P.wing)
    if (chick) { ink.over(P.wingEdge, .6*ease(u + .1*n, .84, .96)); const hair = noise(u*9, v*40, 5); ink.times(1 + .15*hair); ink.h = .3*hair; ink.rough = .95; return }
    // From the shoulder: coverts, then the shining mirror low on the side, long grey feathers above it and dark tips behind.
    const e = f.edge/f.long
    if (drake) ink.over(P.wingEdge, .5*(1 - ease(u, .3, .6))*(1 - Math.exp(-e*4)))
    else { ink.over(dark, .62*ease(e, .1, .24)*(.7 + .3*f.id)); ink.over(P.wingEdge, .8*(1 - ease(e, .07, .2))) }
    ink.feather(f, .9)
    // Three long feathers that lie over the rest.
    const q = v*4.2 + .25*Math.sin(u*3), t = Math.min(2, Math.floor(q)), part = q - t, lies = ease(u, .3 + .04*t, .4 + .04*t)*(1 - ease(u + .09*(2*part - 1)**2, .84 - .07*t, .87 - .07*t))*(q < 2.6 ? 1 : 0)
    if (lies) { ink.over(drake ? mixed(P.wing, P.wingEdge, .35 + .3*t/2) : mixed(P.wing, dark, .45 - .1*t), lies); if (!drake) ink.over(P.wingEdge, lies*.85*ease(Math.abs(2*part - 1), .74, .9)); ink.times(1 - lies*(.3*bump(part, .1) + .22*bump(part - .5, .035) + .03*Math.sin(u*420 + part*30))); ink.h = mix(ink.h, .5 - .5*part*part, lies) }
    const low = near(v + .012*Math.sin(u*40) + .012*n, .8, .95, .015), bar = (a, b) => low*near(u, a, b, .006)
    ink.over(black, .9*bar(.5, .68))
    const blue = bar(.525, .655)
    ink.over(P.blue, blue)
    if (blue > .2) { const r = Math.abs((u*9) % 1 - .5); ink.times(1 - .3*blue*ease(r, .4, .5)); ink.metal = .55*blue; ink.rough = mix(ink.rough, .3, blue) }
    ink.over(white, .95*(bar(.482, .5) + bar(.68, .7)))
    const end = ease(u - .1*(v - .5), .74, .8)*(1 - lies), stripe = (v*7 + u*3) % 1
    // The feathers of the breast lie over its front.
    if (drake) ink.over(P.breast, (1 - ease(u + .05*n + .02*f.across*f.across, .015, .055))*ease(v, .3, .55))
    ink.over(P.flight, end); ink.times(1 - end*(.35*bump(stripe, .12) + .05*Math.sin(u*300)))
  }
  const open = under => (ink, u, v) => {
    // u from the shoulder to the tip, v from the front edge to the back.
    const q = u*22, j = Math.floor(q), r = (q - j - .5)*2, f = coverts((1 - v/.52)*4.9, u), inner = near(u, .24, .545, .012), flying = ease(v + .035*Math.abs(r)**2, .5, .53)
    ink.set(under ? P.under : P.wing)
    if (!under && bird === 'hen') ink.over(P.wingEdge, .7*(1 - ease(f.edge/f.long, .1, .3)))
    ink.feather(f, under ? .5 : 1)
    if (flying) {
      const feather = under ? mixed(P.under, P.flight, .42) : P.flight
      ink.over(feather, flying)
      if (!under) ink.over(P.wingEdge, flying*.4*ease(-r, .1, .9)*(1 - inner))
      if (!under && inner) {
        const bar = (a, b) => flying*inner*near(v, a, b, .008)
        ink.over(black, bar(.53, .96)); ink.over(P.blue, bar(.6, .87)); ink.metal = .7*bar(.6, .87); ink.rough = mix(ink.rough, .3, bar(.6, .87)); ink.over(white, bar(.505, .555) + bar(.925, 1.1))
      }
      ink.times(1 - flying*(.3*bump(r - .97, .09) + .3*bump(r + .12, .045) + .035*Math.sin(v*260 + Math.abs(r)*22))); ink.h = mix(ink.h, .45 - .35*r + .2*bump(r + .12, .05), flying)
    }
    if (under) ink.times(1 - .1*ease(v, .3, .5))
  }
  const tail = (ink, u, v) => {
    const q = u*16, r = (q % 1 - .5)*2, middle = bump(u - .5, .2), far = v < .5 ? v*2 : (v - .5)*2
    ink.set(P.tail); ink.over(P.tailMiddle, middle*.85); ink.over(P.rump, (1 - ease(far, .12, .34))*(drake ? 1 : .5))
    if (bird === 'hen') ink.over(dark, .5*bump((far*5 + Math.abs(r)*.5) % 1 - .5, .22))
    ink.times((v < .5 ? 1 : .86)*(1 - .3*bump(Math.abs(r) - 1, .14) - .2*bump(r, .06))); ink.h = .3 - .3*r*r; ink.rough = .7
  }
  const bill = (ink, u, v) => {
    const n = noise(u*16, v*30, 4), top = v < .515, height = v/.48
    ink.set(P.bill)
    if (chick) { ink.over(rgb(0xb98a7c), .7*ease(u, .8, .95)) }
    else if (bird === 'hen') ink.over(P.billDark, top ? .85*ease(height + .25*n, .5, .85)*near(u, .1, .82, .12) : 0)
    else ink.over(rgb(0x8c8a36), .5*ease(height, .5, 1)*(1 - u))
    // The nail at the end, the nostril and the edge of the mouth.
    ink.over(P.billDark, .92*(top ? ease(u, .88, .91)*ease(height, .45, .7) : 0)); ink.over(black, top ? .95*bump(u - .33, .065)*bump(height - .84, .06) : 0); ink.times(1 - .3*(top ? bump(height, .06) : 0) + .05*n)
    ink.h = top ? -.5*bump(u - .33, .06)*bump(height - .84, .055) + .04*n : .2*Math.sin(u*120)*bump(height - 1.15, .1); ink.rough = .42
  }
  const foot = (ink, u, v) => {
    const n = noise(u*40, v*40, 2), toe = u > .35 ? Math.cos((u - .35)/.6*Math.PI*4)*.5 + .5 : 0, web = u > .35 ? 1 - toe**3 : 0
    ink.set(P.leg); ink.over(rgb(chick ? 0x2c2a26 : 0x4a3a30), (chick ? .35 : .8)*web*ease(v, .05, .3)); ink.times(1 - .05*Math.abs(Math.sin(v*120 + 2*n))*(u < .33 || toe > .7 ? 1 : .25) + .1*n); ink.over(black, .8*ease(v, .955, .985)*ease(toe, .85, .95))
    ink.h = .05*Math.sin(v*120 + 2*n)*(1 - web); ink.rough = .5 + .25*web
  }
  const eye = (ink, u, v) => { ink.set(P.eye); ink.over(rgb(chick ? 0x22130b : 0x4a2a14), .8*near(v, .38, .62, .04)); ink.over([.01, .01, .01], 1 - ease(v, .34, .4)); ink.rough = .06; ink.h = 0 }
  const curl = (ink, u) => { ink.set(P.curl); ink.times(1 - .3*bump(u - .5, .1)); ink.rough = .4; ink.metal = .3 }
  const lid = ink => { ink.set(mixed(P.head, P.sheen, drake ? .3 : .7)); ink.times(drake ? .8 : .95) }
  return { body, folded: wing, top: open(false), under: open(true), tail, bill, foot, eye, curl, lid }
}

/** The three pictures of a duck, as paintSteps in bird-kit.js gives them. */
export const duckPaintSteps = ({ bird, size }, spent = never) => paintSteps({ paint: painters(bird), islands, size }, spent)

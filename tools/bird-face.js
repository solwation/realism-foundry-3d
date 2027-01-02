// Reads a bird's head from its geometry the way it was read from photographs: a head in profile, in shares of the distance
// from the middle of the eye to the tip of the bill. Usage: node tools/bird-face.js [species …]
import { pathToFileURL } from 'node:url'
import { birdShape, builds, details } from '../src/bird-shape.js'

/**
 * Averages over heads in profile in the iNaturalist 2021 set (Van Horn and others 2021), read against a grid for issue #457. `of` is how many heads;
 * one differs from the next by a tenth to a quarter, and the crown by more, as birds raise and flatten it. eye: its width. bill: its length along the
 * ridge, from where the forehead ends. depth: the bill at that place. crown: how high the head rises over the line from the eye to the tip, no further back than half
 * that line behind the eye. No magpie showed its eye, so it has measures between those of the crow and the jackdaw, with the deeper bill of two magpies.
 */
export const portraits = {
  gull: { eye: .15, bill: .52, depth: .22, crown: .28, of: 4 },
  commonGull: { eye: .2, bill: .55, depth: .21, crown: .37, of: 4 },
  crow: { eye: .13, bill: .7, depth: .35, crown: .29, of: 4 },
  jackdaw: { eye: .15, bill: .73, depth: .33, crown: .36, of: 3 },
  magpie: { eye: .14, bill: .7, depth: .38, crown: .33, of: 0 },
  sparrow: { eye: .2, bill: .51, depth: .38, crown: .47, of: 5 },
  blueTit: { eye: .2, bill: .38, depth: .25, crown: .89, of: 2 },
  greatTit: { eye: .18, bill: .4, depth: .23, crown: .63, of: 3 },
  robin: { eye: .26, bill: .39, depth: .17, crown: .35, of: 2 },
  blackbird: { eye: .2, bill: .44, depth: .21, crown: .44, of: 2 },
  pigeon: { eye: .22, bill: .56, depth: .24, crown: .46, of: 3 },
  woodPigeon: { eye: .18, bill: .51, depth: .24, crown: .42, of: 3 },
  bullfinch: { eye: .15, bill: .5, depth: .42, crown: .32, of: 2 },
  waxwing: { eye: .2, bill: .45, depth: .24, crown: .51, of: 2 }
}

/** The same four measures of one of Foundry's birds. */
export function birdFace(species) {
  const s = birdShape({ species }), { along, round } = details.full
  const corner = i => [...s.position.slice(3*i, 3*i + 3)], far = (p, q) => Math.hypot(p[1] - q[1], p[2] - q[2]), by = (list, axis, sign) => list.reduce((a, p) => sign*p[axis] > sign*a[axis] ? p : a)
  const part = name => { const { start, count } = s.parts.find(p => p.name === name); return [...s.index.slice(start, start + count)].map(corner) }
  // The eye's outermost ring lies under the skin.
  const eye = part('Eye L'), rim = by(eye, 2, 1)[2] - by(eye, 2, -1)[2], middle = [0, 1, 2].map(k => (Math.max(...eye.map(p => p[k])) + Math.min(...eye.map(p => p[k])))/2)
  const tip = by(part('Bill'), 2, 1), reach = far(tip, middle), root = [...Array(round)].map((_, j) => corner(along*round + j)), ridge = by(root, 1, 1)
  // How far a point lies along the line from the eye to the tip, and how high over it.
  const ahead = [1, 2].map(k => (tip[k] - middle[k])/reach), forth = p => ((p[1] - middle[1])*ahead[0] + (p[2] - middle[2])*ahead[1])/reach, over = p => ((p[1] - middle[1])*ahead[1] - (p[2] - middle[2])*ahead[0])/reach
  const crown = Math.max(...part('Body').filter(p => forth(p) > -.5).map(over))
  return { eye: rim/1.2/reach, bill: far(tip, ridge)/reach, depth: far(ridge, by(root, 1, -1))/reach, crown }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) for (const species of process.argv.length > 2 ? process.argv.slice(2) : Object.keys(builds)) {
  const face = birdFace(species)
  console.log(species.padEnd(11), Object.keys(face).map(k => `${k} ${face[k].toFixed(2)} (${portraits[species][k].toFixed(2)})`).join('  '))
}

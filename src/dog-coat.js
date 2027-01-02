import { bump, ease } from './fur.js'

// Colours of the dogs' coats. Every edge between two colours is soft and uneven.
const dark = { nose: 0x1b1716, eye: 0x5a3216, claw: 0x2a2320, rim: 0x17110f }
const liver = { nose: 0x4a2a1e, eye: 0x68411b, claw: 0x5a3b28, rim: 0x3a2018 }
/** Each coat is a ground colour with layers on top. */
export const coats = {
  tricolour: { ...dark, base: 0xa26334, layers: [['saddle', 0x1c1716], ['ears', 0x8a4a22], ['belly', 0xf0e6d6], ['chest', 0xf0e6d6], ['socks', 0xf0e6d6], ['muzzle', 0xf0e6d6], ['blaze', 0xf0e6d6], ['tailTip', 0xf0e6d6]], claw: 0x6b5647 },
  'black-and-tan': { ...dark, base: 0x181314, layers: [['tan', 0x8f5026], ['cheeks', 0x8f5026], ['brows', 0x965528], ['shins', 0x8f5026], ['underTail', 0x8f5026]] },
  chocolate: { ...liver, base: 0x5a3b2a, layers: [['belly', 0x6d4a35, .6], ['ears', 0x4a2f21], ['shins', 0x66452f, .5]] },
  yellow: { ...dark, base: 0xd2a868, layers: [['belly', 0xe9d2a6], ['chest', 0xe3c793, .7], ['ears', 0xbd8a49], ['saddle', 0xc4955a, .5], ['muzzle', 0xdcbb84, .7]] },
  black: { ...dark, base: 0x181617, layers: [['belly', 0x231f1f, .7]] },
  cream: { ...dark, eye: 0x3c2110, base: 0xe9d3ae, layers: [['saddle', 0xddb987, .6], ['ears', 0xd3a56c], ['belly', 0xf6eddb], ['chest', 0xf6eddb], ['muzzle', 0xf6eddb], ['shins', 0xf6eddb], ['tailTip', 0xf6eddb]] },
  red: { ...dark, base: 0x9a4a1b, layers: [['saddle', 0x7f3712, .7], ['ears', 0x742f10], ['belly', 0xb9713a], ['chest', 0xb0642f, .7], ['muzzle', 0x9c5426, .7]] },
  blue: { ...dark, base: 0x656a6f, layers: [['saddle', 0x4d5257, .8], ['ears', 0x474b50], ['belly', 0xeee7da], ['chest', 0xeee7da], ['feet', 0xeee7da], ['muzzle', 0xeee7da, .85], ['blaze', 0xeee7da], ['tailTip', 0xeee7da]], eye: 0x6e5233 },
  fawn: { ...dark, base: 0xbf8d58, layers: [['saddle', 0xad7a47, .6], ['belly', 0xe8d7ba], ['chest', 0xe8d7ba, .8], ['ears', 0x7a5636], ['mask', 0x3a2b24, .8]] }
}

/** How much of each layer lies at a place. `at` is in the dog's own proportions. */
export const masks = {
  saddle: p => p.trunk*ease(p.height + .1*p.n, .42, .62)*ease(p.along + .05*p.n, .02, .16)*(1 - .9*ease(p.along + .06*p.n, .72, .86)) + p.tail*(1 - ease(p.tailAt, .1, .75))*.95 + p.thigh*ease(p.height + .1*p.n, .62, .82),
  ears: p => p.ear,
  belly: p => p.trunk*(1 - ease(p.height + .08*p.n, .06, .24)) + p.inner*.9,
  chest: p => (p.trunk + p.neck + .7*p.arm)*ease(p.front + .12*p.n - .14*Math.abs(p.x), .58, .8),
  socks: p => p.leg*(1 - ease(p.knee + .12*p.n, .35, .75)),
  shins: p => p.leg*(1 - ease(p.knee + .1*p.n, .55, 1)),
  feet: p => p.leg*(1 - ease(p.knee + .06*p.n, .12, .3)),
  tan: p => Math.min(1, 1.3*p.trunk*ease(p.along, .72, .9)*bump(Math.abs(p.x) - .36, .22)*bump(p.height + .05*p.n - .34, .2)) + p.inner,
  muzzle: p => p.head*ease(p.snout + .08*p.n - .22*(p.up - .4), .04, .3)*(1 - .75*ease(p.up, .75, 1.1)*(1 - p.stripe)),
  cheeks: p => p.head*ease(p.snout + .1*p.n, -.15, .2)*(1 - ease(p.up + .06*p.n, .55, .85)) + p.neck*0 + p.throat,
  blaze: p => p.head*p.stripe*ease(p.snout, -.95, -.55),
  brows: p => p.head*p.brow,
  mask: p => p.head*ease(p.snout + .08*p.n, .1, .5) + .8*p.head*p.socket,
  tailTip: p => p.tail*ease(p.tailAt + .05*p.n, .6, .8),
  underTail: p => p.tail*(1 - ease(p.tailAt, .12, .3))*ease(-p.up, 0, .5)
}

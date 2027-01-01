import { clothColours, eyeColours, hairColours, skinTones } from '../src/human-colours.js'

// Where each setting of a recipe is shown, in the order people think: what it is, how it looks, its size, what it does,
// and last what concerns the file. Keys that no kind lacks a place for are kept once. A test compares this with the catalog.
const list = text => text.trim().split(/\s+/)
const things = {
  Look: list(`piece item food serving style species breed bird build form dorsal shape age condition coat season frame print layout base
    colour body panel finish board tone paint wood horn rim face hands accent glass liquid closure top handle glaze interior upholstery
    fabric soil grass material metal fittings front legs seam look opening doors hinges shares bare drawers grip button glow foam
    tip trim label lining cord lever tags hopper roast leather mudguards bars rack basket chainguard stem display strap lens lenses
    cushion backs rod panels contents computer power lamp books headphones bedding duvetCover pillowcase ribbon lights lit numbers ticks
    eyes pupils blanket collar text word slate border chalk dust beside garnish ice iceSize haze fizz bead foamColour coarse frost
    grain fade wear wearWidth roughness gloss seed`),
  Size: list(`size width diameter length depth height seatHeight thickness radius taper bowl wall floor tube attachment well drop
    shelves rows heights step plinth coffer seats chaise chaiseWidth chaiseDepth bays count spots groups post grips reach mattress
    backThickness backLean behind fronds stem spread pot darts scatter bell flutes travel foot cloth`),
  Use: list(`hour minute second pose jaw mouth motion light stand hanging fit open left right flap door drawn sweep sag steer crank
    hatch blade lift trigger slide turn track press drive shaft compression wet level fill`),
  Export: list('detail segments sides optics motions meshes')
}
// Keys that belong to another group for one recipe, or come first in theirs.
const own = {
  mug: { Size: ['handle'] }, counterFront: { Size: ['panel'] }, corkscrew: { Use: ['shaft', 'drive'] }, palm: { Size: ['stem'] }, drink: { Look: ['glass', 'colour', 'top', 'foam', 'foamColour'] }, lamp: { Look: ['glow'] }, bell: { Look: ['foot'] },
  blaster: { Look: ['stand'] }, chalkboard: { Look: ['stand'] }, desk: { Look: ['legs'] }
}
const people = {
  Body: list(`age height figure weight muscle neck skin complexion freckles moles blotches pores seed`),
  Face: list(`eyes eyeSize eyeOpening eyebrowColour brows browHeight noseSize noseWidth noseBridge noseTip jaw ears headWidth headLength
    eyeMakeup blush lipstick`),
  Hair: list('hair hairLength hairColour grey beard beardColour moustacheColour'),
  Clothes: list(`top shirt pattern shirtAccent sleeves tucked shirtButtons tie tieColour tieKnot tiePattern tieAccent collar
    braces bracesColour jacket jacketColour lapelColour jacketPattern jacketAccent pocketSquare pocketSquareColour lapelFlower
    waistcoat waistcoatPattern waistcoatAccent waistcoatBack waistcoatLapels scarf scarfColour scarfPattern scarfAccent
    apron apronPattern apronAccent apronLength apronStraps apronBack
    bottom trousers trouserPattern trouserAccent skirt skirtPattern skirtAccent`),
  Shoes: list(`shoeStyle shoes shoePattern shoeAccent shoeEU shoeSize heelRise socks sockPattern sockAccent
    tights tightsPattern tightsAccent tightsSheerness`),
  Accessories: list(`hat hatColour hatPattern hatAccent partyPattern hatSize glasses glassesColour lenses headphones headphonesColour
    earrings necklace ring bracelet watch watchStrap watchDial metal nails nailLength`),
  Pose: list(`stand seat legs feet ringHeight ringRadius rest surface surfaceEdge surfaceTurn hold grip
    smile speech blink pucker browLift`),
  Export: list('detail skeleton animation expressions meshes hairDetail eyeDetail hatDetail trouserDetail shoeDetail')
}
const alive = new Set(list('fish shark pony mussel butterfly earthworm hedgehog bird squirrel dog duck cat'))

/** [[group, keys]] for a recipe: every setting once, in the order to show them. Export is last. */
export function arrange(kind, parameters) {
  const person = kind === 'human' || kind === 'child', places = person ? people : things, left = new Set(Object.keys(parameters))
  const mine = own[kind] ?? {}, moved = new Map(Object.entries(mine).flatMap(([group, keys]) => keys.map(key => [key, group])))
  const groups = Object.entries(places).map(([group, keys]) => {
    const all = (mine[group] ?? []).some(key => keys.includes(key)) ? [...mine[group], ...keys] : [...keys, ...mine[group] ?? []]
    return [group, all.filter(key => (moved.get(key) ?? group) === group && left.delete(key))]
  })
  // A setting without a place is still shown. The test asks for one.
  if (left.size) groups[0][1].push(...left)
  const names = { Use: alive.has(kind) ? 'Pose' : kind === 'clock' ? 'Time' : 'Use' }
  return groups.filter(([, keys]) => keys.length).map(([group, keys]) => [names[group] ?? group, keys])
}
/** Whether a recipe has a place for every setting. Gives those that have none. */
export function unplaced(kind, parameters) {
  const places = kind === 'human' || kind === 'child' ? people : things, known = new Set([...Object.values(places), ...Object.values(own[kind] ?? {})].flat())
  return Object.keys(parameters).filter(key => !known.has(key))
}

const names = {
  seed: 'Variation', ticks: 'Minute marks', detail: 'Level of detail', meshes: 'Separate parts', motions: 'All movements in the file', shaft: 'In its rack',
  sides: 'Sides around', eyes: 'Eye colour', lit: 'Lit', glow: 'Glow', bare: 'Open bays'
}
const personal = {
  detail: 'Whole figure detail', bottom: 'Lower garment', shoeEU: 'Shoe size (EU)', shoeSize: 'Relative shoe size', shirt: 'Shirt colour', trousers: 'Trouser colour',
  skirt: 'Skirt colour', shoes: 'Shoe colour', pattern: 'Shirt pattern', legs: 'Legs when seated', rest: 'Arm on a surface', grip: 'Width of the grip',
  top: 'Shirt', browLift: 'Raised brows', expressions: 'Live face', skeleton: 'Skeleton for movement', hold: 'Holds', metal: 'Metal of the jewellery', grey: 'Grey hair', neck: 'Neck width'
}
/** What a setting is called. */
export function nameOf(kind, key) {
  const person = kind === 'human' || kind === 'child'
  return (person ? personal[key] : null) ?? names[key] ?? spaced(key)
}
const spaced = text => { const plain = String(text).replace(/(?<=.)[A-Z]/g, c => ' ' + c.toLowerCase()).replaceAll('-', ' '); return plain.charAt(0).toUpperCase() + plain.slice(1) }
const called = { 't-shirt': 'T-shirt', followHair: 'As the hair', auto: 'Automatic', style: 'As the style', jacket: 'As the jacket', waistcoat: 'As the waistcoat', tie: 'As the tie', match: 'The same' }
export const choiceName = value => called[value] ?? spaced(value)

const off = ['none', 'off', 'no']
/** [value when off, value when on] of a choice that is only on or off, or null. */
export function switchOf(key, choices) {
  if (choices?.length !== 2) return null
  if (key === 'ticks') return [12, 60]
  if (key === 'meshes') return ['merged', 'parts']
  const none = choices.find(choice => off.includes(choice))
  return none === undefined ? null : [none, choices.find(choice => choice !== none)]
}

const paints = {
  ...clothColours, pink: 0xe08bab, lime: 0x9cc53c, gold: 0xc9a24a, silver: 0xc0c3c6, copper: 0xb5683f, brass: 0xc1984e, steel: 0xb6babc, nickel: 0xaeaca6, titanium: 0x8b8d90,
  walnut: 0x6b4831, oak: 0xc69c6b, darkOak: 0x675139, sonoma: 0xb7986f, mahogany: 0x6a2e1f, pine: 0x2f5340, oxblood: 0x4f1d1f, tan: 0xa8764a, blackBrown: 0x382e29,
  sage: 0xa7b39a, greige: 0xb3aa9c, taupe: 0x8a7d71, lightGrey: 0xbdc1c3, darkGrey: 0x54585c, blueGrey: 0x6f7f8c, lilac: 0xb7a1cf, moss: 0x5c6647, ink: 0x22262d,
  ivory: 0xefe6cf, leather: 0x7a4a28, linen: 0xd9cfba, sky: 0x8fb8d6, rose: 0xd99a98, midnight: 0x1c2440, warm: 0xffd9a0, amber: 0xd98a2c, neutral: 0xf6f1e6,
  velvet: 0x6b1f2c, porcelain: 0xf3f0e8, gilt: 0xcaa04f, enamel: 0xac2c1c, creamware: 0xe6dcc6, celadon: 0x7fa08c, clear: 0xe6eff0, smoke: 0x4b4f52, straw: 0xe3cf7c,
  hazel: 0x7d6a3e, tortoise: 0x7a4a24, crystal: 0xe2e8ea, burgundy: 0x501a30, nude: 0xc08a78
}
// What a colour list has besides colours. They are shown with words.
const words = new Set(['none', 'auto', 'style', 'original', 'usual', 'match', 'mixed', 'glass', 'dark', 'followHair', 'painted', 'metal', 'jacket', 'waistcoat', 'tie'])
/** The colour of each choice, with null for those that are words, or null if the choices are no colours. */
export function swatchesOf(key, choices) {
  if (!choices) return null
  const table = key === 'skin' ? skinTones : /^(hair|eyebrow|beard|moustache)Colour$/.test(key) ? hairColours : key === 'eyes' ? { ...paints, ...eyeColours } : paints
  const colours = choices.map(choice => words.has(choice) ? null : table[choice])
  return colours.some(Number.isInteger) && !colours.includes(undefined) ? colours : null
}

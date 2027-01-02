import * as T from 'three'
import { OrbitControls } from './addons/controls/OrbitControls.js'
import { GLTFLoader } from './addons/loaders/GLTFLoader.js'
import { GLTFExporter } from './addons/exporters/GLTFExporter.js'
import { clock, glass, shadeGlass, shaker, jigger, strainer, scoop, corkscrew, coaster, toolMat } from './src/objects.js'
import { bottle, bottleClosures, bottleRadius } from './src/bottle.js'
import { mug } from './src/mug.js'
import { saucer } from './src/saucer.js'
import { fridge, glassShelf, shelfHeight } from './src/storage.js'
import { lamp } from './src/lamp.js'
import { taps } from './src/taps.js'
import { bean, espresso, espressoPoints, grinder, jug } from './src/espresso.js'
import { spoon } from './src/spoon.js'
import { stool, banquette, loungeTable } from './src/furniture.js'
import { loftBed } from './src/loft-bed.js'
import { sofa } from './src/sofa.js'
import { curtain } from './src/curtain.js'
import { lampshade } from './src/lampshade.js'
import { spotlights } from './src/spotlights.js'
import { chest } from './src/chest.js'
import { bookcase } from './src/bookcase.js'
import { cabinet } from './src/cabinet.js'
import { desk } from './src/desk.js'
import { deskChair } from './src/desk-chair.js'
import { wardrobe } from './src/wardrobe.js'
import { bicycle } from './src/bicycle.js'
import { escooter } from './src/escooter.js'
import { secretary } from './src/secretary.js'
import { belongings } from './src/belongings.js'
import { oktoberfest } from './src/oktoberfest.js'
import { waterfront } from './src/waterfront.js'
import { summer } from './src/summer.js'
import { newYear } from './src/new-year.js'
import { winter } from './src/winter.js'
import { gramophone } from './src/gramophone.js'
import { bell } from './src/bell.js'
import { chalkboard } from './src/chalkboard.js'
import { snacks } from './src/snacks.js'
import { houseplant } from './src/houseplant.js'
import { palm } from './src/palm.js'
import { drink } from './src/drink.js'
import { board } from './src/timber.js'
import { slab } from './src/slab.js'
import { counterFront, cofferedCeiling } from './src/joinery.js'
import { bareChestFrom, child, childHeight, clothColours, human, humanFace } from './src/people.js'
import { partBox } from './src/merged-figure.js'
import { fish } from './src/fish.js'
import { shark } from './src/shark.js'
import { pony } from './src/pony.js'
import { blaster, blasterGear, lightSabre } from './src/toys.js'
import { mussel } from './src/mussel.js'
import { grass } from './src/grass.js'
import { hedge } from './src/hedge.js'
import { weeds } from './src/weeds.js'
import { fallenLeaves } from './src/fallen-leaves.js'
import { savedLeaves } from './src/leaf-light.js'
import { climber, shrub, tree } from './src/tree.js'
import { tracks } from './src/tracks.js'
import { butterfly } from './src/butterfly.js'
import { waterPlants } from './src/water-plants.js'
import { hedgehog } from './src/hedgehog.js'
import { sandToys } from './src/sand-toys.js'
import { earthworm } from './src/earthworm.js'
import { dugTurf } from './src/dug-turf.js'
import { bird, plumagesOf } from './src/bird.js'
import { duck } from './src/duck.js'
import { squirrel } from './src/squirrel.js'
import { dog } from './src/dog.js'
import { cat } from './src/cat.js'
import { modelHash, readModel, settings } from './tools/share.js'
import { asset, resume, watchUpdates } from './updates.js'
import { playback } from './site/playback.js'
import { previewOptions, standing } from './site/body-drag.js'
import { grazeByClick } from './site/grass-play.js'
import { walkByClick } from './site/track-play.js'
import { partControls } from './site/parts.js'
import { photoDialog } from './photo-skin.js'
import { studioLight } from './studio-light.js'
import { scaleFigure } from './site/scale-figure.js'
import { segmentPanel } from './site/segments.js'
import { computeCameraFrame, disposeObject } from './framing.js'
import { createLibraryIndex } from './library.js'
import { library as browser, newest, readView, sorts, writeView } from './search.js'
import { arrange, swatchesOf, switchOf } from './site/settings.js'
import { swedish } from './swedish.js'
import { choiceName, kindName, language, nameOf, t } from './site/words.js'
import { changelogDialog, historyOf, newestFirst, recentReleases, recentState, states } from './site/changelog.js'

const $ = id => document.getElementById(id)
/** What a saved model is called. */
const modelName = entry => language === 'sv' && swedish[entry.path?.match(/([^/]+)\.glb$/i)?.[1]]?.name || entry.name
const canvas = document.querySelector('#stage canvas'), status = $('status')
const passerby = scaleFigure()
passerby.visible = false
const metres = value => `${value.toFixed(1).replace('.', language === 'sv' ? ',' : '.')} m`
const factories = {houseplant,hedge,grass,weeds,fallenLeaves,waterPlants,tracks,tree,shrub,climber,clock,bookcase,cabinet,desk,deskChair,board,glass,human,child,shaker,jigger,bottle,mug,saucer,fridge,glassShelf,lamp,lampshade,spotlights,taps,espresso,grinder,jug,bean,spoon,strainer,scoop,corkscrew,sandToys,earthworm,dugTurf,coaster,toolMat,stool,banquette,loungeTable,sofa,secretary,wardrobe,bicycle,escooter,chest,curtain,loftBed,belongings,winter,summer,gramophone,bell,chalkboard,snacks,palm,fish,shark,pony,mussel,butterfly,hedgehog,bird,squirrel,dog,cat,blaster,blasterGear,lightSabre,duck,drink,oktoberfest,waterfront,newYear,slab,counterFront,cofferedCeiling}
let releases = [], changes = null, places = null
// A model starts from a saved one, its origin. It is active for as long as nothing in it has been changed.
let catalog, kind, params, root, active, origin = null, renderer, close = false, photoSkin = null, contextLost = false
const camera = new T.PerspectiveCamera(36, 1, .001, 80)
const scene = new T.Scene(), controls = new OrbitControls(camera, canvas)

const animatedKinds = new Set([
  'clock','fridge','cabinet','secretary','wardrobe','escooter','bicycle','lampshade','spotlights','taps','shaker','toolMat','bottle','corkscrew','espresso',
  'gramophone','bell','chalkboard','dog','cat','duck','blaster','lightSabre','lamp','loftBed','newYear','winter','palm','houseplant','hedge','waterfront','grass','weeds','fallenLeaves','tracks'
])
function hasAnimation(entry) {
  if (entry.kind === 'human' || entry.kind === 'child') return entry.options?.skeleton === 'humanoid'
  if (entry.kind === 'butterfly') return entry.options?.pose === 'flap'
  if (entry.kind === 'shark') return (entry.options?.form ?? 'swimmer') === 'swimmer'
  if (['hedgehog', 'pony', 'earthworm'].includes(entry.kind)) return true
  if (entry.kind === 'sandToys') return entry.options?.item === 'bucket'
  if (entry.kind === 'fish') return entry.options?.pose !== 'hang'
  if (entry.kind === 'waterfront') return entry.options?.item !== 'quay'
  if (entry.kind === 'belongings') return entry.options?.item === 'umbrella'
  if (entry.kind === 'winter') return entry.options?.lights === 'twinkle'
  return animatedKinds.has(entry.kind)
}

controls.touches.TWO = T.TOUCH.DOLLY_PAN
let space = false, panPointer = null
function endPan() {
  const id = panPointer?.pointerId
  panPointer = null
  if (id != null && canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id)
}
function releaseSpace() {
  space = false
  endPan()
}
window.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    if (!$('controls-help').hidden) closeHelp()
    if (document.body.classList.contains('immersive')) setImmersive(false)
  }
  if (e.code !== 'Space' || e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return
  if (e.target !== canvas && !(e.target === document.body && canvas.matches(':hover'))) return
  e.preventDefault()
  if (!e.repeat) space = true
})
window.addEventListener('keyup', e => { if (e.code === 'Space') releaseSpace() })
window.addEventListener('blur', releaseSpace)
canvas.addEventListener('blur', releaseSpace)
document.addEventListener('visibilitychange', () => {
  releaseSpace()
  if (!document.hidden && !contextLost && root) draw()
})
canvas.addEventListener('pointerdown', e => {
  if (!space || e.pointerType !== 'mouse' || e.button !== 0 || !controls.enabled) return
  e.stopImmediatePropagation()
  canvas.focus({ preventScroll: true })
  canvas.setPointerCapture(e.pointerId)
  panPointer = e
}, true)
canvas.addEventListener('pointermove', e => {
  if (e.pointerId !== panPointer?.pointerId) return
  controls.pan(e.clientX - panPointer.clientX, e.clientY - panPointer.clientY)
  panPointer = e
})
canvas.addEventListener('pointerup', e => { if (e.pointerId === panPointer?.pointerId) endPan() })
for (const type of ['pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(type, e => { if (e.pointerId === panPointer?.pointerId) releaseSpace() })
}
controls.zoomSpeed = .65

const player = playback($('stage'), () => {
  if (['human', 'child', 'dog', 'cat', 'duck', 'waterfront'].includes(kind)) lightPreview.update()
  draw()
}, controls, () => parts.reset(), () => awaken())
// A click on the model stops what plays, so that the part starts from its own place.
const parts = partControls({ canvas, camera, panel: $('animations'),
  draw: () => { if (kind === 'human' || kind === 'child') lightPreview.update(); draw() },
  blocked: () => space || exportsPending || contextLost,
  before: () => { if (!$('stop').disabled) player.stop() }, awaken })
grazeByClick({ canvas, camera, model: () => kind === 'grass' && !exportsPending && !contextLost && mounted, draw, before: () => { if (!$('stop').disabled) player.stop() } })
walkByClick({ canvas, camera, model: () => kind === 'tracks' && !exportsPending && !contextLost && mounted, draw, before: () => { if (!$('stop').disabled) player.stop() } })
const adviseSegments = segmentPanel(() => ({ catalog, kind, params, root, make: factories[kind], camera, height: canvas.height }))

function draw() {
  if (contextLost || document.hidden || !renderer) return
  // A tall tree is seen from far away, and its leaves need the precision of a near plane that follows.
  const near = kind === 'clock' ? controls.getDistance() * .2 : ['tree', 'shrub', 'climber'].includes(kind) ? controls.getDistance() * .01 : .001, far = Math.max(80, controls.maxDistance * 1.5)
  if (camera.near !== near || camera.far !== far) {
    camera.near = near
    camera.far = far
    camera.updateProjectionMatrix()
  }
  if (root) renderer.render(scene, camera)
  adviseSegments()
}

const target = controls.target.clone(), shift = new T.Vector3()
let lastDistance = controls.getDistance()
controls.addEventListener('change', () => {
  shift.subVectors(target, controls.target)
  const pan = root && !exportsPending && lastDistance && shift.lengthSq() > 1e-14 && player.pan(shift.divideScalar(lastDistance))
  target.copy(controls.target)
  lastDistance = controls.getDistance()
  if (!pan) draw()
})
canvas.onkeydown = e => {
  const delta = { ArrowLeft: [-.12, 0], ArrowRight: [.12, 0], ArrowDown: [0, .12], ArrowUp: [0, -.12] }[e.key]
  if (!delta) return
  e.preventDefault()
  if (space) return controls.pan(Math.sign(delta[0]) * 24, Math.sign(delta[1]) * 24)
  const orbit = new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target))
  orbit.theta += delta[0]; orbit.phi += delta[1]
  camera.position.setFromSpherical(orbit.makeSafe()).add(controls.target)
  controls.update()
}

function frame(bounds) {
  endPan()
  player.resetPan()
  bounds ??= new T.Box3().setFromObject(root, true)
  if (passerby.visible) bounds = bounds.clone().expandByObject(passerby)
  const framed = computeCameraFrame(bounds, kind, params, camera.aspect)
  controls.target.copy(framed.target)
  let d = framed.distance
  const eyes = partBox(root, 'Eyes')
  $('face').hidden = !eyes
  $('face').setAttribute('aria-pressed', String(close))
  parts.close(!!eyes && close)
  if (eyes && close) {
    eyes.getCenter(controls.target)
    controls.target.add(new T.Vector3(0, -.02, -.07))
    d = .62 / Math.min(1, camera.aspect)
    const dir = framed.position.clone().sub(framed.target).divideScalar(framed.distance || 1)
    camera.position.copy(controls.target).addScaledVector(dir, d)
  } else {
    camera.position.copy(framed.position)
  }
  controls.minDistance = .35 * d; controls.maxDistance = 4 * d
  target.copy(controls.target)
  controls.update()
  draw()
}
$('reset').onclick = () => { close = false; player.stop(); parts.reset(); frame() }
$('face').onclick = () => { close = !close; $('tools').hidePopover(); frame() }

/** Gives the picture the size of its place on the page. */
function fit() {
  if (!renderer || contextLost || !canvas.clientWidth || !canvas.clientHeight) return false
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
  camera.aspect = canvas.clientWidth / canvas.clientHeight
  camera.updateProjectionMatrix()
  return true
}
function resize() {
  if (fit() && root) {
    const offset = camera.position.clone().sub(controls.target).divideScalar(controls.maxDistance)
    frame()
    camera.position.copy(controls.target).addScaledVector(offset, controls.maxDistance)
    controls.update()
    draw()
  }
}

let mounted, lightPreview
/** A tree fills the picture whatever its height, so a person beside it shows how large it is, and the crown is told in metres. */
function measure(bounds) {
  passerby.visible = ['tree', 'shrub', 'climber'].includes(kind) && page !== 'sounds'
  if (!passerby.visible) return
  const { min, max } = passerby.userData.beside = bounds
  passerby.position.set(max.x + .6, 0, 0)
  scene.add(passerby)
  const output = rowOf('spread')?.querySelector('output')
  if (output) output.textContent = `${Math.round((params.spread ?? 1) * 100)} % · ${metres(Math.max(max.x - min.x, max.z - min.z))}`
}
function unmount() {
  parts.clear()
  player.clear()
  mounted = null
  const old = root
  root = null
  passerby.visible = false
  if (old) {
    scene.remove(old)
    disposeObject(old, { keepTextures: new Set([scene.environment]) })
    renderer?.renderLists.dispose()
  }
  $('face').hidden = true
  if (renderer && !contextLost) {
    scene.background = null
    renderer.clear()
  }
}

function mount(model, reset = true) {
  parts.clear()
  if (page !== 'sounds') {
    player.load(kind, params, model, motion.matches)
    parts.load(kind, params, model, motion.matches)
    if (parts.asleep()) player.sleep(standing(kind, params) ? 'Walk' : 'Look around')
  }
  mounted = model
  const old = root
  if (old) scene.remove(old)
  root = model.root
  scene.add(root)
  const bounds = new T.Box3().setFromObject(root, true)
  passerby.visible = false
  lightPreview.mount(root, bounds, kind, params)
  measure(bounds)
  // The bar below the model may have come or gone.
  const { clientWidth: wide, clientHeight: high } = canvas, ratio = renderer.getPixelRatio()
  if (canvas.width !== Math.floor(wide * ratio) || canvas.height !== Math.floor(high * ratio)) { if (reset) fit(); else resize() }
  if (reset) frame(bounds); else draw()
  if (old) {
    disposeObject(old, { keepTextures: new Set([scene.environment]) })
    renderer.renderLists.dispose()
  }
}

// Help popover, immersive mode, panel toggle
function closeHelp() {
  $('controls-help').hidden = true
  $('help-toggle').setAttribute('aria-expanded', 'false')
}
$('help-toggle').onclick = () => {
  const open = $('controls-help').hidden, can = { face: !$('face').hidden, parts: !$('parts').hidden }
  if (standing(kind, params)) can[parts.asleep() ? 'asleep' : 'pose'] = true
  for (const node of $('controls-help').querySelectorAll('[data-for]')) node.hidden = !node.dataset.for.split(' ').some(what => can[what])
  $('tools').hidePopover()
  $('controls-help').hidden = !open
  $('help-toggle').setAttribute('aria-expanded', String(open))
}
$('help-close').onclick = () => { closeHelp(); ($('help-toggle').checkVisibility() ? $('help-toggle') : $('more')).focus() }
$('tools').addEventListener('beforetoggle', e => {
  const { bottom, right } = $('more').getBoundingClientRect()
  if (e.newState === 'open') Object.assign($('tools').style, { top: bottom + 6 + 'px', right: innerWidth - right + 'px' })
})

function setImmersive(on) {
  document.body.classList.toggle('immersive', on)
  $('fullscreen').setAttribute('aria-pressed', String(on))
  resize()
}
$('fullscreen').onclick = () => setImmersive(!document.body.classList.contains('immersive'))

$('toggle-panel').onclick = () => {
  const collapsed = document.body.classList.toggle('panel-collapsed')
  $('toggle-panel').setAttribute('aria-expanded', String(!collapsed))
  resize()
}

// Keep a single set of links, with the same keyboard order at every width.
const compactHeader = matchMedia('(max-width: 850px), (max-height: 460px)')
const navigation = $('navigation')
const foot = document.querySelector('footer')
const links = [...foot.querySelectorAll('a')]
function arrangeHeader() {
  if (navigation.matches(':popover-open')) navigation.hidePopover()
  navigation.popover = compactHeader.matches ? 'auto' : null
  const destination = compactHeader.matches ? $('menu-links') : foot
  destination.append(...links)
  document.body.classList.remove('header-away')
}
arrangeHeader()
compactHeader.addEventListener('change', arrangeHeader)
navigation.addEventListener('click', event => {
  if (event.target.closest('a') && navigation.matches(':popover-open')) navigation.hidePopover()
})
$('language').value = language
$('language').onchange = () => {
  try { localStorage.setItem('language', $('language').value) } catch { /* Without storage the browser chooses. */ }
  location.reload()
}
let previousScroll = 0
$('scroll-panel').addEventListener('scroll', event => {
  const top = event.target.scrollTop
  if (compactHeader.matches && page === 'library' && !navigation.matches(':popover-open')) {
    if (top < 12 || top < previousScroll) document.body.classList.remove('header-away')
    else if (top > 56 && top > previousScroll) document.body.classList.add('header-away')
  }
  previousScroll = top
})
document.querySelector('.topbar').addEventListener('focusin', () => document.body.classList.remove('header-away'))

// On a phone the settings lie in a sheet below the model. Done folds it away.
function setSheet(open) {
  document.body.classList.toggle('sheet-closed', !open)
  $('customize').textContent = t(open ? 'Done' : 'Customize')
  $('customize').ariaExpanded = String(open)
  resize()
}
$('customize').onclick = () => setSheet(document.body.classList.contains('sheet-closed'))

// Grid / List view toggle
function setListView(list) {
  $('saved').classList.toggle('list-view', list)
  $('view-grid').setAttribute('aria-pressed', String(!list))
  $('view-list').setAttribute('aria-pressed', String(list))
}
$('view-grid').onclick = () => setListView(false)
$('view-list').onclick = () => setListView(true)

let page, link, copied, invalid = false, exportsPending = 0, lib = null
let draft = { kind: 'clock', options: { diameter: .32 } }

$('share').onclick = async () => {
  buildNow()
  const url = link
  try {
    await navigator.clipboard.writeText(url)
    if (url !== link) return
    $('share').querySelector('span').textContent = t('Link copied')
    clearTimeout(copied)
    copied = setTimeout(() => $('share').querySelector('span').textContent = t('Copy link'), 2200)
  } catch {
    if (url !== link) return
    const dialog = $('manual-link'), input = dialog.querySelector('input')
    input.value = url
    dialog.showModal()
    input.select()
  }
}

function setStatus(text, isNotice = false) {
  status.textContent = text
  status.classList.toggle('notice', isNotice)
  status.classList.toggle('seen', hintsSeen.has(text))
  clearTimeout(hintShown)
  if (!isNotice) hintShown = setTimeout(() => status.classList.add('seen'), 6000)
}

function describe(update = true) {
  invalid = false
  const local = kind === 'human' && photoSkin
  const hash = local ? '#tools' : modelHash(catalog, kind, params, active)
  link = local ? null : location.origin + location.pathname + hash
  $('share').disabled = !!local
  $('share').querySelector('span').textContent = t('Copy link')
  $('private').hidden = !local
  if (page === 'tools') draft = { kind, options: { ...params }, photo: photoSkin, origin }
  if (update && page !== 'viewer' && location.hash !== hash) history.replaceState({ ...history.state, page }, '', hash)
  $('title').textContent = active ?? origin ? modelName(active ?? origin) : kindName(kind)
  const own = page === 'tools' && changed()
  $('source').hidden = !own
  showVersion()
  $('recipe').textContent = JSON.stringify({ kind, options: params }, null, 2)
  $('copy').textContent = t('Copy JSON')
  for (const b of $('saved').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(b._entry === origin))
  }
  for (const b of $('variants').children) b.setAttribute('aria-pressed', String(b._entry === origin))
}

// The version of the model on screen. Opens what has changed in it.
function showVersion() {
  const entry = active ?? origin ?? { kind }, history = historyOf(releases, entry), button = $('model-version')
  button.hidden = !history.length || !$('source').hidden
  if (!history.length) return
  button.textContent = 'v' + history[0].version
  button.ariaLabel = t('v{0}. Show what changed in {1}', history[0].version, $('title').textContent)
  button.onclick = () => changes.model($('title').textContent, entry)
}

function controlsHint() {
  if (standing(kind, params) && root.getObjectByName('hips')?.isBone) return t('Drag to turn · Drag hands, feet or head')
  return $('part-buttons').childElementCount && !$('parts').hidden ? t(finger ? 'Drag to turn · Tap or drag what opens or moves' : 'Drag to turn · Click or drag what opens or moves') : hint
}
const finger = matchMedia('(pointer: coarse)').matches
const hint = t(finger ? 'Drag to turn · Two fingers to move · Pinch to zoom' : 'Drag to turn · Space + drag to move · Scroll to zoom')
// Each hint is shown for a few seconds, until the model is moved for the first time.
let hintShown
const hintsSeen = new Set()
try { for (const text of JSON.parse(localStorage.getItem('hints')) ?? []) hintsSeen.add(text) } catch { /* No storage, so they show once a visit. */ }
canvas.addEventListener('pointerup', () => {
  if (status.matches('.notice') || !root) return
  hintsSeen.add(status.textContent)
  status.classList.add('seen')
  try { localStorage.setItem('hints', JSON.stringify([...hintsSeen])) } catch { /* As above. */ }
})
const motion = matchMedia('(prefers-reduced-motion: reduce)')
motion.addEventListener('change', () => {
  parts.reset()
  parts.reduce(motion.matches)
  if ($('download').disabled) return
  player.stop()
  if (kind === 'winter' && !active) generate(false)
  else if (mounted && (kind === 'lamp' || kind === 'winter' || kind === 'newYear' || kind === 'human' || kind === 'child' || kind === 'espresso')) {
    player.load(kind, params, mounted, motion.matches)
    if (parts.asleep()) player.sleep(standing(kind, params) ? 'Walk' : 'Look around')
  }
})

// A model takes up to seconds to build, and nothing else moves meanwhile. So while a control is dragged only the control
// changes, and the model follows when it is let go or has rested.
const REST = { drag: 700, keys: 300 }
let waiting, reframe = false
function buildSoon(after) { clearTimeout(waiting); waiting = setTimeout(buildNow, after) }
function buildNow() {
  if (!waiting) return
  const around = reframe
  if (generate(false) && around) frame()
}
function stopWaiting() { clearTimeout(waiting); waiting = null; reframe = false }
/** `use` takes the value from the input. With `around` the view is set anew for the new size when the input is let go. */
function adjust(input, use, around = false) {
  let keys = false
  input.addEventListener('keydown', () => { keys = true })
  input.addEventListener('pointerdown', () => { keys = false })
  input.oninput = () => { use(); buildSoon(keys ? REST.keys : REST.drag) }
  input.onchange = () => {
    if (!waiting) { if (around && !invalid) frame(); return }
    reframe ||= around
    // A held key changes the value many times a second.
    if (!keys) buildNow()
  }
}

/** Builds the recipe, or what `shown` makes of it for the preview. A download then builds the recipe itself. */
function make(shown) {
  const options = kind === 'human' && photoSkin ? { ...params, skinMap: photoSkin } : params, preview = shown(options)
  const made = factories[kind](preview, kind === 'winter' ? { reducedMotion: motion.matches } : undefined)
  if (preview !== options) made.fileOptions = { ...options }
  made.live?.({ detail: innerWidth < 700 ? 'light' : 'full' })(2, { tilt: [0, 0] })
  return made
}

/** Changes the person on screen for the same one with a skeleton and a live face. */
function awaken() {
  let made
  try { made = make(options => ({ ...options, skeleton: 'humanoid', expressions: 'live' })) } catch (e) { if (e instanceof RangeError) return false; throw e }
  player.stop()
  mount(made, false)
  setStatus(controlsHint(), false)
  return true
}

function generate(reset = true, update = true) {
  stopWaiting()
  player.stop()
  let made
  try {
    params = settings(catalog, kind, params)
    made = make(options => previewOptions(kind, options))
  } catch (e) {
    if (!(e instanceof RangeError)) throw e
    invalid = true
    setStatus(t('{0}|does not fit', e.message), true)
    return
  }
  active = origin && !photoSkin && !changed() ? origin : null
  mount(made, reset)
  setStatus(kind === 'winter' && motion.matches ? hint + ' · ' + t('Reduced motion turns lights off') : controlsHint(), false)
  describe(update)
  return true
}

// What the model was before the person changed it.
const before = () => settings(catalog, kind, origin?.options ?? {})
const sorted = values => JSON.stringify(Object.entries(values).sort(([a], [b]) => a < b ? -1 : 1))
const changed = () => !!photoSkin || sorted(settings(catalog, kind, params)) !== sorted(before())

function follow(p, value) {
  const [end, extra] = value < p.default ? [p.min, p.minWith] : [p.max, p.maxWith]
  for (const key of Object.keys({ ...p.minWith, ...p.maxWith })) {
    const usual = catalog.recipes[kind].parameters[key].default
    const x = usual + ((extra?.[key] ?? usual) - usual) * (value - p.default) / (end - p.default)
    params[key] = Math.round(x * 1e4) / 1e4
    const input = $('option-' + key)
    input.value = params[key] * 1000
    input.previousElementSibling.querySelector('output').textContent = input.value + ' mm'
  }
}

function enable() {
  if (kind === 'human') {
    const dress = params.bottom === 'dress', skirted = dress || params.bottom === 'skirt'
    $('shirt-help').hidden = params.shirt !== 'none'
    $('trousers-help').hidden = params.trousers !== 'none' || skirted
    $('bottom-help').hidden = !dress
    $('option-shirt').querySelector('option[value="none"]').disabled = dress
  }
  const defs = catalog.recipes[kind].parameters
  const matches = (other, choices) => {
    const v = params[other] ?? defs[other].default
    return choices.includes(v) || (defs[other]?.type === 'colour' && typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) && !choices.includes('none'))
  }
  for (const [key, { when = {} }] of Object.entries(defs)) {
    const input = $('option-' + key)
    if ((kind === 'human' || kind === 'child') && key === 'seat' && params.skeleton === 'humanoid' && (params.stand ?? 'flat') === 'flat') {
      input.disabled = false
      continue
    }
    if ((kind === 'human' || kind === 'child') && key === 'metal') {
      input.disabled = (params.ring ?? 'none') === 'none' && (params.bracelet ?? 'none') === 'none' && (params.watch ?? 'none') === 'none'
      continue
    }
    if ((kind === 'human' || kind === 'child') && key === 'headphones' && input) {
      const over = input.querySelector('option[value="over-ear"]')
      if (over) over.disabled = (params.hat ?? 'none') !== 'none'
    }
    if (input) input.disabled = kind === 'bottle' && params.shape === 'can' && ['radius', 'optics'].includes(key) || Object.entries(when).some(([other, choices]) => !matches(other, choices))
    const picker = $('option-' + key + '-picker')
    if (picker && input) picker.disabled = input.disabled
  }
  showSettings()
}

function bottleWidth(input, factor = 1) {
  const { natural, min, max } = bottleRadius(params.shape, params.height, params.closure)
  input.min = Math.ceil(factor * min * 10000) / 10
  input.max = Math.floor(factor * max * 10000) / 10
  if (min === max) input.min = input.max = natural * 1000
  return natural
}

function fitGroups() {
  const input = $('option-groups')
  const single = espressoPoints({ width: params.width }).groups.length === 1
  input.querySelector('option[value="2"]').disabled = single
  if (single) {
    params.groups = 1
    input.value = '1'
  }
}

function fields() {
  $('plain-skin').hidden = !photoSkin
  params = settings(catalog, kind, params)
  let followWidth = kind === 'bottle' && params.shape === 'square' && params.depth === 2 * params.radius
  const bench = kind === 'banquette'
  const container = $('fields')
  container.replaceChildren()
  const defs = catalog.recipes[kind].parameters

  $('export-fields').replaceChildren()
  const rows = new Map()
  for (const [name, keys] of arrange(kind, defs)) {
    const section = name === 'Export' ? $('export-fields') : document.createElement('section')
    if (name !== 'Export') {
      const heading = document.createElement('h3')
      heading.textContent = t(name + '|group')
      section.className = 'param-group'
      section.dataset.group = name
      section.append(heading)
      container.append(section)
    }
    for (const key of keys) {
      const row = document.createElement('div')
      row.className = 'setting'
      row.dataset.key = key
      row.dataset.words = (nameOf(kind, key) + ' ' + key + ' ' + t(name + '|group') + ' ' + name).toLowerCase()
      section.append(row)
      rows.set(key, row)
    }
  }
  for (const [key, host] of rows) {
    const p = defs[key]
    const value = params[key], shelfSize = kind === 'glassShelf' && key === 'height'
    if (key === 'second') {
      const toggle = document.createElement('label')
      toggle.textContent = t('Second hand')
      const check = document.createElement('input')
      check.type = 'checkbox'
      check.id = 'second-hand'
      check.role = 'switch'
      check.checked = value !== null
      check.onchange = () => {
        params.second = check.checked ? p.default : null
        fields()
        generate(false)
        $('second-hand').focus()
      }
      toggle.append(check)
      host.append(toggle)
      if (!check.checked) continue
    }
    const choices = p.type === 'finish' ? catalog.finishes : kind === 'bottle' && key === 'closure' ? bottleClosures(params.shape) : kind === 'bird' && key === 'plumage' ? plumagesOf(params.species ?? defs.species.default) : p.enum
    const label = document.createElement('label')
    if (p.type === 'colour' && !choices) {
      const input = document.createElement('input')
      input.type = 'color'
      input.id = 'option-' + key
      input.value = value
      adjust(input, () => { params[key] = input.value })
      label.append(nameOf(kind, key), input)
      host.append(label)
      continue
    }
    label.textContent = nameOf(kind, key)
    const input = document.createElement(p.type === 'text' ? 'textarea' : choices ? 'select' : 'input')
    input.id = 'option-' + key
    if (p.type === 'text') {
      input.value = value
      input.maxLength = p.max
      label.htmlFor = input.id
      host.append(label, input)
      let wait
      const use = () => {
        clearTimeout(wait)
        if (page !== 'tools' || !input.isConnected || params[key] === input.value) return
        params[key] = input.value
        generate(kind === 'newYear')
      }
      input.oninput = () => { clearTimeout(wait); wait = setTimeout(use, 250) }
      input.onchange = use
    } else if (choices) {
      for (const choice of choices) input.add(new Option(choiceName(choice, key, kind), choice))
      if (kind === 'human' && key === 'shoeEU') {
        for (const option of input.options) option.text = option.value === '0' ? t('Relative') : `EU ${option.value}`
      }
      const hexOf = v => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : Object.hasOwn(clothColours, v) ? '#' + clothColours[v].toString(16).padStart(6, '0') : '#808080'
      const setCustom = hex => {
        let opt = input.querySelector('option[data-custom]')
        if (!opt) { opt = new Option('', ''); opt.dataset.custom = 'true'; input.add(opt) }
        opt.value = hex
        opt.text = t('Custom') + ' (' + hex + ')'
        input.value = hex
      }
      let picker = null
      if (p.type === 'colour') {
        if (!choices.includes(value)) setCustom(value)
        else input.value = value
        picker = document.createElement('input')
        picker.type = 'color'
        picker.id = 'option-' + key + '-picker'
        picker.value = hexOf(value)
        picker.setAttribute('aria-label', t('Custom colour for {0}', label.textContent.toLowerCase()))
        const row = document.createElement('div')
        row.className = 'colour-row'
        label.htmlFor = input.id
        const wrap = document.createElement('span')
        wrap.className = 'colour-field'
        wrap.append(input, picker)
        row.append(label, wrap)
        host.append(row)
        adjust(picker, () => {
          params[key] = picker.value
          setCustom(picker.value)
          enable()
        })
      } else {
        input.value = value
        label.append(input)
        host.append(label)
      }
      if (kind === 'human' && ['shirt', 'trousers', 'bottom'].includes(key)) {
        const help = document.createElement('div')
        help.id = key + '-help'
        help.className = 'param-help'
        help.textContent = key === 'bottom'
          ? t('Shirt, Top and Pattern choose the colour and cut of the whole dress.')
          : key === 'trousers'
          ? t('Fitted briefs stay on. Muscle shapes the exposed thighs and calves.')
          : t('With no shirt, Figure shows a sports bra below {0}% and a bare chest from {0}%.', bareChestFrom * 100)
        input.setAttribute('aria-describedby', help.id)
        host.append(help)
      }
      input.onchange = () => {
        params[key] = choices.find(choice => String(choice) === input.value) ?? input.value
        if (picker) {
          if (choices.includes(params[key])) input.querySelector('option[data-custom]')?.remove()
          picker.value = hexOf(params[key])
        }
        if (kind === 'human' && (key === 'shoes' || key === 'shoeStyle') && (params.shoes === 'none' || params.shoeStyle === 'classic')) {
          params.shoeEU = 0
          $('option-shoeEU').value = '0'
        }
        if (kind === 'human' && key === 'bottom' && params.bottom === 'dress' && params.shirt === 'none') {
          params.shirt = defs.shirt.default
          $('option-shirt').value = params.shirt
          const shirtPicker = $('option-shirt-picker')
          if (shirtPicker) shirtPicker.value = hexOf(params.shirt)
        }
        if (bench && key === 'bays') {
          delete params.length
          fields()
          focusOn('bays')
          generate()
          return
        }
        const newStyle = kind === 'spoon' && key === 'style'
        if (newStyle) {
          delete params.length
          fields()
          focusOn('style')
        }
        const natural = (kind === 'bottle' && ['shape', 'closure'].includes(key)) || (kind === 'glassShelf' && key === 'shelves')
        if (natural || (kind === 'glass' && key === 'shape')) {
          delete params.height
          if (kind === 'bottle') {
            delete params.radius
            delete params.depth
          }
          if (kind === 'bottle' && !bottleClosures(params.shape).includes(params.closure)) delete params.closure
          fields()
          focusOn(key)
        }
        if (kind === 'coaster' && key === 'detail') {
          delete params.segments
          fields()
          focusOn('detail')
        }
        if (kind === 'drink' && key === 'glass') {
          delete params.height
          fields()
          focusOn('glass')
        }
        if (kind === 'drink' && key === 'top') {
          delete params.foam
          delete params.foamColour
          fields()
          focusOn('top')
        }
        if (kind === 'bird' && key === 'species') {
          if (!plumagesOf(params.species).includes(params.plumage)) delete params.plumage
          fields()
          focusOn(key)
        }
        if (kind === 'grass' && ['type', 'season'].includes(key)) {
          for (const own of key === 'type' ? ['flowers', 'height', 'tufts', 'dry'] : ['month']) delete params[own]
          fields()
          focusOn(key)
        }
        if (kind === 'waterPlants' && key === 'season') { delete params.month; fields(); focusOn(key) }
        enable()
        generate((kind === 'waterPlants' && key === 'species') || (kind === 'pony' && ['build', 'size', 'pose'].includes(key)) || (kind === 'mussel' && key === 'pose') || (kind === 'shark' && key === 'form') || (['fish', 'bird', 'butterfly'].includes(kind) && ['species', 'pose'].includes(key)) || (kind === 'duck' && ['bird', 'pose'].includes(key)) || natural || newStyle || (['waterfront', 'blasterGear', 'sandToys', 'belongings'].includes(kind) && key === 'item') || (kind === 'blaster' && key === 'style') || (['winter', 'summer', 'oktoberfest', 'newYear'].includes(kind) && ['piece', 'bays'].includes(key)) || (kind === 'lamp' && key === 'style') || (kind === 'snacks' && ['food', 'serving'].includes(key)) || key === 'layout' || key === 'stand' && kind === 'chalkboard' || kind === 'glass' || kind === 'grass' && key === 'type')
      }
    } else {
      const k = p.integer ? 1 : 1000
      input.type = 'range'
      input.step = kind === 'bottle' && key === 'height' ? .1 : key === 'height' && kind === 'shaker' ? .5 : ['ratio', 'm/s'].includes(p.unit) ? 10 : kind === 'mug' && (p.max < .03 || key === 'attachment') ? .1 : ['mug', 'saucer', 'jug', 'bean', 'spoon', 'bell', 'drink'].includes(kind) && !p.integer ? .5 : kind === 'board' && p.max <= .03 ? .5 : 1
      input.min = shelfSize ? Math.round(shelfHeight(params.shelves, true) * k) : p.min * k
      input.max = p.maxRatioOfDiameter ? (params.diameter ?? defs.diameter.default) * 500 : p.max * k
      if (kind === 'bottle' && (key === 'radius' || key === 'depth')) {
        if (key === 'radius' || params.shape === 'square') bottleWidth(input, key === 'depth' ? 2 : 1)
        input.step = .1
      }
      if (bench && key === 'length') {
        input.min = 450 * params.bays
        input.max = 900 * params.bays
        input.step = .25
      }
      const inactiveDepth = kind === 'bottle' && key === 'depth' && params.shape !== 'square'
      input.value = inactiveDepth ? 2 * bottleRadius('square').natural * k : value === null ? -1 : value * k
      if (value !== null && Math.abs(Number(input.value) - value * k) > 1e-6) {
        input.step = 'any'
        input.value = value * k
      }
      const output = document.createElement('output')
      label.htmlFor = input.id
      label.append(output)
      host.append(label, input)
      const show = () => { output.textContent = inactiveDepth ? '—' : input.value === '-1' ? t('Off') : p.unit === 'ratio' ? input.value / 10 + ' %' : p.unit === 'm/s' ? (input.value / k).toFixed(2).replace('.', language === 'sv' ? ',' : '.') + ' m/s' : p.max >= 10 && !p.integer ? metres(input.value / k) : input.value + (p.integer ? '' : ' mm') }
      show()
      adjust(input, () => {
        if (kind === 'bottle' && key === 'depth') followWidth = false
        params[key] = p.nullable && input.value === '-1' ? null : Number(input.value) / k
        if (key === 'diameter' && defs.depth?.maxRatioOfDiameter) {
          const depth = $('option-depth')
          depth.max = Math.floor(params.diameter * 500)
          if (params.depth > params.diameter / 2) { params.depth = Number(depth.value) / 1000; depth.previousElementSibling.querySelector('output').textContent = depth.value + ' mm' }
        }
        if (kind === 'bottle' && key === 'height') {
          const width = $('option-radius')
          params.radius = bottleWidth(width)
          width.step = 'any'
          width.value = params.radius * 1000
          width.previousElementSibling.querySelector('output').textContent = (+width.value).toFixed(2) + ' mm'
        }
        if (kind === 'bottle' && params.shape === 'square' && (key === 'height' || key === 'radius' && followWidth)) {
          followWidth = true
          const depth = $('option-depth')
          bottleWidth(depth, 2)
          params.depth = 2 * params.radius
          depth.step = 'any'
          depth.value = params.depth * 1000
          depth.previousElementSibling.querySelector('output').textContent = (+depth.value).toFixed(2) + ' mm'
        }
        if (kind === 'espresso' && key === 'width') fitGroups()
        if (kind === 'mug' && key === 'height') follow(p, params.height)
        if (kind === 'child' && key === 'age') {
          params.height = childHeight(params.age)
          const h = $('option-height')
          if (h) { h.value = Math.round(params.height * 1000); h.previousElementSibling.querySelector('output').textContent = h.value + ' mm' }
        }
        show()
      }, !p.integer || key === 'count' || key === 'scatter')
    }
  }
  for (const [key, row] of rows) dress(key, defs[key], row)
  if (passerby.visible) measure(passerby.userData.beside)
  if (kind === 'espresso') fitGroups()
  const names = [...container.children].map(section => section.dataset.group), person = kind === 'human' || kind === 'child'
  if (!names.includes(tab)) tab = names[0]
  $('setting-find').hidden = !person
  $('setting-search').value = ''
  $('setting-tabs').replaceChildren(...(person ? names : []).map(name => {
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'chip'
    button.textContent = t(name + '|group')
    button.dataset.group = name
    button.onclick = () => { tab = name; $('setting-search').value = ''; showGroups() }
    return button
  }))
  $('segments').hidden = !defs.segments
  enable()
}

// A person has over a hundred settings, so one group is shown at a time.
let tab = ''
function showGroups() {
  const wanted = $('setting-search').value.trim().toLowerCase(), tabs = !$('setting-find').hidden
  for (const section of $('fields').children) {
    const rows = [...section.querySelectorAll('.setting')]
    for (const row of rows) row.classList.toggle('unfound', !row.dataset.words.includes(wanted))
    const before = section.hidden
    section.hidden = !rows.some(row => !row.hidden && !row.classList.contains('unfound')) || tabs && !wanted && section.dataset.group !== tab
    // A long row of colours starts at the chosen one.
    if (before && !section.hidden) for (const box of section.querySelectorAll('.many')) { const on = box.querySelector('label:has(:checked)'); if (on) box.scrollLeft = on.offsetLeft - box.clientWidth/2 }
  }
  for (const button of $('setting-tabs').children) button.setAttribute('aria-pressed', String(!wanted && button.dataset.group === tab))
  $('skin-tools').hidden = kind !== 'human' || !!wanted || tab !== 'Body'
}
$('setting-search').oninput = showGroups

const rowOf = key => $('fields').querySelector(`[data-key="${key}"]`) ?? $('export-fields').querySelector(`[data-key="${key}"]`)
function focusOn(key) { (rowOf(key)?.querySelector('.choice input:checked') ?? $('option-' + key))?.focus() }

/** Gives a list of choices the control that suits it: a switch, colours or a few buttons. The list stays and holds the value. */
function dress(key, p, row) {
  const undo = document.createElement('button')
  undo.type = 'button'
  undo.className = 'undo'
  undo.textContent = '↺'
  undo.title = undo.ariaLabel = t('Undo {0}', nameOf(kind, key).toLowerCase())
  undo.onclick = () => {
    if (Object.hasOwn(origin?.options ?? {}, key)) params[key] = origin.options[key]
    else delete params[key]
    fields()
    generate(false)
    focusOn(key)
  }
  row.append(undo)
  const list = row.querySelector('select')
  if (!list) return
  const choices = [...list.options].filter(option => !option.dataset.custom).map(option => p.integer || typeof (p.enum ?? [])[0] === 'number' ? Number(option.value) : option.value)
  const pair = switchOf(key, choices), colours = pair ? null : swatchesOf(key, choices), label = row.querySelector('label')
  if (!pair && !colours && (choices.length > 4 || choices.map(choice => choiceName(choice, key, kind)).join('').length > 30)) return
  const box = document.createElement('div'), value = document.createElement('output')
  box.className = 'choice ' + (pair ? 'switch' : colours ? 'swatches' + (choices.length > 14 ? ' many' : '') : 'buttons')
  label.removeAttribute('for')
  // The list tells of the change. Before that the panel would put the old choice back.
  box.oninput = event => event.stopPropagation()
  const choose = choice => {
    list.value = choice
    list.dispatchEvent(new Event('input', { bubbles: true }))
    list.dispatchEvent(new Event('change', { bubbles: true }))
  }
  if (pair) {
    const input = document.createElement('input')
    input.type = 'checkbox'
    input.role = 'switch'
    input.ariaLabel = nameOf(kind, key)
    input.onchange = event => { event.stopPropagation(); choose(pair[+input.checked]) }
    box.append(input)
  } else {
    box.role = 'radiogroup'
    box.ariaLabel = nameOf(kind, key)
    for (const [i, choice] of choices.entries()) {
      const item = document.createElement('label'), input = document.createElement('input')
      input.type = 'radio'
      input.name = 'choice-' + key
      input.value = choice
      input.onchange = event => { event.stopPropagation(); choose(choice) }
      item.append(input)
      if (colours && colours[i] !== null) {
        item.style.setProperty('--colour', '#' + colours[i].toString(16).padStart(6, '0'))
        item.title = input.ariaLabel = choiceName(choice, key, kind)
      } else item.append(choiceName(choice, key, kind))
      box.append(item)
    }
    const picker = $('option-' + key + '-picker')
    if (picker) box.append(picker)
  }
  if (colours) label.append(value)
  list.hidden = true
  label.after(list)
  undo.before(box)
}

/** Shows the settings that do something, what they are set to and which of them are changed. */
function showSettings() {
  const plain = before()
  for (const row of document.querySelectorAll('#fields .setting, #export-fields .setting')) {
    const { key } = row.dataset, control = $('option-' + key), box = row.querySelector('.choice')
    row.hidden = !!control?.disabled
    if (box) {
      for (const input of box.querySelectorAll('input[type=radio]')) {
        input.checked = input.value === control.value
        input.disabled = [...control.options].find(option => option.value === input.value).disabled
      }
      const toggle = box.querySelector('[role=switch]')
      if (toggle) toggle.checked = control.value === String(switchOf(key, [...control.options].map(option => /^\d+$/.test(option.value) ? Number(option.value) : option.value))[1])
      const value = row.querySelector('label output')
      if (value) value.textContent = control.selectedOptions[0]?.dataset.custom ? control.value : choiceName(control.value, key, kind)
      box.classList.toggle('custom', !!control.selectedOptions[0]?.dataset.custom)
    }
    let other = JSON.stringify(params[key]) !== JSON.stringify(plain[key])
    if (other) {
      const { [key]: _, ...rest } = params
      if (Object.hasOwn(origin?.options ?? {}, key)) rest[key] = origin.options[key]
      try { other = JSON.stringify(settings(catalog, kind, rest)[key]) !== JSON.stringify(params[key]) } catch {}
    }
    row.querySelector('.undo').hidden = !other
  }
  showGroups()
}
for (const id of ['fields', 'export-fields']) for (const type of ['input', 'change']) $(id).addEventListener(type, showSettings)

$('random-skin').onclick = () => {
  photoSkin = null
  params = { ...params, complexion: 'random', seed: Math.floor(Math.random() * 65536), freckles: Math.round(100 * Math.max(0, Math.random() * 1.6 - .8)) / 100, moles: Math.floor(Math.random() * 6), blotches: Math.round(20 + 60 * Math.random()) / 100 }
  close = true
  fields()
  generate()
}
$('photo-skin').onclick = () => photoDialog(map => { photoSkin = map; close = true; fields(); generate(); setStatus(t('Skin made from photos. It is in the GLB you download, not in the recipe.'), true) })
$('plain-skin').onclick = () => { photoSkin = null; fields(); generate(false) }

$('reset-params').onclick = () => {
  photoSkin = null
  params = { ...origin?.options }
  close = false
  fields()
  generate()
  $('title').focus({ preventScroll: true })
}

$('download').onclick = async () => {
  buildNow()
  player.stop()
  // The file is the model as it was made, whatever stands open.
  const open = parts.reset()
  exportsPending++
  $('play').disabled = $('animation').disabled = true
  try {
    const link = document.createElement('a')
    link.download = active?.path.split('/').pop() ?? kind + '.glb'
    let blob
    if (active) {
      const response = await fetch(asset(active.path))
      if (!response.ok) throw Error('Missing GLB')
      blob = await response.blob()
    } else {
      const temporary = mounted.fileOptions ? factories[kind](mounted.fileOptions).root : null
      const file = temporary ?? (kind === 'drink' ? drink(params).root : savedLeaves(root))
      try {
        const bytes = await new GLTFExporter().parseAsync(file, { binary: true, animations: file.animations })
        blob = new Blob([bytes], { type: 'model/gltf-binary' })
      } finally {
        if (temporary) disposeObject(temporary)
      }
    }
    link.href = URL.createObjectURL(blob)
    setTimeout(() => URL.revokeObjectURL(link.href), 30000)
    link.click()
  } catch { setStatus(t('Export failed. Try another recipe.'), true) }
  finally { $('play').disabled = $('animation').disabled = --exportsPending > 0; open() }
}

$('copy').onclick = async () => {
  buildNow()
  try { await navigator.clipboard.writeText($('recipe').textContent); $('copy').textContent = t('Copied') }
  catch { $('copy').textContent = t('Select the JSON above to copy') }
}

const readHistory = priority => fetch(asset('./changelog.json'), { priority }).then(reply => reply.ok ? reply.json() : []).catch(() => [])

async function start() {
  // The library shows what is new first. A model does not wait for the history.
  const early = ['', '#library'].includes(location.hash) ? readHistory('auto') : null
  const response = await fetch(asset('./catalog.json'))
  if (!response.ok) throw Error('Missing catalog')
  catalog = await response.json()
  renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true })
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
  renderer.toneMapping = T.ACESFilmicToneMapping
  lightPreview = studioLight(renderer, scene)
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault()
    contextLost = true
    player.stop()
    const alert = $('unavailable')
    alert.hidden = false
    alert.querySelector('button').onclick = () => location.reload()
  })
  canvas.addEventListener('webglcontextrestored', () => {
    contextLost = false
    $('unavailable').hidden = true
    lightPreview = studioLight(renderer, scene)
    resize()
    if (root) {
      const bounds = new T.Box3().setFromObject(root, true)
      lightPreview.mount(root, bounds, kind, params)
      draw()
    }
  })
  resize()

  const loader = new GLTFLoader()
  let selected = null, visit = 0, selectionToken = 0, activeFetch = null
  function cancelActiveLoad() {
    selectionToken++
    if (activeFetch) {
      activeFetch.abort()
      activeFetch = null
    }
  }
  async function loadSavedGlb(entry, signal) {
    const res = await fetch(asset(entry.path), { signal })
    if (!res.ok) throw Error('HTTP ' + res.status)
    const buffer = await res.arrayBuffer()
    if (signal.aborted) throw new DOMException('Aborted', 'AbortError')
    const glb = await loader.parseAsync(buffer, '')
    if (signal.aborted) {
      disposeObject(glb.scene)
      throw new DOMException('Aborted', 'AbortError')
    }
    return glb
  }
  function show(entry, glb) {
    active = origin = entry
    kind = entry.kind
    params = settings(catalog, kind, entry.options)
    if (kind === 'glass') shadeGlass(glb.scene)
    mount({ root: glb.scene, clips: glb.animations })
  }

  lib = createLibraryIndex(catalog)
  let category = '', section = ''
  const search = $('search'), sort = $('sort')
  const categoryChips = $('category-chips'), animFilter = $('filter-animated')
  const browse = browser(catalog)
  let filtered = lib.items, missing = [], wide = 0, currentPage = 1, animatedOnly = false, tags = []
  const recent = $('recent'), recently = new Map()

  const dialog = $('tag-filter')
  $('filters-open').onclick = () => {
    $('sheet-count').append($('matches'))
    dialog.showModal()
  }
  $('filters-close').onclick = $('filters-done').onclick = () => dialog.close()
  dialog.onclose = () => {
    $('result-count').prepend($('matches'))
    $('filters-open').focus()
  }

  function renderChips() {
    categoryChips.replaceChildren()
    categoryChips.ariaLabel = category ? t(category) : t('Categories')
    const labels = category ? ['← ' + category, ...lib.sectionsFor(category)] : ['All', ...lib.categories]
    for (const [index, label] of labels.entries()) {
      const chip = document.createElement('button')
      chip.type = 'button'
      chip.className = 'chip'
      chip.textContent = category && !index ? '← ' + t(category) : t(label)
      if (category && !index) chip.ariaLabel = t('All categories, leave {0}', t(category))
      else chip.setAttribute('aria-pressed', String(category ? section === label : !index))
      chip.onclick = () => {
        const choosingSection = category && index
        if (choosingSection) section = section === label ? '' : label
        else {
          category = index ? label : ''
          section = ''
        }
        filter(true)
        renderChips()
        categoryChips.children[choosingSection ? index : 0].focus()
      }
      categoryChips.append(chip)
    }
    categoryChips.scrollLeft = 0
    categoryChips.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  }

  const tagChips = new Map(Object.entries(catalog.tags).map(([tag, { label }]) => {
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.className = 'chip'
    chip.onclick = () => {
      tags = tags.includes(tag) ? tags.filter(t => t !== tag) : [...tags, tag]
      filter(true)
    }
    return [tag, { chip, label: t(label) }]
  }))
  for (const [name, group] of Map.groupBy(tagChips, ([tag]) => catalog.tags[tag].group)) {
    const box = document.createElement('div'), title = document.createElement('small')
    box.ariaLabel = title.textContent = t(name + '|tags')
    box.className = 'chip-row'
    box.role = 'group'
    box.append(title, ...group.map(([, { chip }]) => chip))
    $('tags').append(box)
  }
  sort.append(...Object.entries(sorts).map(([value, label]) => new Option(t(label), value)))

  function makeFallbackSvg() {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('viewBox', '0 0 24 24')
    svg.setAttribute('fill', 'none')
    svg.setAttribute('stroke', 'currentColor')
    svg.setAttribute('stroke-width', '1.5')
    svg.setAttribute('aria-hidden', 'true')
    svg.classList.add('thumb-fallback')
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    path.setAttribute('d', 'M12 3 4 7.5v9L12 21l8-4.5v-9L12 3Zm0 9 8-4.5M12 12v9M12 12 4 7.5')
    svg.append(path)
    return svg
  }

  const thumbObserver = typeof IntersectionObserver === 'function'
    ? new IntersectionObserver(entries => {
      for (const io of entries) {
        if (!io.isIntersecting) continue
        const img = io.target
        thumbObserver.unobserve(img)
        if (img.dataset.src && !img.getAttribute('src')) img.src = img.dataset.src
      }
    }, { root: $('scroll-panel'), rootMargin: '200px 0px' })
    : null

  function updatePressed() {
    for (const b of $('saved').querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b._entry === selected))
    }
  }

  function updateMatchStatus() {
    const count = tags.length + Number(animatedOnly) + Number(!!recent.value)
    const narrowed = search.value.trim() || category || count
    $('filters-open').ariaLabel = count ? t('Filter, {0} active', count) : t('Filter')
    $('filter-count').hidden = !count
    $('filter-count').textContent = String(count)
    $('search-clear').hidden = !search.value
    const quoted = missing.length ? missing.map(word => `“${word}”`).reduce((some, word) => t('{0} or {1}', some, word)) : ''
    $('matches').textContent = !narrowed
      ? t('{0} models', catalog.saved.length)
      : filtered.length
        ? missing.length ? t('Nothing has {0}. Showing {1} without.', quoted, filtered.length) : t('{0} of {1} models', filtered.length, catalog.saved.length)
        : wide ? t('No models match here.') : missing.length ? t('No models match {0}. Try another word.', quoted) : t('No models match. Try another word.')
    $('widen').hidden = !!filtered.length || !wide
    $('widen').textContent = t(category && !animatedOnly && !recent.value && !tags.length ? 'Show {0} in all categories' : 'Show {0} without filters', wide)
    animFilter.setAttribute('aria-pressed', String(animatedOnly))
  }

  // The badge is text in the style sheet, so the card keeps its name and gets a description.
  function badge(button) {
    const state = recently.get(button._entry)
    if (!state) return
    button.querySelector('.card-thumb').dataset.change = t(states[state])
    button.setAttribute('aria-description', t(states[state]))
  }

  function renderPage() {
    thumbObserver?.disconnect()
    const slice = lib.paginate(filtered, currentPage)
    currentPage = slice.page
    const frag = document.createDocumentFragment()
    for (const item of slice.items) {
      const button = document.createElement('button')
      button.type = 'button'
      button._entry = item.entry
      button.setAttribute('aria-label', modelName(item.entry))
      button.setAttribute('aria-pressed', String(item.entry === selected))

      const wrap = document.createElement('span')
      wrap.className = 'card-thumb'
      if (hasAnimation(item.entry)) wrap.dataset.animated = 'true'
      if (item.thumbnail) {
        const img = new Image()
        img.alt = ''
        img.loading = 'lazy'
        img.decoding = 'async'
        const src = asset('./' + item.thumbnail)
        img.onerror = () => { wrap.replaceChildren(makeFallbackSvg()) }
        if (thumbObserver) {
          img.dataset.src = src
          thumbObserver.observe(img)
        } else {
          img.src = src
        }
        wrap.append(img)
      } else {
        wrap.append(makeFallbackSvg())
      }

      const body = document.createElement('span')
      body.className = 'card-body'
      const titleEl = document.createElement('span')
      titleEl.className = 'card-title'
      titleEl.textContent = modelName(item.entry)
      body.append(titleEl)

      button.append(wrap, body)
      badge(button)
      button.onclick = () => {
        open(item.entry)
      }
      frag.append(button)
    }
    $('saved').replaceChildren(frag)
    const nav = $('pagination')
    nav.hidden = slice.pages <= 1
    if (!nav.hidden) {
      $('page-prev').disabled = slice.page <= 1
      $('page-next').disabled = slice.page >= slice.pages
      $('page-info').textContent = t('{0} of {1}', `${slice.start + 1}–${slice.end}`, slice.total)
    }
    updateMatchStatus()
  }

  // The address keeps the view for a shared link and for back and forward.
  // A choice is a step back, while typing stays in the same one.
  function filter(step = false) {
    const view = { query: search.value, category, section, tags, sort: sort.value, animated: animatedOnly, recent: recent.value }
    const { found, counts, left, wide: all } = browse(view, entry => (!animatedOnly || hasAnimation(entry)) &&
      (!recent.value || !releases.length || (recent.value === 'any' ? recently.has(entry) : recently.get(entry) === recent.value)), places)
    sort.options[0].text = t(search.value.trim() ? sorts.best : newest)
    filtered = found.map(lib.get)
    missing = left
    wide = all
    currentPage = 1
    renderPage()
    for (const [tag, { chip, label }] of tagChips) {
      const on = tags.includes(tag)
      chip.textContent = label + ' ' + counts[tag]
      chip.setAttribute('aria-pressed', String(on))
      chip.disabled = !on && !counts[tag]
    }
    const activeFilters = $('active')
    activeFilters.replaceChildren()
    function removable(label, undo) {
      const remove = document.createElement('button')
      remove.type = 'button'
      remove.className = 'chip'
      remove.textContent = label + ' ×'
      remove.ariaLabel = t('Remove {0}', label)
      remove.onclick = () => { undo(); filter(true); search.focus() }
      activeFilters.append(remove)
    }
    for (const tag of tags) removable(tagChips.get(tag).label, () => { tags = tags.filter(t => t !== tag) })
    if (animatedOnly) removable(t('Animated'), () => { animatedOnly = false })
    if (recent.value) removable(recent.selectedOptions[0].textContent, () => { recent.value = '' })
    if (sort.value !== 'best') removable(t('Sort by') + ' ' + t(sorts[sort.value]).toLowerCase(), () => { sort.value = 'best' })
    clear.remove()
    if (activeFilters.childElementCount) activeFilters.append(clear)
    else if (search.value.trim() || category) $('result-count').append(clear)
    $('scroll-panel').scrollTop = 0
    const url = writeView(location.href, view)
    if (url.href !== location.href) history[step ? 'pushState' : 'replaceState']({ page }, '', url)
  }
  // Also after back and forward, when the address has changed.
  function restore() {
    const view = readView(new URLSearchParams(location.search), catalog)
    search.value = view.query
    category = view.category
    section = view.section
    renderChips()
    tags = view.tags
    sort.value = view.sort
    animatedOnly = view.animated
    recent.value = view.recent
    filter()
  }
  sort.onchange = recent.onchange = () => filter(true)
  search.oninput = () => filter()
  $('search-clear').onclick = () => { search.value = ''; filter(); search.focus() }
  animFilter.onclick = () => { animatedOnly = !animatedOnly; filter(true) }
  const clear = document.createElement('button')
  clear.type = 'button'
  clear.id = 'clear'
  clear.className = 'link-btn'
  clear.textContent = t('Clear')
  clear.onclick = () => {
    search.value = category = section = recent.value = ''
    sort.value = 'best'
    animatedOnly = false
    tags = []
    renderChips()
    filter(true)
    search.focus()
  }
  // The same words everywhere.
  $('widen').onclick = () => {
    category = section = recent.value = ''
    animatedOnly = false
    tags = []
    renderChips()
    filter(true)
    search.focus()
  }
  $('page-prev').onclick = () => {
    if (currentPage > 1) {
      currentPage--
      renderPage()
      $('scroll-panel').scrollTop = 0
      $('page-prev').focus({ preventScroll: true })
    }
  }
  $('page-next').onclick = () => {
    currentPage++
    renderPage()
    $('scroll-panel').scrollTop = 0
    $('page-next').focus({ preventScroll: true })
  }
  function locate(entry) {
    const meta = lib.get(entry)
    if (!meta) return
    // The chosen filters stay, also when they leave out the model on screen.
    const p = lib.pageOf(filtered, entry)
    if (p < 0) return
    if (p !== currentPage) {
      currentPage = p
      renderPage()
    }
    return [...$('saved').querySelectorAll('button')].find(b => b._entry === entry)
  }

  // A step that the way back in the browser undoes.
  let savedScrollTop = 0
  function open(entry) {
    savedScrollTop = $('scroll-panel').scrollTop
    history.pushState({ page: 'tools', listed: true }, '', modelHash(catalog, entry.kind, settings(catalog, entry.kind, entry.options), entry))
    layout('tools')
    $('generator').hidden = true
    $('title').focus({ preventScroll: true })
    selectEntry(entry)
  }
  $('back-to-library').onclick = () => {
    if (history.state?.listed) return history.back()
    history.pushState({ page: 'library' }, '', '#library')
    navigate()
  }

  // The saved models of the same kind, to go between without the library.
  function showVariants() {
    const same = catalog.saved.filter(entry => entry.kind === kind), row = $('variants')
    row.hidden = same.length < (origin ? 2 : 1)
    if (row.dataset.kind === kind) return
    row.dataset.kind = kind
    row.replaceChildren(...same.map(entry => {
      const button = document.createElement('button'), picture = lib.get(entry)?.thumbnail
      button.type = 'button'
      button._entry = entry
      button.title = button.ariaLabel = modelName(entry)
      const img = new Image()
      img.alt = ''
      img.loading = 'lazy'
      if (picture) img.src = asset('./' + picture)
      button.append(img)
      button.onclick = () => { if (active !== entry) selectEntry(entry) }
      return button
    }))
  }

  async function selectEntry(entry, updateHash = true) {
    cancelActiveLoad()
    const token = selectionToken
    const controller = new AbortController()
    activeFetch = controller
    selected = entry
    updatePressed()
    document.body.classList.remove('header-away')
    $('load-error').hidden = true
    $('link-error').hidden = true
    $('share').disabled = $('download').disabled = $('edit').disabled = true
    $('stage').ariaBusy = 'true'
    link = null
    close = false
    photoSkin = null
    try {
      const glb = await loadSavedGlb(entry, controller.signal)
      if (token !== selectionToken) {
        disposeObject(glb.scene)
        return
      }
      activeFetch = null
      show(entry, glb)
      setStatus(controlsHint(), false)
      fields()
      showVariants()
      $('generator').hidden = false
      describe(updateHash)
      $('download').disabled = $('edit').disabled = false
      $('stage').ariaBusy = 'false'
    } catch (error) {
      if (error?.name === 'AbortError' || token !== selectionToken) return
      activeFetch = null
      unmount()
      $('stage').ariaBusy = 'false'
      const alert = $('load-error')
      alert.querySelector('p').textContent = t('Could not load {0}. Check your connection and try again.', modelName(entry))
      alert.hidden = false
      $('retry-load').onclick = () => selectEntry(entry, updateHash)
      $('retry-load').focus()
    }
  }

  let stopSounds
  function layout(next) {
    page = next
    document.body.classList.toggle('viewer', page === 'viewer')
    document.body.classList.toggle('page-tools', page === 'tools' || page === 'sounds')
    document.body.classList.toggle('page-sounds', page === 'sounds')
    // The sounds show their controls when these work.
    $('sounds').hidden = $('voice-play').hidden = true
    document.body.classList.toggle('library-home', page === 'library')
    document.body.classList.remove('panel-collapsed')
    $('toggle-panel').ariaExpanded = 'true'
    setSheet(true)
    $('scroll-panel').scrollTop = 0
    $('collection').hidden = page !== 'library'
    $('generator').hidden = page !== 'tools'
    if (dialog.open) dialog.close()
    $('edit').hidden = page !== 'viewer'
    document.body.classList.remove('header-away')
    $('load-error').hidden = true
    $('link-error').hidden = true
    closeHelp()
    window.scrollTo(0, 0)
    resize()
  }

  async function navigate(mode) {
    stopSounds?.()
    stopSounds = null
    cancelActiveLoad()
    stopWaiting()
    parts.clear()
    player.clear()
    const current = ++visit, hash = location.hash
    // #tools=clock opens a kind as it is without any choices.
    const wanted = /^#tools=(\w+)$/.exec(hash)?.[1]
    const direct = hash && !wanted && !['#tools', '#library', '#sounds'].includes(hash)
    $('share').disabled = $('download').disabled = $('edit').disabled = true
    $('stage').ariaBusy = 'true'
    link = null
    close = false
    photoSkin = null
    let model
    try {
      if (hash === '#sounds') {
        layout('sounds')
        unmount()
        origin = active = null
        $('source').hidden = $('model-version').hidden = true
        $('title').textContent = t('Sounds and voices')
        setStatus('')
        const { sounds } = await import('./site/sounds.js')
        if (current !== visit) return
        let portrait, face
        stopSounds = sounds($, speaker => {
          const preview = speaker.ageGroup === 'child' ? 'child' : speaker.id.startsWith('sv-f') ? 'woman' : 'man'
          if (preview !== portrait) {
            kind = preview === 'child' ? 'child' : 'human'
            params = settings(catalog, kind, kind === 'child' ? {} : { figure: preview === 'woman' ? 0 : 1 })
            close = true
            mount(make(options => ({ ...options, skeleton: 'humanoid', expressions: 'live' })))
            face = humanFace(root)
            portrait = preview
          }
          return speech => { face.set({ speech }); draw() }
        })
        $('sounds').hidden = $('voice-play').hidden = false
        $('stage').ariaBusy = 'false'
        $('title').focus({ preventScroll: true })
        return
      }
      model = direct ? readModel(catalog, hash) : null
      const tools = hash === '#tools' || !!wanted || direct && ['tools', 'library'].includes(mode)
      layout(tools ? 'tools' : direct ? 'viewer' : 'library')
      if (page === 'library') {
        unmount()
        active = origin = null
        restore()
        if (selected) {
          const card = locate(selected)
          $('scroll-panel').scrollTop = savedScrollTop
          card?.focus({ preventScroll: true })
        }
        $('stage').ariaBusy = 'false'
        return
      }
      if (model?.entry) {
        const controller = new AbortController()
        activeFetch = controller
        const glb = await loadSavedGlb(model.entry, controller.signal)
        if (current !== visit) {
          disposeObject(glb.scene)
          return
        }
        activeFetch = null
        selected = model.entry
        show(model.entry, glb)
        setStatus(controlsHint(), false)
        if (tools) fields()
        describe(false)
      } else {
        const recipe = model ?? (wanted ? { kind: wanted, options: {} } : draft)
        kind = recipe.kind
        if (!catalog.recipes[kind]) throw RangeError('Unknown kind')
        origin = recipe.origin ?? null
        params = settings(catalog, kind, recipe.options)
        if (!model && !wanted) photoSkin = draft.photo
        if (tools) fields()
        if (!generate(true, !!wanted)) throw Error('Incompatible recipe')
      }
      if (tools) showVariants()
      $('download').disabled = $('edit').disabled = false
      $('stage').ariaBusy = 'false'
    } catch (error) {
      if (error?.name === 'AbortError' || current !== visit) return
      activeFetch = null
      layout('viewer')
      const alert = $('link-error')
      alert.querySelector('p').textContent = direct && !model?.entry
        ? t('The link is incomplete, invalid or from an unsupported version.')
        : t('The model could not be loaded. Check your connection and try again.')
      $('stage').ariaBusy = 'false'
      alert.hidden = false
      alert.querySelector('a').focus()
    }
  }

  $('link-error').querySelector('a').onclick = () => {
    if (location.hash === '#library') navigate()
  }
  $('edit').onclick = () => {
    history.pushState({ page: 'tools' }, '', location.hash)
    player.stop()
    layout('tools')
    fields()
    showVariants()
    describe()
    $('title').focus({ preventScroll: true })
  }

  window.addEventListener('popstate', event => navigate(event.state?.page))
  function showHistory(list) {
    releases = list
    changes = changelogDialog($('changelog'), releases, kindName)
    if (!releases.length) return
    places = new Map(newestFirst(releases, catalog.saved).map((entry, i) => [entry, i]))
    for (const entry of catalog.saved) {
      const state = recentState(releases, entry)
      if (state) recently.set(entry, state)
    }
    $('version').textContent = 'v' + releases[0].version
    recent.title = t('What happened in the last {0} releases', recentReleases)
    recent.hidden = false
    if (recent.value) filter()
    else for (const button of $('saved').children) badge(button)
    if (kind && !$('download').disabled) showVersion()
  }
  const previous = resume()
  let loaded = early?.then(showHistory)
  // After a second the cards come in catalog order, and they stay in place when the history arrives.
  if (loaded) await Promise.race([loaded, new Promise(done => setTimeout(done, 1000))])
  await navigate(previous?.page)
  if (previous && visit === 1 && !$('download').disabled) {
    close = previous.close
    frame()
    camera.position.fromArray(previous.offset).multiplyScalar(controls.maxDistance).add(controls.target)
    controls.update()
  }
  if (previous && visit === 1) $('scroll-panel').scrollTop = previous.scroll
  // Otherwise the history waits until the first model is up. The studio works without it.
  loaded ??= readHistory('low').then(showHistory)
  $('version').onclick = async () => {
    await loaded
    if (releases.length) {
      if (navigation.matches(':popover-open')) {
        navigation.hidePopover()
        $('menu-button').focus()
      }
      changes.foundry()
    } else {
      const note = t('This is a local build without release history.')
      $('build-note').textContent = note
      $('build-note').hidden = false
      setStatus(note, true)
    }
  }
  watchUpdates(previous, () => {
    if (photoSkin || draft.photo || $('photos').open) return t('The skin from your photos does not come along.')
    if (exportsPending) return t('The download stops if you update now.')
    return invalid || $('stage').ariaBusy === 'true'
  }, () => {
    buildNow()
    const hash = link ? new URL(link).hash : kind === 'human' && photoSkin ? modelHash(catalog, kind, params) : location.hash || '#library'
    return {
      page, hash, close, scroll: $('scroll-panel').scrollTop,
      offset: camera.position.clone().sub(controls.target).divideScalar(controls.maxDistance).toArray()
    }
  })
  new ResizeObserver(resize).observe(canvas)
}
await start()

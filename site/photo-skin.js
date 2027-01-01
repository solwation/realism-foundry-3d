import { facePoints, photoViews, skinFromPhotos } from './src/skin-photo.js'
import { t } from './site/words.js'

// The photo dialog. Photos are read into memory in this page and never sent anywhere.
const $ = id => document.getElementById(id), dialog = $('photos'), canvas = $('photo-canvas')
let photos = {}, view = 'front', done, dragged = null, revision = 0

const next = () => photoViews[view].find(name => !photos[view]?.points[name])
const ready = v => photos[v] && photoViews[v].every(name => photos[v].points[name])
const move = $('move-point'), fix = $('fix-points')
function prompt(name) {
  const side = view === 'front' && (name.startsWith('right') ? 'left' : name.startsWith('left') ? 'right' : null)
  const mark = t(facePoints[name].label)
  return side ? t(side === 'left' ? 'Mark {0} on the left of the photo.' : 'Mark {0} on the right of the photo.', mark) : t('Mark {0}.', mark)
}
function show(message) {
  const photo = photos[view], todo = next(), issue = photo?.issue, undo = photo?.undo
  for (const button of dialog.querySelectorAll('[data-view]')) {
    button.setAttribute('aria-pressed', String(button.dataset.view === view))
    button.classList.toggle('done', Boolean(ready(button.dataset.view) && !photos[button.dataset.view].issue))
  }
  canvas.hidden = move.hidden = !photo
  $('drop').querySelector('span').hidden = Boolean(photo)
  $('make-skin').disabled = !ready('front') || Object.keys(photos).some(v => !ready(v))
  $('undo-point').disabled = !photo || !Object.keys(photo.points).length
  fix.hidden = !issue?.correction && !undo
  const hint = $('photo-hint')
  hint.classList.toggle('problem', Boolean(issue))
  if (!photo) {
    canvas.width = canvas.height = 0
    hint.textContent = message ?? (view === 'front' ? t('Start with their right eye, on the left of the photo. Use an unmirrored photo.') : t(view === 'left' ? 'Use a photo with the nose facing left.' : 'Use a photo with the nose facing right.'))
    return
  }
  const action = (issue ?? undo)?.correction
  if (action) fix.textContent = t(undo ? 'Undo correction' : action.flip ? 'Flip photo' : action.swap.length === 2 ? 'Swap both pairs' : action.swap[0][0] === 'rightEye' ? 'Swap pupils' : 'Swap mouth corners')
  move.replaceChildren(new Option(t('Move a point…'), ''))
  for (const name of Object.keys(photo.points)) move.add(new Option(t(facePoints[name].label), name))
  move.disabled = move.options.length === 1
  hint.textContent = message ?? (issue ? issue.message + ' ' + t('Drag a highlighted mark or choose a point below.')
    : todo ? prompt(todo) : undo ? t('Check the correction, then choose Make skin.') : t('Drag a point to adjust it. Add a side or make the skin.'))
  canvas.width = photo.width; canvas.height = photo.height
  draw()
}
function draw() {
  const photo = photos[view], pen = canvas.getContext('2d')
  const unit = canvas.width/(canvas.clientWidth || canvas.width), r = Math.max(4*unit, canvas.width/110)
  pen.clearRect(0, 0, canvas.width, canvas.height)
  pen.drawImage(photo.image, 0, 0)
  for (const [name, [x, y]] of Object.entries(photo.points)) {
    const highlight = move.value ? name === move.value : photo.issue?.marks.includes(name)
    pen.beginPath(); pen.arc(x, y, r, 0, 7)
    if (highlight) { pen.moveTo(x + 2*r, y); pen.arc(x, y, 2*r, 0, 7) }
    pen.lineWidth = 4*unit; pen.strokeStyle = '#1c2622'; pen.stroke()
    pen.lineWidth = 2*unit; pen.strokeStyle = highlight ? '#ffdd00' : '#ffd9b8'; pen.stroke()
  }
}
function changed() {
  delete photos[view].issue
  delete photos[view].undo
}
move.onchange = () => {
  if (!move.value) return show()
  $('photo-hint').textContent = t('Move {0}. Tap its new position or use the arrow keys.', t(facePoints[move.value].label))
  canvas.focus()
  draw()
}
canvas.onkeydown = e => {
  const step = { ArrowUp: [0,-1], ArrowDown: [0,1], ArrowLeft: [-1,0], ArrowRight: [1,0] }[e.key]
  if (!move.value || !step) return
  e.preventDefault()
  const photo = photos[view], p = photo.points[move.value]
  photo.points[move.value] = bounded(p.map((v, i) => v + step[i]*(e.shiftKey ? 10 : 1)))
  changed()
  fix.hidden = true
  draw()
}
fix.onclick = () => {
  const photo = photos[view], { points, image, width, height, issue, undo } = photo
  const { swap, flip } = (issue ?? undo).correction
  if (flip) {
    const pen = image.getContext('2d')
    pen.save(); pen.globalCompositeOperation = 'copy'
    pen.translate(width, 0); pen.scale(-1, 1)
    pen.drawImage(image, 0, 0, width, height); pen.restore()
    for (const p of Object.values(points)) p[0] = width - p[0]
  } else {
    for (const [a, b] of swap) [points[a], points[b]] = [points[b], points[a]]
  }
  photo.undo = issue
  photo.issue = undo
  show()
}
async function open(file) {
  if (!file) return
  // A later file, a view change or closing the dialog retires this read.
  const ticket = ++revision
  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    if (!dialog.open || ticket !== revision) return
    const scale = Math.min(1, 1600/Math.max(bitmap.width, bitmap.height)), image = document.createElement('canvas')
    image.width = Math.round(bitmap.width*scale); image.height = Math.round(bitmap.height*scale)
    image.getContext('2d', { willReadFrequently: true }).drawImage(bitmap, 0, 0, image.width, image.height)
    photos[view] = { image, width: image.width, height: image.height, points: {} }
    show()
  } catch {
    if (dialog.open && ticket === revision) show(t('This file cannot be read as a photo.'))
  } finally { bitmap?.close() }
}
const bounded = ([x, y]) => [Math.max(0, Math.min(canvas.width, x)), Math.max(0, Math.min(canvas.height, y))]
const at = e => {
  const box = canvas.getBoundingClientRect()
  return bounded([(e.clientX - box.left)/box.width*canvas.width, (e.clientY - box.top)/box.height*canvas.height])
}
canvas.onpointerdown = e => {
  if (dragged) return
  e.preventDefault()
  const [x, y] = at(e), points = photos[view].points
  const distance = name => Math.hypot(points[name][0] - x, points[name][1] - y)
  const near = Object.keys(points).sort((a, b) => distance(a) - distance(b)).find(name => distance(name) < 10*canvas.width/canvas.clientWidth)
  dragged = move.value || near || next()
  if (!dragged) return
  changed()
  points[dragged] = [x, y]
  canvas.setPointerCapture(e.pointerId)
  draw()
}
canvas.onpointermove = e => { if (dragged) { photos[view].points[dragged] = at(e); draw() } }
canvas.onpointerup = canvas.onpointercancel = () => {
  if (!dragged) return
  dragged = null
  show()
}
// The photo is inside the label of the file input. A click on it places a point instead.
canvas.onclick = e => e.preventDefault()
$('photo-file').onchange = e => { open(e.target.files[0]); e.target.value = '' }
const drop = $('drop')
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over') }
drop.ondragleave = () => drop.classList.remove('over')
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); open(e.dataTransfer.files[0]) }
for (const button of dialog.querySelectorAll('[data-view]')) button.onclick = () => {
  revision++
  dragged = null
  view = button.dataset.view
  show()
}
$('undo-point').onclick = () => { const points = photos[view].points; delete points[Object.keys(points).at(-1)]; changed(); show() }
$('photo-cancel').onclick = () => dialog.close()
dialog.onclose = () => {
  revision++
  dragged = null
  photos = {}
  view = 'front'
  canvas.width = canvas.height = 0
}
$('make-skin').onclick = async () => {
  const ticket = ++revision
  show(t('Making the skin…'))
  await new Promise(resolve => setTimeout(resolve, 30))
  if (!dialog.open || ticket !== revision) return
  try {
    const map = skinFromPhotos(Object.entries(photos).map(([v, { image, width, height, points }]) => ({ view: v, width, height, points, data: image.getContext('2d').getImageData(0, 0, width, height).data })))
    dialog.close()
    done(map)
  } catch (e) {
    if (!(e instanceof RangeError)) throw e
    if (!photos[e.view]) return show(e.message)
    view = e.view
    photos[view].issue = e
    photos[view].undo = null
    show()
    $('photo-hint').scrollIntoView({ block: 'nearest' })
  }
}
/** Opens the dialog. use gets the finished map. */
export function photoDialog(use) { done = use; show(); dialog.showModal() }

import { facePoints, photoViews, skinFromPhotos } from './src/skin-photo.js'

// The photo dialog. Photos are read into memory in this page and never sent anywhere.
const $ = id => document.getElementById(id), dialog = $('photos'), canvas = $('photo-canvas')
const names = { front: 'Front', left: 'Their left side', right: 'Their right side' }
let photos = {}, view = 'front', done, dragged = null

const next = () => photoViews[view].find(name => !photos[view]?.points[name])
const ready = v => photos[v] && photoViews[v].every(name => photos[v].points[name])
function show(message) {
  const photo = photos[view], todo = next()
  for (const button of dialog.querySelectorAll('[data-view]')) { button.setAttribute('aria-pressed', String(button.dataset.view === view)); button.classList.toggle('done', Boolean(ready(button.dataset.view))) }
  canvas.hidden = !photo; $('drop').querySelector('span').hidden = Boolean(photo)
  $('make-skin').disabled = !ready('front') || Object.keys(photos).some(v => !ready(v))
  $('undo-point').disabled = !photo || !Object.keys(photo.points).length
  $('photo-hint').textContent = message ?? (!photo ? names[view] + (view === 'front' ? ': needed' : ': optional') : todo ? 'Click ' + facePoints[todo].label : 'Drag a point to adjust it.' + (view === 'front' ? ' Add a side or make the skin.' : ''))
  if (!photo) return
  canvas.width = photo.width; canvas.height = photo.height
  const pen = canvas.getContext('2d'), r = Math.max(4, photo.width/110)
  pen.drawImage(photo.image, 0, 0)
  for (const [x, y] of Object.values(photo.points)) {
    pen.beginPath(); pen.arc(x, y, r, 0, 7); pen.lineWidth = r/2.4; pen.strokeStyle = '#1c2622'; pen.stroke()
    pen.lineWidth = r/5; pen.strokeStyle = '#ffd9b8'; pen.stroke()
  }
}
async function open(file) {
  if (!file) return
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' }), scale = Math.min(1, 1600/Math.max(bitmap.width, bitmap.height)), image = document.createElement('canvas')
    image.width = Math.round(bitmap.width*scale); image.height = Math.round(bitmap.height*scale)
    image.getContext('2d').drawImage(bitmap, 0, 0, image.width, image.height)
    photos[view] = { image, width: image.width, height: image.height, points: {} }
    show()
  } catch { show('This file cannot be read as a photo.') }
}
const at = e => { const box = canvas.getBoundingClientRect(); return [(e.clientX - box.left)/box.width*canvas.width, (e.clientY - box.top)/box.height*canvas.height] }
canvas.onpointerdown = e => {
  e.preventDefault()
  const [x, y] = at(e), points = photos[view].points, near = Object.keys(points).find(name => Math.hypot(points[name][0] - x, points[name][1] - y) < canvas.width/45)
  dragged = near ?? next()
  if (!dragged) return
  points[dragged] = [x, y]
  canvas.setPointerCapture(e.pointerId)
  show()
}
canvas.onpointermove = e => { if (dragged) { photos[view].points[dragged] = at(e); show() } }
canvas.onpointerup = canvas.onpointercancel = () => { dragged = null }
// The photo is inside the label of the file input. A click on it places a point instead.
canvas.onclick = e => e.preventDefault()
$('photo-file').onchange = e => { open(e.target.files[0]); e.target.value = '' }
const drop = $('drop')
drop.ondragover = e => { e.preventDefault(); drop.classList.add('over') }
drop.ondragleave = () => drop.classList.remove('over')
drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); open(e.dataTransfer.files[0]) }
for (const button of dialog.querySelectorAll('[data-view]')) button.onclick = () => { view = button.dataset.view; show() }
$('undo-point').onclick = () => { const points = photos[view].points; delete points[Object.keys(points).at(-1)]; show() }
$('photo-cancel').onclick = () => dialog.close()
dialog.onclose = () => { photos = {}; view = 'front' }
$('make-skin').onclick = async () => {
  show('Making the skin…')
  await new Promise(resolve => setTimeout(resolve, 30))
  try {
    const map = skinFromPhotos(Object.entries(photos).map(([v, { image, width, height, points }]) => ({ view: v, width, height, points, data: image.getContext('2d').getImageData(0, 0, width, height).data })))
    dialog.close()
    done(map)
  } catch (e) { if (!(e instanceof RangeError)) throw e; show(e.message) }
}
/** Opens the dialog. use gets the finished map. */
export function photoDialog(use) { done = use; show(); dialog.showModal() }

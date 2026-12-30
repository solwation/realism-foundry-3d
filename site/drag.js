import { Vector3 } from 'three'

// Move the actual model in the camera plane. OrbitControls still captures
// the pointer and handles wheel and two-finger zoom. Leave the camera and
// its pivot in place so the fabric can lag behind a visible displacement.
export function fabricDrag(stage, controls, draw, describe) {
  const canvas = controls.domElement, camera = controls.object
  const hint = stage.querySelector('#status'), label = canvas.getAttribute('aria-label')
  const origin = new Vector3(), goal = new Vector3(), shift = new Vector3()
  let root, cloth, pointer, frame, last, help, rotate
  function move(dx, dy) {
    const view = 2 * camera.position.distanceTo(controls.target) * Math.tan(camera.fov * Math.PI / 360)
    const metres = view / canvas.clientHeight
    const width = Math.min(view * camera.aspect * .28, controls.maxDistance * .04)
    const height = Math.min(view * .16, controls.maxDistance * .03)
    shift.x = Math.max(-width, Math.min(width, shift.x + dx * metres))
    shift.y = Math.max(-height, Math.min(height, shift.y - dy * metres))
    goal.copy(shift).applyQuaternion(camera.quaternion).add(origin)
    if (frame == null) frame = requestAnimationFrame(step)
  }
  function step(now) {
    const dt = last == null ? 1/60 : (now - last) / 1000
    last = now
    // Keep a coalesced move below the solver's teleport threshold.
    const distance = root.position.distanceTo(goal)
    if (distance > .4) root.position.lerp(goal, .4 / distance)
    else root.position.copy(goal)
    const changed = cloth.update(dt)
    if (changed || distance) draw()
    if (!cloth.sleeping || distance > .4) frame = requestAnimationFrame(step)
    else {
      last = frame = null
      if (!pointer) describe('At rest')
    }
  }
  function release() {
    if (!pointer) return
    pointer = null
    describe(frame == null ? 'At rest' : 'Settling')
  }
  canvas.addEventListener('pointerdown', e => {
    if (!root || e.button !== 0 || !controls.enabled) return
    if (!e.isPrimary || pointer) return release() // yield the gesture to pinch
    pointer = e
    describe('Dragging')
  })
  canvas.addEventListener('pointermove', e => {
    if (pointer?.pointerId !== e.pointerId) return
    move(e.clientX - pointer.clientX, e.clientY - pointer.clientY)
    pointer = e
  })
  for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(event, e => {
      if (pointer?.pointerId === e.pointerId) release()
    })
  }
  window.addEventListener('blur', release)
  document.addEventListener('visibilitychange', release)
  return {
    get active() { return !!root },
    start(model, controller) {
      root = model
      cloth = controller
      origin.copy(root.position)
      shift.setScalar(0)
      cloth.reset()
      rotate = controls.enableRotate
      controls.enableRotate = false
      help = hint.textContent
      hint.textContent = 'Drag to move · Space + drag or two fingers to pan · Scroll or pinch to zoom'
      canvas.setAttribute('aria-label', 'Drag or use arrow keys to move the model. Hold Space and drag or slide two fingers to pan. Escape to stop.')
      describe('Drag and release')
    },
    nudge(horizontal, vertical) {
      describe('Settling')
      move(horizontal * 24, vertical * 24)
    },
    stop() {
      if (!root) return
      cancelAnimationFrame(frame)
      last = frame = pointer = null
      controls.enableRotate = rotate
      hint.textContent = help
      canvas.setAttribute('aria-label', label)
      root.position.copy(origin)
      cloth.reset()
      root = cloth = null
    }
  }
}

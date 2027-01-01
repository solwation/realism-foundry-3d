import { Euler, Vector3 } from 'three'
import { livePose, newPose, turnHead } from '../src/live-pose.js'

export const standing = (kind, options) => (kind === 'human' || kind === 'child') && (options.stand ?? 'flat') === 'flat'

// Studio can pose the preview even when the file is to be a statue.
export function previewOptions(kind, options) {
  return standing(kind, options) && options.skeleton !== 'humanoid' ? { ...options, skeleton: 'humanoid' } : options
}

/** Joint handles for a standing person, including a loaded humanoid GLB. */
export function bodyDrag(kind, options, root) {
  if (!standing(kind, options)) return
  const hips = root.getObjectByName('hips')
  if (!hips?.isBone) return
  const figure = hips.parent, find = name => figure.getObjectByName(name)
  const head = find('head'), size = head.getWorldPosition(new Vector3()).distanceTo(hips.getWorldPosition(new Vector3())) / .65
  const handles = [{ joint: head, radius: .11 }]
  for (const side of ['left', 'right']) {
    handles.push({ side, joint: find(side + 'Hand'), end: find(side + 'MiddleDistal'), radius: .058 })
    handles.push({ side, joint: find(side + 'Foot'), end: find(side + 'Toes'), radius: .083 })
  }

  let live, targets = newPose()
  function apply(next) {
    targets = next
    live ??= livePose(root, { height: options.height })
    live.pull(targets)
    root.updateMatrixWorld(true)
  }

  // Test short capsules tied to the bones. The same handles work on separate
  // garments and on a single merged mesh, without skinning it for every hover.
  function hit({ ray }, camera, box, event) {
    const a = new Vector3(), b = new Vector3(), near = new Vector3()
    let best = Infinity, chosen
    for (const handle of handles) {
      const { joint, end, radius } = handle
      joint.getWorldPosition(a)
      if (end) end.getWorldPosition(b)
      else b.set(0, .055, 0).multiplyScalar(size).add(a)
      const off = Math.sqrt(Math.max(0, ray.distanceSqToSegment(a, b, near)))
      const distance = ray.origin.distanceTo(near)
      const pad = event.pointerType === 'touch' ? 18 * distance / (box.height * camera.projectionMatrix.elements[5]) : 0
      // A direct hit beats the touch margin of a closer shoe.
      const score = off <= radius * size ? distance : distance + size
      if (off > radius * size + pad || score >= best) continue
      best = score
      chosen = handle
    }
    if (chosen) return { drag: press => drag(chosen, camera, box, press), head: chosen.joint === head, far: best }
  }

  function drag({ side, joint }, camera, { width, height, top }, press) {
    const before = targets, start = joint.getWorldPosition(new Vector3()).project(camera)
    const angles = new Euler().setFromQuaternion(before.head, 'YXZ')
    const depth = -joint.getWorldPosition(new Vector3()).applyMatrix4(camera.matrixWorldInverse).z
    const scale = 2 * depth / (height * camera.projectionMatrix.elements[5] * size)
    const tilt = (top + (1 - start.y) * height / 2 - press.y) * scale > .065
    return {
      move({ clientX, clientY }) {
        const to = start.clone()
        to.x += 2 * (clientX - press.x) / width
        to.y -= 2 * (clientY - press.y) / height
        const point = figure.worldToLocal(to.unproject(camera))
        const next = newPose()
        next.head.copy(before.head)
        for (const name of ['left', 'right']) {
          next.hands[name].wrist = before.hands[name].wrist
          next.feet[name].ankle = before.feet[name].ankle
        }
        if (joint === head) {
          // Screen angles also work in profile, where horizontal movement is all depth.
          const side = (clientX - press.x) * scale * 5, up = (press.y - clientY) * scale * 5
          turnHead(next, angles.y + (tilt ? 0 : side), -angles.x + up, angles.z - (tilt ? side : 0))
        } else if (joint.name.endsWith('Hand')) next.hands[side].wrist = point
        else {
          next.feet[side].ankle = point
          next.feet[side === 'left' ? 'right' : 'left'].ankle = null
        }
        apply(next)
      },
      cancel: () => apply(before)
    }
  }

  return {
    hit,
    /** Where everything has been pulled. The same figure built anew takes it over with `pose`. */
    targets: () => live && targets,
    pose: apply,
    reset() {
      if (!live) return
      const before = targets
      apply(newPose())
      return () => apply(before)
    }
  }
}

import { fabricDrag } from './drag.js'
import { rackMotion } from '../src/bar-tools.js'
import { clothMotion } from '../src/cloth.js'
import { AnimationMixer } from 'three'

// A saved file supplies gltf.animations. A recipe can attach clips to its root.
// Studio demonstrations live only here and never enter either animation list.
export function animations(kind, options, { root, clips, setPose, twinkle, withers }, reduced = false, cloth = clothMotion(root, { reducedMotion: reduced })) {
  const list = (clips ?? root.animations).map((clip, i) => {
    const mixer = new AnimationMixer(root)
    return {
      name: clip.name || 'Clip ' + (i + 1), source: clips ? 'GLB clip' : 'Model clip',
      sample(seconds) {
        mixer.clipAction(clip).play()
        mixer.setTime(seconds)
      },
      reset() {
        mixer.stopAllAction()
        mixer.uncacheRoot(root)
      }
    }
  })
  const find = name => root.getObjectByName(name)
  const cycle = seconds => (1 - Math.cos(2 * Math.PI * seconds / 4)) / 2
  // Apply offsets from the selected pose, even for a loaded GLB whose Euler
  // angles can differ from the generator's. Never accumulate frame deltas.
  function turn(name, axis, angle) {
    const part = find(name)
    if (!part) return
    const start = part.quaternion.clone()
    return t => {
      part.quaternion.copy(start)
      if (t !== null) part[axis](angle(t))
    }
  }
  function lift(name, distance) {
    const part = find(name)
    if (!part) return
    const y = part.position.y
    return t => { part.position.y = t === null ? y : y + distance(cycle(t)) }
  }
  function demo(name, ...parts) {
    if (!parts.length || parts.some(p => !p)) return
    list.push({ name, source: 'Studio demo',
      sample: seconds => parts.forEach(move => move(seconds)),
      reset: () => parts.forEach(move => move(null)) })
  }
  const sin = Math.sin, tau = 2 * Math.PI
  const matching = pattern => root.getObjectsByProperty('isObject3D', true).filter(node => pattern.test(node.name))
  if (kind === 'clock') {
    // Speed up the minute hand when the second hand is absent.
    const seconds = find('Second')
    const rate = seconds ? 10 : 600
    demo('Hands · ' + rate + '×',
      turn('Hour', 'rotateZ', t => -tau * t * rate / 43200),
      turn('Minute', 'rotateZ', t => -tau * t * rate / 3600),
      ...(seconds ? [turn('Second', 'rotateZ', t => -tau * t * rate / 60)] : []))
  }
  if (kind === 'fridge') demo('Open door', turn('Door', 'rotateY', t => 1.15 * cycle(t)))
  if (kind === 'taps') demo('Tap levers', ...matching(/^Lever-\d+$/).flatMap((lever, i) => {
    const angle = t => -.32 * cycle(t - i * .4)
    const hanging = lever.children.filter(part => part.name.startsWith('Hanger-'))
    return [turn(lever.name, 'rotateX', angle), ...hanging.map(part => turn(part.name, 'rotateX', t => -angle(t)))]
  }))
  if (kind === 'shaker' || kind === 'toolMat') {
    const height = find('Cap')?.position.y
    if (height) demo('Lift shaker cap', lift('Cap', u => height * .17 * u))
  }
  if (kind === 'bottle') {
    if (find('Tab')) demo('Pull tab', turn('Tab', 'rotateX', t => 1.15 * cycle(t)), turn('Score', 'rotateX', t => -1.3 * cycle(t)))
    else if (find('Foil')) demo('Foil and cork', lift('Foil', u => .061 * u), lift('Cork', u => .035 * Math.max(0, 2 * u - 1)))
    else if (find('Stopper')) demo('Lift stopper', lift('Stopper', u => .035 * u))
    else if (find('Dasher')) demo('Lift dasher', lift('Dasher', u => .02 * u))
    else demo('Lift cap', lift('Cap', u => .028 * u))
  }
  if (kind === 'corkscrew' && find('Rack')) {
    const worm = find('Worm'), arms = [find('Left'), find('Right')]
    if (worm && arms.every(Boolean)) {
      const pose = rackMotion(worm, arms)
      const initial = [worm, ...arms].map(part => part.quaternion.clone())
      const y = worm.position.y
      demo('Drive screw and raise wings', t => {
        if (t !== null) return pose(cycle(t))
        worm.position.y = y
        initial.forEach((start, i) => (i ? arms[i - 1] : worm).quaternion.copy(start))
      })
    }
  } else if (kind === 'corkscrew') {
    demo('Raise wings', turn('Left', 'rotateZ', t => -1.2 * cycle(t)), turn('Right', 'rotateZ', t => 1.2 * cycle(t)))
    demo('Turn screw', turn('Worm', 'rotateY', t => Math.PI * t))
  }
  if (kind === 'espresso') {
    demo('Paddles', ...matching(/^Paddle-\d+$/).map(p => turn(p.name, 'rotateZ', t => -.95 * cycle(t))))
    demo('Steam wands', ...matching(/^Wand-\d+$/).map(p => turn(p.name, 'rotateZ', t => Math.sign(p.position.x) * .55 * cycle(t))))
    demo('Portafilters', ...matching(/^Portafilter-\d+$/).map(p => turn(p.name, 'rotateY', t => .45 * cycle(t))))
    const needle = find('Needle')
    if (needle) {
      const start = needle.rotation.z
      demo('Pressure gauge', turn('Needle', 'rotateZ', t => 2.2 * sin(t) - start))
    }
  }
  if (kind === 'gramophone') {
    const arm = find('Tone-arm'), head = find('Arm-lift')
    if (arm && head) {
      const { start, end } = arm.userData, raised = head.userData.raised
      const angle = arm.rotation.y, lift = head.rotation.x
      // Return the arm with the needle raised.
      demo('Record and arm', turn('Platter', 'rotateY', t => -tau * t / 1.8),
        turn('Tone-arm', 'rotateY', t => start - angle + (end - start) * cycle(t / 3)),
        turn('Arm-lift', 'rotateX', t => raised * Math.min(1, Math.max(0, (t % 12 - 6) * 2), (12 - t % 12) * 2) - lift))
    }
    demo('Wind crank', turn('Crank', 'rotateX', t => -Math.PI * t))
    demo('Swivel horn', turn('Horn', 'rotateY', t => .65 * sin(t)))
  }
  if (kind === 'bell') {
    const button = find('Button')
    if (button) demo('Press button', lift('Button', u => button.userData.rest - button.userData.travel * u - button.position.y))
  }
  if (kind === 'chalkboard') {
    const strut = find('Strut')
    if (strut) demo('Fold strut', turn('Strut', 'rotateX', t => (strut.userData.folded - strut.userData.open) * cycle(t)))
    if (find('Hook')) demo('Swing on hook', turn('Board', 'rotateZ', t => .05 * sin(2 * t)))
  }
  if (kind === 'human' && find('head')?.isBone) {
    demo('Look around', turn('neck', 'rotateY', t => .18 * sin(t)), turn('head', 'rotateY', t => .43 * sin(t)))
    demo('Nod', turn('head', 'rotateX', t => .24 * sin(2 * t)))
  }
  if (kind === 'dog') {
    if (setPose) {
      const pose = (name, state) => demo(name, t => setPose(t === null ? {} : state(t)))
      pose('Wag tail', t => ({ wag: .5 * sin(9 * t) }))
      pose('Look around', t => ({ look: 1, eyes: 1, turn: .72 * sin(t), tilt: .32 * sin(2 * t), ears: sin(t) }))
      if (options.pose === 'sleeping') pose('Open eyes', t => ({ eyes: cycle(t) }))
      else pose('Blink', t => ({ eyes: Math.min(1, 6 * Math.abs(t % 2 - 1)) }))
      pose('Breathe', t => ({ breath: .006 * cycle(t) }))
      if (options.pose === 'standing') {
        pose('Walk in place', t => ({ travel: withers * 1.45 * t }))
        pose('Sit', t => ({ hips: 1 - cycle(t) }))
      }
    } else {
      // A GLB carries just the bones in the saved pose, without the solver.
      demo('Wag tail', turn('Tail1', 'rotateY', t => .4 * sin(9 * t)))
      if (options.pose !== 'sleeping') demo('Look around', turn('Nape', 'rotateY', t => .28 * sin(t)), turn('Head', 'rotateY', t => .3 * sin(t)))
    }
  }
  if (!reduced && kind === 'lamp') demo('Candle flicker', turn('Flame', 'rotateZ', t => .09 * sin(4 * t) + .04 * sin(7 * t)))
  const duvet = kind === 'loftBed' && find('Duvet')
  if (duvet?.morphTargetInfluences) {
    const weights = duvet.morphTargetInfluences, start = weights[0]
    demo('Make / unmake bed', t => {
      weights[0] = t === null ? start : start + (1 - 2*start) * cycle(t)
    })
  }
  if (!reduced && kind === 'winter' && options.lights === 'twinkle') {
    const bulbs = matching(/^Fairy[ _]lights[ _]/)
    const flames = matching(/^Flame[ _]/)
    if (twinkle && (bulbs.length || flames.length)) demo(flames.length ? 'Candle flicker' : 'Twinkle', t => twinkle(t ?? 0))
    else if (bulbs.length) demo('Light fade', ...bulbs.map(({ material }, i) => {
      const start = material.emissiveIntensity
      return t => { material.emissiveIntensity = t === null ? start : start * (1 - .75 * cycle(t + i)) }
    }))
  }
  // Step after the mixer, using the same attachments on live and loaded
  // models. A replay or a seek must never inherit the previous velocity.
  if (!cloth) return list
  return list.map(motion => {
    let previous
    return {
      ...motion,
      sample(seconds) {
        motion.sample(seconds)
        if (previous == null || seconds < previous) cloth.reset()
        else cloth.update(seconds - previous)
        previous = seconds
      },
      reset() {
        motion.reset()
        cloth.reset()
        previous = undefined
      }
    }
  })
}

// A single loop follows the mounted object across library, tools and shared links.
export function playback(stage, draw, controls) {
  const panel = stage.querySelector('#animations'), select = panel.querySelector('select')
  const play = panel.querySelector('#play'), stopButton = panel.querySelector('#stop')
  const description = panel.querySelector('#animation-source')
  const toggle = panel.querySelector('#drag')
  const drag = fabricDrag(stage, controls, draw, phase => { description.textContent = 'Live cloth · ' + phase })
  let list = [], playing, frame, root, cloth, empty
  function state() {
    stage.dataset.playing = String(!!playing || drag.active)
    toggle.hidden = !cloth
    toggle.setAttribute('aria-pressed', String(drag.active))
    select.hidden = play.hidden = drag.active || !list.length
    play.textContent = playing ? 'Replay' : 'Play'
    stopButton.hidden = !drag.active && !list.length
    stopButton.disabled = !playing && !drag.active
    if (drag.active) return
    const selected = list[select.selectedIndex]
    description.textContent = selected
      ? selected.source + (playing ? ' · Playing' : ' · ' + (select.selectedIndex + 1) + ' of ' + list.length)
      : empty
  }
  function stop() {
    if (!playing && !drag.active) return
    if (drag.active) drag.stop()
    else {
      cancelAnimationFrame(frame)
      playing.reset()
      playing = null
    }
    state()
    draw()
  }
  toggle.onclick = () => {
    if (drag.active) return stop()
    stop()
    drag.start(root, cloth)
    state()
  }
  stage.addEventListener('keydown', e => {
    if (drag.active && e.key === 'Escape') stop()
  })
  play.onclick = () => {
    stop()
    playing = list[select.selectedIndex]
    state()
    let start
    function step(now) {
      start ??= now
      playing.sample((now - start) / 1000)
      draw()
      frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
  }
  stopButton.onclick = stop
  select.onchange = () => { stop(); state() }
  function clear() {
    stop()
    list = []
    root = cloth = null
    empty = ''
    select.replaceChildren()
    panel.hidden = true
    state()
  }
  function load(kind, options, model, reduced) {
    clear()
    root = model.root
    cloth = clothMotion(root, { reducedMotion: reduced })
    list = animations(kind, options, model, reduced, cloth)
    for (const { name, source } of list) {
      let group = select.lastElementChild
      if (group?.label !== source) {
        group = document.createElement('optgroup')
        group.label = source
        select.append(group)
      }
      group.append(new Option(name))
    }
    empty = cloth ? 'Move to see the fabric settle' : 'No animations'
    if (!cloth && kind === 'human' && options.skeleton === 'none') empty += ' · Choose a humanoid skeleton in Tools to try a head turn'
    panel.hidden = false
    state()
  }
  return { load, clear, stop, drag }
}

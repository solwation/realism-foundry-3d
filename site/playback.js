import { espressoSteam } from '../src/espresso.js'
import { waterfrontMotion } from '../src/waterfront.js'
import { openSecretary } from '../src/secretary.js'
import { rackMotion } from '../src/bar-tools.js'
import { clothMotion } from '../src/cloth.js'
import { humanActions } from '../src/human-actions.js'
import { expressions, gazeRange, humanFace } from '../src/human-face.js'
import { espressoActions } from '../src/espresso-actions.js'
import { AnimationMixer, Vector3 } from 'three'

// A saved file supplies gltf.animations. A recipe can attach clips to its root.
// Studio demonstrations live only here and never enter either animation list.
export function animations(kind, options, { root, clips, setPose, twinkle, setTime, withers, sway }, reduced = false, cloth = clothMotion(root, { reducedMotion: reduced })) {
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
      if (t === null) return
      if (axis.isVector3) part.rotateOnWorldAxis(axis, angle(t))
      else part[axis](angle(t))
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
  if (kind === 'waterfront' && options.item !== 'quay') demo('Swell and passage', waterfrontMotion(root))
  if (kind === 'clock') {
    // Speed up the minute hand when the second hand is absent.
    const seconds = find('Second')
    const rate = seconds ? 10 : 600
    function hand(name, period) {
      const angle = t => -tau * t * rate / period
      const shadow = turn(name + 'Shadow', 'rotateZ', angle)
      const move = turn(name, 'rotateZ', angle)
      return shadow ? [move, shadow] : [move]
    }
    demo('Hands · ' + rate + '×',
      ...hand('Hour', 43200), ...hand('Minute', 3600), ...(seconds ? hand('Second', 60) : []))
  }
  if (kind === 'palm' && sway) demo('Draught · 3×', t => sway(t ?? 0, t === null ? 0 : 3))
  if (kind === 'fridge') demo('Open door', turn('Door', 'rotateY', t => 1.15 * cycle(t)))
  if (kind === 'bicycle' && options.stand !== 'wheel-rack') {
    const wheel = t => -tau * t, crank = t => wheel(t) * .448
    demo('Ride', turn('RearWheel', 'rotateZ', wheel), turn('FrontWheel', 'rotateZ', wheel), turn('Crank', 'rotateZ', crank),
      ...['PedalLeft', 'PedalRight'].map(name => turn(name, 'rotateZ', t => -crank(t))), turn('Steering', 'rotateY', t => .12 * sin(t)))
  }
  if (kind === 'escooter') {
    const roll = t => -2 * tau * t
    demo('Ride', turn('RearWheel', 'rotateZ', roll), turn('FrontWheel', 'rotateZ', roll), turn('Steering', 'rotateY', t => .15 * sin(t)))
    demo('Service hatch', turn('Hatch', 'rotateY', t => 2 * cycle(t) * (options.hatch ? -options.hatch : 1)))
  }
  if (kind === 'secretary') {
    // From the pose it has, so a saved open flap closes and opens again.
    const turned = name => { const r = find(name)?.rotation; return r ? Math.abs(name === 'Flap' ? r.x / (Math.PI / 2) : r.y / (Math.PI / 1.8)) : 0 }
    const start = { flap: Math.min(1, turned('Flap')), door: Math.min(1, turned('Door')) }
    const move = t => { const open = v => t === null ? v : v > .5 ? 1 - cycle(t) : cycle(t); openSecretary(root, { flap: open(start.flap), door: open(start.door) }) }
    demo('Open flap and door', move)
  }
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
    const light = options.segments <= 16 || globalThis.matchMedia?.('(max-width: 600px)').matches
    for (const action of espressoActions(root, { detail: light ? 'light' : 'full', reducedMotion: reduced })) list.push({ ...action, source: 'Library action' })
    if (!reduced && find('Wand-1')) list.push({ ...espressoSteam(root, { light }), source: 'Library action' })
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
  if ((kind === 'human' || kind === 'child') && find('head')?.isBone) {
    for (const action of humanActions(root, { seat: options.seat, height: options.height ?? undefined, clips })) {
      if (!list.some(item => item.name === action.name)) list.push({ ...action, source: 'Library action' })
    }
    demo('Look around', turn('neck', 'rotateY', t => .18 * sin(t)), turn('head', 'rotateY', t => .43 * sin(t)))
    demo('Nod', turn('head', 'rotateX', t => .24 * sin(2 * t)))
    const face = humanFace(root)
    if (face) {
      // One expression after the other for two seconds each, then back to those chosen in the recipe.
      const start = face.get(), rest = Object.fromEntries(expressions.map(name => [name, 0]))
      demo('Expressions', t => {
        const at = expressions[Math.floor((t ?? 0) / 2) % expressions.length]
        face.set(t === null ? start : { ...rest, [at]: (1 - Math.cos(tau * t / 2)) / 2 })
      })
      // The eyes go round the edge of their reach and blink on the way.
      demo('Move the eyes', t => {
        const out = Math.min(1, t ?? 0), up = Math.cos(t ?? 0)
        face.look(gazeRange.side * sin(t ?? 0) * out, (up > 0 ? gazeRange.up : gazeRange.down) * up * out)
        face.set(t === null ? start : { ...start, blink: Math.max(start.blink, 1 - 6 * Math.abs(t % 3 - 1.5)) })
      })
    }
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
      const high = options.breed === 'spitz' ? options.pose !== 'sleeping'
        : (options.breed ?? 'beagle') === 'beagle' && (options.pose ?? 'standing') === 'standing'
      demo('Wag tail', turn('Tail1', high ? new Vector3(0, 0, 1) : 'rotateY', t => .4 * sin(9 * t)))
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
  if (!reduced && kind === 'newYear' && setTime) demo(options.piece === 'letters' ? 'Shimmer' : 'Fireworks', setTime)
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
      sample(seconds, shift) {
        motion.sample(seconds)
        if (previous == null || seconds < previous) cloth.reset()
        else cloth.update(seconds - previous, shift)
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
  const shift = new Vector3()
  // `held` is the time at which an action that plays once came to rest. Its last pose stays without redrawing.
  let list = [], playing, frame, start, last, held, cloth, pausedHidden = false, hiddenAt = 0
  function state() {
    stage.dataset.playing = String(frame != null)
    stopButton.disabled = !playing
    panel.hidden = !list.length
    if (panel.hidden) return
    select.selectedIndex = playing ? list.indexOf(playing) + 1 : 0
    play.textContent = playing ? 'Replay' : 'Play'
    play.title = play.textContent + ' ' + (playing ?? list[0]).name
    description.textContent = playing
      ? playing.source + ' · ' + select.selectedIndex + ' of ' + list.length
      : list.length === 1 ? list[0].source + ' · 1 action' : list.length + ' actions'
  }
  // Pause animation frames while the tab is hidden to avoid background CPU/GPU work.
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        if (frame != null) {
          cancelAnimationFrame(frame)
          frame = null
          pausedHidden = true
          hiddenAt = performance.now()
        }
      } else if (pausedHidden) {
        pausedHidden = false
        const now = performance.now()
        if (start != null) start += now - hiddenAt
        if (last != null) last = now
        if (playing || (cloth && !cloth.sleeping)) {
          frame = requestAnimationFrame(step)
        }
      }
    })
  }
  // Combine all pointer changes in a frame, then step the cloth once,
  // after posing. A large drag must stay below the solver's teleport limit.
  function step(now) {
    if (typeof document !== 'undefined' && document.hidden) {
      frame = null
      pausedHidden = true
      hiddenAt = now
      return
    }
    shift.multiplyScalar(controls.getDistance()).clampLength(0, .35)
    let settling = false, resting = false
    if (playing) {
      // A pan can wake the clothes later. Go on from where the action rested, without a jump in time.
      if (held != null) start = now - (held + 1/60) * 1000
      held = null
      start ??= now
      const seconds = (now - start) / 1000
      playing.sample(seconds, shift)
      resting = playing.loop === false && seconds >= playing.duration && (!cloth || cloth.sleeping)
      if (resting) held = seconds
    } else {
      // A symmetric pinch cancels out. A fresh drag after a long gap
      // starts a new step instead of being mistaken for idle time.
      const moving = shift.lengthSq() > 1e-14
      if (last != null || moving) {
        const elapsed = last == null ? 1/60 : (now - last) / 1000
        cloth.update(moving && elapsed > .2 ? 1/60 : elapsed, shift)
        settling = !cloth.sleeping
      }
    }
    shift.setScalar(0)
    draw()
    if (playing && !resting || settling) {
      last = now
      frame = requestAnimationFrame(step)
    } else {
      last = frame = null
      state()
    }
  }
  function pan(delta) {
    if (!cloth) return false
    shift.add(delta)
    if (frame == null) {
      frame = requestAnimationFrame(step)
      state()
    }
    return true
  }
  function stop() {
    pausedHidden = false
    if (!playing && frame == null && !cloth?.sleeping) return
    cancelAnimationFrame(frame)
    if (playing) playing.reset()
    else cloth.reset()
    playing = frame = start = last = held = null
    shift.setScalar(0)
    state()
    draw()
  }
  function resetPan() {
    shift.setScalar(0)
    if (!playing) stop()
  }
  function startAction(index) {
    stop()
    if (!index) return // None
    playing = list[index - 1]
    frame = requestAnimationFrame(step)
    state()
  }
  play.onclick = () => startAction(select.selectedIndex || 1)
  stopButton.onclick = stop
  select.onchange = () => startAction(select.selectedIndex)
  function clear() {
    stop()
    list = []
    cloth = null
    select.replaceChildren()
    description.textContent = ''
    state()
  }
  function load(kind, options, model, reduced) {
    clear()
    cloth = clothMotion(model.root, { reducedMotion: reduced })
    list = animations(kind, options, model, reduced, cloth)
    if (!list.length) return
    select.append(new Option('None', ''))
    for (const { name, source } of list) {
      let group = select.lastElementChild
      if (group?.label !== source) {
        group = document.createElement('optgroup')
        group.label = source
        select.append(group)
      }
      group.append(new Option(name))
    }
    state()
  }
  return { load, clear, stop, pan, resetPan }
}

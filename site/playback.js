import { espressoSteam } from '../src/espresso.js'
import { waterfrontMotion } from '../src/waterfront.js'
import { clothMotion } from '../src/cloth.js'
import { humanActions } from '../src/human-actions.js'
import { running, walking } from '../src/walk.js'
import { expressions, gazeRange, humanFace } from '../src/human-face.js'
import { espressoActions } from '../src/espresso-actions.js'
import { duckMoves, resting } from '../src/duck.js'
import { motions, standing } from '../src/cat.js'
import { grassMoves } from './grass-play.js'
import { trackMoves } from './track-play.js'
import { demonstration, movingParts } from './parts.js'
import { AnimationMixer, Quaternion, Vector3 } from 'three'
import { numbered, t } from './words.js'

// A saved file supplies gltf.animations. A recipe can attach clips to its root.
// Studio demonstrations live only here and never enter either animation list.
export function animations(kind, options, { root, clips, setPose, twinkle, setTime, withers, sway, refresh, length, settings, log, walk }, reduced = false, cloth = clothMotion(root, { reducedMotion: reduced })) {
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
  function demo(name, ...moves) {
    if (!moves.length || moves.some(move => !move)) return
    // `parts` are those that a click on the model moves in the same way.
    list.push({ name, source: 'Studio demo', parts: moves.flatMap(move => move.part ?? []),
      sample: seconds => moves.forEach(move => move(seconds)),
      reset: () => moves.forEach(move => move(null)) })
  }
  // The same parts as a click on the model moves, slowly there and back.
  const parts = movingParts(kind, options, root)
  const swing = (pattern = /./, wait = 0) => parts.filter(part => pattern.test(part.name)).map((part, i) => demonstration(part, i * wait))
  const sin = Math.sin, tau = 2 * Math.PI
  // The air that meets somebody who moves forward but is shown on one spot, in metres per second.
  const winds = { Walk: () => walking.stride / walking.duration, Run: () => running.stride / running.duration }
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
  if ((kind === 'palm' || kind === 'houseplant' || kind === 'hedge') && sway) demo('Draught · 3×', t => sway(t ?? 0, t === null ? 0 : 3))
  if (kind === 'grass' && refresh) {
    const { graze, mow } = grassMoves({ refresh, length, settings })
    demo('Graze and grow back', graze)
    demo('Mow and grow back', mow)
  }
  if (kind === 'tracks' && walk) {
    const { cross, fall, thaw, rise } = trackMoves({ log, refresh, walk, settings })
    demo('Walk across', cross)
    demo('New snow', fall)
    demo('Thaw', thaw)
    demo('The grass rises again', rise)
  }
  if (kind === 'chest') demo('Drawers', ...swing(/./, .3))
  if (kind === 'fridge') demo('Open door', ...swing())
  if (kind === 'bicycle' && options.stand !== 'wheel-rack') {
    const wheel = t => -tau * t, crank = t => wheel(t) * .448
    demo('Ride', turn('RearWheel', 'rotateZ', wheel), turn('FrontWheel', 'rotateZ', wheel), turn('Crank', 'rotateZ', crank),
      ...['PedalLeft', 'PedalRight'].map(name => turn(name, 'rotateZ', t => -crank(t))), turn('Steering', 'rotateY', t => .12 * sin(t)))
  }
  if (kind === 'escooter') {
    const roll = t => -2 * tau * t
    demo('Ride', turn('RearWheel', 'rotateZ', roll), turn('FrontWheel', 'rotateZ', roll), turn('Steering', 'rotateY', t => .15 * sin(t)))
    demo('Service hatch', ...swing(/^Hatch$/))
  }
  if (kind === 'bicycle' || kind === 'escooter') demo('Kickstand', ...swing(/^Stand$/))
  if (kind === 'secretary') demo('Open flap and door', ...swing())
  if (kind === 'cabinet' && options.opening === 'hinge') demo('Open', ...swing(/./, .3))
  else if (kind === 'cabinet') {
    demo('Left doors', ...swing(/[1357]$/, .3))
    demo('Right doors', ...swing(/[2468]$/, .3))
  }
  if (kind === 'wardrobe') demo('Open doors', ...swing())
  if (kind === 'taps') demo('Tap levers', ...swing(/./, .4))
  if (kind === 'shaker' || kind === 'toolMat') demo('Lift shaker cap', ...swing())
  if (kind === 'bottle') demo({ Tab: 'Pull tab', Foil: 'Foil and cork', Stopper: 'Lift stopper', Dasher: 'Lift dasher' }[parts[0]?.name] ?? 'Lift cap', ...swing())
  if (kind === 'corkscrew' && find('Rack')) demo('Drive screw and raise wings', ...swing())
  else if (kind === 'corkscrew') {
    demo('Raise wings', ...swing(/^Left$/))
    demo('Turn screw', ...swing(/^Worm$/))
  }
  if (kind === 'espresso') {
    const light = options.segments <= 16 || globalThis.matchMedia?.('(max-width: 600px)').matches
    for (const action of espressoActions(root, { detail: light ? 'light' : 'full', reducedMotion: reduced })) list.push({ ...action, source: 'Library action' })
    if (!reduced && find('Wand-1')) list.push({ ...espressoSteam(root, { light }), source: 'Library action' })
    demo('Paddles', ...swing(/^Paddle-/))
    demo('Steam wands', ...swing(/^Wand-/))
    demo('Portafilters', ...swing(/^Portafilter-/))
    const needle = find('Needle')
    if (needle) {
      const start = needle.rotation.z
      demo('Pressure gauge', turn('Needle', 'rotateZ', t => 2.2 * sin(t) - start))
    }
  }
  if (kind === 'gramophone') {
    demo('Record and arm', ...swing(/^Platter$/))
    demo('Wind crank', ...swing(/^Crank$/))
    demo('Swivel horn', ...swing(/^Horn$/))
  }
  if (kind === 'bell') demo('Press button', ...swing())
  if (kind === 'blaster') {
    demo('Pull the trigger', ...swing(/^Trigger$/))
    demo('Prime', ...swing(/^Slide$/))
    demo('Turn the drum', ...swing(/^Drum$/))
    demo('Drop the clip', ...swing(/^Clip$/))
  }
  if (kind === 'lightSabre') demo('Blade on and off', ...swing())
  if (kind === 'sandToys') demo('Raise the handle', ...swing())
  if (kind === 'chalkboard') {
    demo('Fold strut', ...swing(/^Strut$/))
    demo('Swing on hook', ...swing(/^Board$/))
  }
  if (kind === 'belongings') demo('Open umbrella', ...swing())
  if (kind === 'spotlights') demo('Turn the spots', ...swing(/^Head/, .3))
  demo('Light on and off', ...swing(/^Light$/))
  if ((kind === 'human' || kind === 'child') && find('head')?.isBone) {
    for (const action of humanActions(root, { seat: options.seat, height: options.height ?? undefined, clips })) {
      if (!list.some(item => item.name === action.name)) list.push({ ...action, source: 'Library action' })
    }
    demo('Look around', turn('neck', 'rotateY', t => .18 * sin(t)), turn('head', 'rotateY', t => .43 * sin(t)))
    demo('Nod', turn('head', 'rotateX', t => .24 * sin(2 * t)))
    if (cloth && root.userData.hair) {
      // Half a turn in half a second, a stop, and back.
      const start = root.quaternion.clone(), way = new Vector3(0, 1, 0), spin = new Quaternion()
      const eased = x => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k) }
      demo('Turn round', t => root.quaternion.copy(start).multiply(spin.setFromAxisAngle(way, t === null ? 0 : Math.PI * (eased((t % 4 - .5) / .5) - eased((t % 4 - 2.5) / .5)))))
      // From an easy pace on a bicycle to a fast one: 4, 8 and 12 m/s, for three seconds each.
      demo('Headwind', () => {})
      winds.Headwind = t => 4 * (1 + Math.floor(t / 3) % 3)
    }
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
  if (kind === 'duck') {
    if (setPose) {
      // Each move as a host would play it. The short ones start again after a pause.
      const { upend, dabble, swim, walk, preen, roost, quack, eat, flapWings, takeOff, fly, glide, land, stand } = duckMoves, { pose = 'standing' } = options
      const afloat = ['swimming', 'dabbling'].includes(pose) ? 1 : 0, high = .4
      const play = (name, { at, long }, more) => demo(name, t => setPose(t === null ? {} : { ...resting, ...at(long ? t % (long + .6) : t, more) }))
      if (pose === 'upended') play('Upend', upend)
      else if (['taking off', 'flying', 'landing'].includes(pose)) { play('Take off', takeOff, { high }); play('Fly', fly); play('Glide', glide); play('Land', land, { high }) }
      else {
        if (afloat) { play('Swim', swim); play('Dabble', dabble) }
        else { play('Look around', stand); play('Walk in place', walk, options.bird === 'duckling' ? { speed: .1 } : {}); play('Eat', eat) }
        play('Preen', preen, { afloat }); play('Roost', roost, { afloat }); play('Quack', quack, { afloat })
        if (options.bird !== 'duckling') { play('Flap the wings', flapWings, { afloat }); play('Take off', takeOff, { afloat, high }); play('Land', land, { afloat, high }) }
      }
    } else if (options.pose !== 'roosting' && options.pose !== 'preening') demo('Look around', turn('Neck2', 'rotateY', t => .3 * sin(t)), turn('Head', 'rotateY', t => .4 * sin(t)))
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
  if (kind === 'cat' && setPose) {
    for (const [name, [seconds, state, loop]] of Object.entries(motions)) {
      // What ends somewhere else rests there for a second before it starts again.
      demo(name, t => setPose(t === null ? {} : { ...standing, ...state(loop ? t / seconds % 1 : Math.min(1, t % (seconds + 1) / seconds)) }))
    }
  }
  if (!reduced && kind === 'lamp') demo('Candle flicker', turn('Flame', 'rotateZ', t => .09 * sin(4 * t) + .04 * sin(7 * t)))
  if (kind === 'loftBed') demo('Make / unmake bed', ...swing())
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
    const pace = root.userData.hair && winds[motion.name], wind = new Vector3()
    return {
      ...motion,
      sample(seconds, shift) {
        motion.sample(seconds)
        if (previous == null || seconds < previous) cloth.reset()
        else cloth.update(seconds - previous, shift, pace && wind.set(0, 0, -pace(seconds)).applyQuaternion(root.getWorldQuaternion(new Quaternion())))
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
// A figure that is `asleep` has nothing to play until `awaken` has changed it for one that can move.
export function playback(stage, draw, controls, before = () => {}, awaken = () => {}) {
  const panel = stage.querySelector('#animations'), select = panel.querySelector('select')
  const play = panel.querySelector('#play'), stopButton = panel.querySelector('#stop')
  const description = panel.querySelector('#animation-source')
  const shift = new Vector3()
  // `held` is the time at which an action that plays once came to rest. Its last pose stays without redrawing.
  let list = [], asleep = false, playing, frame, start, last, held, cloth, pausedHidden = false, hiddenAt = 0
  function state() {
    stage.dataset.playing = String(frame != null)
    // The one that is pressed goes away, so the other takes the focus.
    if (!playing && document.activeElement === stopButton) play.focus({ preventScroll: true })
    stopButton.disabled = !playing
    panel.hidden = !list.length && !asleep
    play.lastElementChild.textContent = t(playing ? 'Play again' : 'Play')
    play.title = play.lastElementChild.textContent + (list.length ? ' · ' + select.selectedOptions[0]?.text : '')
    description.textContent = playing ? t(playing.source) + ' · ' + t('{0} of {1}', select.selectedIndex + 1, list.length) : ''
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
  // A person without a skeleton gets one first, and the movements with it.
  function ready() {
    if (!asleep) return true
    const first = select.value
    if (awaken() === false || asleep) return false
    if (list.some(item => item.name === first)) select.value = first
    return true
  }
  function startAction() {
    if (!ready() || !list.length) return
    stop()
    before()
    playing = list[Math.max(0, select.selectedIndex)]
    frame = requestAnimationFrame(step)
    state()
  }
  play.onclick = startAction
  stopButton.onclick = stop
  select.onchange = startAction
  // The list fills before it opens.
  select.onpointerdown = ready
  select.onkeydown = e => { if (e.key !== 'Tab' && e.key !== 'Shift') ready() }
  function clear() {
    stop()
    list = []
    asleep = false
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
    for (const { name, source } of list) {
      let group = select.lastElementChild
      if (group?.label !== t(source)) {
        group = document.createElement('optgroup')
        group.label = t(source)
        select.append(group)
      }
      group.append(new Option(numbered(name), name))
    }
    state()
  }
  /** `first` names the movement that it will play once it can. */
  function sleep(first) {
    asleep = !list.length
    if (asleep) select.append(new Option(t(first), first))
    state()
  }
  return { sleep, load, clear, stop, pan, resetPan }
}

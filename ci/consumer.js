// node --test ci/consumer.js
// Installs each sync module from this commit into an empty project, the way a consumer does.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { build } from 'esbuild'
import { catalog } from './cases.js'

const root = join(import.meta.dirname, '..'), dir = mkdtempSync(join(tmpdir(), 'foundry-consumer-')), clone = join(dir, 'foundry')
after(() => rmSync(dir, { recursive: true, force: true }))
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', '-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8' }).trim()
const run = (cwd, ...args) => {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' })
  return { status, text: stdout + stderr }
}
const ok = result => { assert.equal(result.status, 0, result.text); return result.text }
const next = 'v9999.0.0'
let latest, modules

const sync = (tool, mode, path, ...args) => run(clone, 'tools/' + tool, mode, path, ...args)
const moduleNames = (tool, tag) => sync(tool, 'update', host('list-' + tool), tag).text.match(/Error: Choose modules: (.+)/)[1].split(', ')

// Test the working tree, committed or not, under a release tag that exists only in this copy.
before(() => {
  git(dir, 'clone', '-q', root, clone)
  const files = git(root, 'ls-files', '-co', '--exclude-standard').split('\n').filter(file => existsSync(join(root, file)))
  for (const file of files) cpSync(join(root, file), join(clone, file))
  git(clone, 'add', '-A')
  git(clone, 'commit', '-q', '--allow-empty', '-m', 'candidate')
  latest = git(clone, 'tag', '-l', 'v*', '--merged', 'HEAD', '--sort=-v:refname').split('\n')[0]
  git(clone, 'tag', next)
  modules = moduleNames('sync.js', next)
})

function host(name) {
  const path = join(dir, name)
  mkdirSync(join(path, 'src'), { recursive: true })
  mkdirSync(join(path, 'node_modules/@types'), { recursive: true })
  symlinkSync(join(root, 'node_modules/three'), join(path, 'node_modules/three'))
  symlinkSync(join(import.meta.dirname, 'node_modules/@types/three'), join(path, 'node_modules/@types/three'))
  writeFileSync(join(path, 'package.json'), '{"type":"module"}')
  return path
}
const snapshot = path => join(path, 'src/realism-foundry-3d')
const sources = path => readdirSync(snapshot(path)).filter(name => /\.[jt]s$/.test(name))

// Import the files in Node, call each catalog factory they export, and bundle them for a browser.
async function use(path) {
  const files = sources(path)
  assert.ok(files.length)
  writeFileSync(join(path, 'src/app.js'), `
    const kinds = ${JSON.stringify(Object.keys(catalog.recipes))}, made = []
    const modules = [${files.map((_, i) => 'm' + i)}]
    if (${files.includes('human.ts')}) {
      const lib = modules.find(m => m.humanBuilder)
      const build = lib.humanBuilder(lib.parseObj('v 0 0 0'), () => lib.parseTarget('0 1 0 0'))
      const profile = { male: true, age: .5, muscle: .5, weight: .5, height: .5, ethnic: { african: 1, asian: 0, caucasian: 0 } }
      const points = await build(profile, { 'head/feature': .5 })
      if (points[0][0] !== 2.5) throw Error('Unexpected offline human mix')
    }
    if (${files.includes('hats.js')}) {
      const { SphereGeometry } = await import('three')
      const skin = new SphereGeometry(1, 24, 16).scale(.08, .11, .1)
      const { hat } = modules.find(m => m.fitHeadHat).fitHeadHat({
        skin, ears: [[-.08,.02,0], [.08,.02,0]], brows: [[0,.02,.1]]
      }, { tilt: -.1, side: -1, hatDetail: 'low' })
      if (!hat.isMesh || !hat.geometry.index.count) throw Error('Expected a fitted hat')
      const steps = modules.find(m => m.hatSteps).hatSteps({ skin, chin: [0, -.11, 0] }, { hat: 'party', setBack: .03, topper: [0xffffff] }, () => true)
      let turns = 0, step
      while (!(step = steps.next()).done) turns++
      if (turns < 10 || !modules.find(m => m.surfaceGeometry).surfaceGeometry(step.value.form).attributes.uv) throw Error('Expected a hat fitted in steps')
    }
    const effects = modules.find(m => m.soundSheet)
    if (effects) {
      if (!effects.sound('step', { surface: 'snowCold' }, 7).channels[0].some(x => x > .01)) throw Error('Missing footsteps')
      const { channels: [cork], rate } = effects.sound('cork', {}, 3), { shots } = effects.soundSheet([['ice', 2]])
      if (cork.length !== Math.round(rate * .3) || !cork.some(x => Math.abs(x) > .01) || shots.ice.length !== 2) throw Error('Wrong sound')
    }
    const voices = modules.find(m => m.createVoicePlayer)
    if (voices) {
      const { shapeVoice } = modules.find(m => m.shapeVoice), take = Float32Array.from({ length: 4800 }, (_, i) => Math.sin(i / 30) * .3)
      if (shapeVoice(take, 24000, {}) !== take || shapeVoice(take, 24000, { pace: 1.5 }).length !== 3200) throw Error('Wrong voice')
      const player = voices.createVoicePlayer({ destination: {}, state: 'suspended' })
      player.close()
      if (player.play('none.mp3').state !== 'refused') throw Error('Expected a closed player')
    }
    const linen = modules.find(m => m.bedLinen)
    if (linen) {
      const { root, setBedding } = linen.bedLinen({ duvetCover: 'pineCheck', pillowcase: 'indigoStripe' })
      setBedding('unmade')
      const quilt = root.getObjectByName('Duvet')
      if (quilt.material.name !== 'Quilt-pineCheck' || quilt.morphTargetInfluences[0] !== 1 ||
          root.getObjectByName('Pillow').material.name !== 'Linen-indigoStripe') throw Error('Wrong bed linen')
    }
    if (${files.includes('new-year.js')}) {
      const find = name => modules.find(m => m[name])[name], { Vector3, Group, BufferGeometry } = await import('three')
      let pieces = 0
      const host = { root: new Group(), compact: true, tinsel: {}, latex: {}, mirror: {}, random: () => .5, foil: find('newYearColours').foil, colors: find('newYearColours').balloons,
        place: g => { if (!(g instanceof BufferGeometry)) throw Error('Expected geometry'); pieces++ }, ribbon: () => pieces++ }
      find('newYearParts').balloonBouquet(host, 3, 0)
      find('newYearParts').confetti(host, 0, 1, 0, 0, 1, 4)
      if (pieces !== 13 || !find('neonGlyph')('8').tubes.length) throw Error('Incomplete New Year parts')
      if (!find('fireworkGlsl')({ slots: 2 }).includes('vec3 firework(') || find('fireworkUniforms')(2).fwAt.value.length !== 2) throw Error('Incomplete sky fireworks')
    }
    for (const lib of modules) {
      if (!Object.keys(lib).length) throw Error('Empty module')
      // The Christmas tree's own drawing step is called tree too, and is not the recipe.
      for (const kind of kinds) if (typeof lib[kind] === 'function' && !lib.addSprays) {
        let meshes = 0
        const { root } = lib[kind]()
        if (kind === 'espresso') {
          const steam = lib.espressoSteam(root, { wand: 2, light: true })
          steam.sample(.8)
          if (!root.getObjectByName('Wand-2').getObjectByName('Steam')) throw Error('Missing steam')
          steam.reset()
          if (root.getObjectByName('Steam')) throw Error('Steam did not stop')
        }
        if (kind === 'oktoberfest') {
          const { Matrix4 } = await import('three')
          let parts = 0
          const host = { cloth: {}, foliage: {}, random: () => .5, place: g => {
            if (!g.attributes.normal?.count) throw Error('Missing festival geometry')
            parts++
          } }
          const green = lib.oktoberfestParts(host, { detail: 'low' })
          const sample = green.arch([0, 2, 0])
          green.tail([.63, 2, 0])
          green.stem([[0, 1, 0], [.3, 1, 0]])
          green.leafAt(sample(.5, 0), 0, .3, .08)
          green.cluster([0, 0, 0], 0, 2, .04, new Matrix4().makeTranslation(1, 2, 0))
          green.garland([[0, 2, 0], [.6, 2, 0]], 0, { clusters: [.5] })
          green.dispose()
          if (parts < 20) throw Error('Incomplete Oktoberfest parts')
        }
        if (kind === 'winter') {
          const room = lib.winterParts({ detail: 'low', lightTrees: true, garlandSprigs: false, externalLights: true })
          const path = [[0, 1, 0], [.2, 1.1, .2], [.4, 1, .4]]
          room.place('tree', [1, 0, 0])
          room.place('bridge', [0, 0, 0])
          room.garland(path)
          room.ribbon(path)
          room.string(path)
          const decor = room.build()
          if (!decor.bulbs.length || decor.wicks.length !== 7 || !lib.ribbonSections(path).length) throw Error('Incomplete winter module')
        }
        if (kind === 'human') {
          const rig = lib.human({ skeleton: 'humanoid', detail: 'low' }).root
          if (rig.getObjectByName('Skin').geometry.index.count/3 > 4000) throw Error('Missing low detail')
          const actions = lib.humanActions(rig, { seat: .52 })
          if (actions.map(a => a.name).join() !== 'Idle,Walk,Run,Sit') throw Error('Missing Human actions')
          const hips = rig.getObjectByName('hips'), start = hips.position.clone()
          for (const action of actions) action.sample(action.duration*.4)
          if (!rig.getObjectByName('Seat') || hips.position.equals(start)) throw Error('Sit did not start')
          actions.at(-1).reset()
          if (rig.getObjectByName('Seat') || !hips.position.equals(start) || rig.animations.length) throw Error('Human did not reset')
          const live = lib.human({ skeleton: 'humanoid', detail: 'low', expressions: 'live' }).root, face = lib.humanFace(live)
          face.set({ smile: 1, blink: .5 })
          face.look(.2, -.1)
          if (lib.humanFace(rig) || !live.getObjectByName('Skin').morphTargetInfluences.includes(1) || !live.getObjectByName('leftEye').quaternion.y) throw Error('Missing live face')
        }
        const pours = kind === 'espresso' && modules.find(m => m.pourEspresso)
        if (pours) {
          const count = () => { let all = 0; root.traverse(() => all++); return all }
          const start = count(), own = modules.find(m => m.mug).mug(modules.find(m => m.CUPS).CUPS.espresso).root
          own.position.set(...root.userData.points.groups[1].cup)
          root.add(own)
          const pour = pours.pourEspresso(root), mine = pours.pourEspresso(root, { group: 2, cup: own, detail: 'light' })
          for (const action of [pour, mine]) for (const t of [0, 5, action.duration, 2]) action.sample(t)
          if (!root.getObjectByName('Coffee stream') || !own.getObjectByName('Crema')) throw Error('No coffee')
          pour.reset()
          mine.reset()
          if (own.parent !== root) throw Error('The cup is gone')
          own.removeFromParent()
          if (count() !== start || root.animations.length) throw Error('The machine did not reset')
        }
        if (kind === 'human' || kind === 'winter') {
          const model = kind === 'human' ? root : lib.winter({ piece: 'bow' }).root
          const cloth = modules.find(m => m.clothMotion).clothMotion(model)
          model.position.x += .03
          if (!cloth.update(1/60)) throw Error('Expected moving ' + kind + ' fabric')
          cloth.reset()
          if (kind === 'human') {
            const long = lib.human({ hair: 'loose', detail: 'low', skeleton: 'humanoid' }).root, hair = long.getObjectByName('Hair'), cut = hair.geometry
            const swing = modules.find(m => m.clothMotion).clothMotion(long)
            for (let i = 0; i < 3; i++) swing.update(1/60, undefined, { x: 0, y: 0, z: -6 })
            if (hair.geometry === cut) throw Error('Expected hair in the wind')
            swing.reset()
            if (hair.geometry !== cut) throw Error('Expected the cut again')
          }
        }
        root.traverse(part => {
          if (!part.isMesh) return
          meshes++
          const { position, normal } = part.geometry.attributes
          if (!position.array.every(Number.isFinite)) throw Error(kind + ' ' + part.name + ' has non-finite vertices')
          // The glTF exporter repairs normals, so look at them before export.
          for (let i = 0; i < normal.count; i++) {
            const length = Math.hypot(normal.getX(i), normal.getY(i), normal.getZ(i))
            if (!(Math.abs(length - 1) < .01)) throw Error(kind + ' ' + part.name + ' has a normal of length ' + length)
          }
        })
        if (!meshes) throw Error(kind + ' is empty')
        made.push(kind)
      }
    }
    console.log(made.join(' '))
  `.replace('\n', files.map((name, i) => `import * as m${i} from './realism-foundry-3d/${name}'\n`).join('')))
  const made = ok(run(path, 'src/app.js')).trim()
  await build({ absWorkingDir: path, entryPoints: ['src/app.js'], bundle: true, format: 'esm', platform: 'browser', outfile: 'bundle.mjs', logLevel: 'silent' })
  assert.equal(ok(run(path, 'bundle.mjs')).trim(), made)
  return made.split(' ').filter(Boolean)
}
function typecheck(path) {
  const files = sources(path).filter(name => name.endsWith('.ts'))
  if (!files.length) return
  // A project may draw its own glass. The oldest and shortest way to write one must keep working.
  if (files.includes('glass.ts')) writeFileSync(join(path, 'src/own.ts'), `
    import { GLASS_SHAPES, glassProfile, innerRadius, pourGlassFor, type GlassShape } from './realism-foundry-3d/glass'
    const own = { outer: [[30, 0], [35, 100]] as [number, number][], floor: 5 }
    let fit = pourGlassFor('ipa', 330, 20)
    fit = { ...fit, shape: own }
    export const uses: [GlassShape, number, number, string] = [fit.shape, glassProfile(own).length, innerRadius(own, 50), GLASS_SHAPES.wine.hold.part]
  `)
  writeFileSync(join(path, 'tsconfig.json'), JSON.stringify({
    compilerOptions: { strict: true, noEmit: true, skipLibCheck: true, target: 'esnext', module: 'esnext', moduleResolution: 'bundler', allowImportingTsExtensions: true, lib: ['esnext', 'dom'], types: [] },
    files: [...files.map(name => 'src/realism-foundry-3d/' + name), ...files.includes('glass.ts') ? ['src/own.ts'] : []]
  }))
  ok(run(path, join(import.meta.dirname, 'node_modules/typescript/bin/tsc'), '-p', path))
}

test('each module installs, type-checks, runs in Node and bundles for a browser', async t => {
  const made = new Set()
  for (const name of modules) await t.test(name, async () => {
    const path = host('module-' + name)
    ok(sync('sync.js', 'update', path, next, name))
    ok(sync('sync.js', 'verify', path))
    typecheck(path)
    for (const kind of await use(path)) made.add(kind)
  })
  assert.deepEqual(Object.keys(catalog.recipes).filter(kind => !made.has(kind)), [], 'recipes that no sync module delivers')
})

test('a consumer on the latest release can move to this commit', async () => {
  assert.ok(latest, 'no release tag. Fetch the full history with tags.')
  writeFileSync(join(clone, 'tools/sync-released.js'), git(clone, 'show', latest + ':tools/sync.js'))
  const path = host('update'), installed = moduleNames('sync-released.js', latest)
  ok(sync('sync-released.js', 'update', path, latest, ...installed))
  ok(sync('sync.js', 'verify', path))
  assert.equal(sync('sync.js', 'check', path, next).status, 3)
  ok(sync('sync.js', 'update', path, next))
  ok(sync('sync.js', 'verify', path))
  assert.equal(JSON.parse(readFileSync(join(snapshot(path), 'foundry.lock.json'))).version, next)
  typecheck(path)
  await use(path)
})

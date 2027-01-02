// node ci/browser.js [desktop|phone|both] [screenshot folder]
// Opens the built studio, tries every saved model, control and export, and looks at the pixels.
// PART=library, recipes, human or child runs only that share of it, so that CI can spread the work.
// PART=human-2of3 changes the second third of the options of the human.
import assert from 'node:assert/strict'
import { mkdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { catalog, choicesOf, studioPart } from './cases.js'
import { readPages } from './library-pages.js'
import { DEFAULT_PAGE_SIZE } from '../site/library.js'
import { newestFirst } from '../site/changelog.js'
import { checkSharing } from './sharing.js'
import { checkPan, pan } from './pan.js'
import { checkChanges } from './changes.js'
import { checkAccessible } from './accessible.js'
import { checkSounds } from './sounds.js'
import { inspect } from './glb.js'
import { listen, openKind, preview, revealNavigation, root, covered, tool } from './preview.js'

const [wanted = 'both', shots = 'out/browser'] = process.argv.slice(2)
const views = {
  desktop: { viewport: { width: 1280, height: 800 } },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
}
const names = wanted === 'both' ? Object.keys(views) : [wanted]
if (!names.every(name => Object.hasOwn(views, name))) throw Error('Choose desktop, phone or both')
const part = studioPart(process.env.PART)
const folder = join(root, shots)
mkdirSync(folder, { recursive: true })

async function check(browser, base, view) {
  const page = await (await browser.newContext({ ...views[view], acceptDownloads: true })).newPage()
  page.setDefaultTimeout(30000)
  const problems = []
  let step = 'start', timed = performance.now()
  const lap = name => { const now = performance.now(); console.log(`${view} ${name}: ${((now - timed)/60000).toFixed(1)} min`); timed = now }
  const note = text => problems.push(step + ': ' + text)
  listen(page, note)

  // On the opaque glass backdrop look for
  // edges across each row, so the smooth sweep alone cannot pass.
  const look = () => page.evaluate(() => {
    const from = document.querySelector('canvas'), to = document.createElement('canvas')
    to.width = to.height = 96
    const context = to.getContext('2d')
    context.drawImage(from, 0, 0, 96, 96)
    const { data } = context.getImageData(0, 0, 96, 96)
    let model = 0, shadow = 0
    const tones = new Set(), columns = new Set()
    for (let i = 0; i < data.length; i += 4) {
      if (i > data.length * .6 && data[i + 3] > 4 && data[i + 3] < 60) shadow++
      if (!data[i + 3]) continue
      if (data[3] === 255 && (i % (96 * 4) === 0 || Math.abs(data[i] - data[i - 4]) < 10)) continue
      // Count thin antialiased edges in the footprint, but require several
      // tones from the model itself. The floor is at most half opaque.
      model++
      columns.add(i / 4 % 96)
      // A small white chest spans only 20 of 256 levels, so tell apart every four.
      if (data[i + 3] > 128) tones.add(data[i] >> 2)
    }
    return { share: model / 9216, tones: tones.size, shadow, wide: columns.size / 96 }
  })
  async function visible(checkShadow = false) {
    const seen = await look()
    if (checkShadow && seen.shadow < 8) note('no soft shadow below the model')
    // A thin string of lights covers few points, but reaches over much of the picture.
    if (seen.share < .003 && seen.wide < .15 || seen.tones < 3) note(`nothing recognizable on screen (${seen.share.toFixed(4)} of the pixels, ${seen.wide.toFixed(2)} of the width, ${seen.tones} tones)`)
  }
  async function download() {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')])
    const bytes = readFileSync(await file.path()), result = await inspect(bytes)
    result.problems.forEach(note)
    return { ...result, bytes }
  }
  // The studio's own picture of the face stands in for a photo, so nobody's face is needed here.
  async function photoSkin() {
    step = 'skin from photos'
    const photo = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/png').split(',')[1])
    await page.click('#photo-skin')
    await page.setInputFiles('#photo-file', { name: 'front.png', mimeType: 'image/png', buffer: Buffer.from(photo, 'base64') })
    const canvas = page.locator('#photo-canvas')
    await canvas.waitFor()
    if (await page.locator('#make-skin').isEnabled()) note('a skin without points')
    // Mark both pairs backwards, correct them in place and retry.
    assert.match(await page.locator('#photo-hint').textContent(), /right eye.*left of the photo/)
    const box = await canvas.boundingBox(), size = Math.min(box.width, box.height) / 330
    for (const [x, y] of [[29, 0], [-29, 0], [0, 43], [24, 73], [-24, 73], [0, 112]]) await canvas.click({ position: { x: box.width / 2 + x * size, y: box.height * .4 + y * size } })
    await page.click('#make-skin')
    await page.locator('#fix-points').waitFor()
    assert.match(await page.locator('#photo-hint').textContent(), /pupils and mouth corners/)
    await shoot('photos')
    await page.click('#fix-points')
    assert.equal(await page.locator('#move-point option').count(), 7)
    await page.click('#make-skin')
    await page.locator('#photos').waitFor({ state: 'hidden' })
    if (!/made from photos/.test(await page.locator('#status').textContent())) note('no skin was made')
    if (/skinMap/.test(await page.locator('#recipe').textContent())) note('the recipe carries the photo skin')
    assert.equal(new URL(page.url()).hash, '#tools')
    assert(await page.isDisabled('#share'))
    assert(await page.isVisible('#private'))
    await visible()
    await download()
    await page.click('#plain-skin')
    assert(await page.isEnabled('#share'))
    assert.match(new URL(page.url()).hash, /^#model=1\./)
    if (await page.locator('#plain-skin').isVisible()) note('the photo skin stays')
  }
  // Advice on segments may not touch the recipe or the export. Only its Use button may, through the normal control.
  async function segmentAdvice(kind, { bytes }) {
    step = kind + ' segment advice'
    const { segments } = catalog.recipes[kind].parameters, recipe = await page.locator('#recipe').textContent()
    await page.click('#export > summary')
    if (!segments) {
      if (await page.locator('#segments').isVisible()) note('advice on segments without segments')
      await page.click('#export > summary')
      return
    }
    await page.click('#segments summary')
    await page.locator('#segment-intro', { hasText: `Now ${segments.default} segments` }).waitFor()
    if (!await page.locator('#segment-table').isVisible()) note('no table')
    await page.locator('#segments').scrollIntoViewIfNeeded()
    await shoot('segments-' + kind)
    if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) note('the panel is too wide')
    if (await page.locator('#recipe').textContent() !== recipe) note('the advice changed the recipe')
    if (!(await download()).bytes.equals(bytes)) note('the advice changed the export')
    const counts = await page.locator('#segment-rows button').evaluateAll(all => all.map(b => Number(b.value)))
    assert.equal(counts.length, 5)
    if (counts.some(n => n < segments.min || n > segments.max)) note('advice outside the limits: ' + counts)
    const last = page.locator('#segment-rows tr').nth(3).getByRole('button')
    await last.click()
    await page.locator('#segment-intro', { hasText: `Now ${counts[3]} segments` }).waitFor()
    if (JSON.parse(await page.locator('#recipe').textContent()).options.segments !== counts[3]) note('Use did not set the segments')
    assert.equal(await last.textContent(), 'In use')
    await page.click('#segments summary')
    await page.click('#export > summary')
    await openKind(page, kind)
  }
  const shoot = (name, where = page) => where.screenshot({ path: join(folder, view + '-' + name + '.png') })
  const finish = async what => {
    step = 'layout'
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
    if (overflow > 0) note('page is ' + overflow + ' px too wide')
    assert.deepEqual(problems, [])
    console.log(view, 'studio passed:', what)
  }

  // A saved model is changed where it was opened, and every change can be taken back.
  async function shape(entry) {
    step = 'shape ' + entry.name
    const address = page.url(), steps = await page.evaluate(() => history.length)
    const recipe = () => page.locator('#recipe').textContent().then(JSON.parse), first = await recipe()
    assert.equal(first.kind, entry.kind)
    const seen = await page.evaluate(() => {
      const row = [...document.querySelectorAll('.setting')].find(e => e.checkVisibility())
      return row.getBoundingClientRect().bottom <= document.querySelector('.commands').getBoundingClientRect().top
    })
    assert(seen, 'the first setting shows without scrolling')
    assert(await page.isHidden('#source'))
    await page.locator('.setting .swatches').first().getByRole('radio', { checked: false }).first().check({ force: true })
    await page.locator('#source').waitFor()
    assert.notDeepEqual(await recipe(), first)
    assert.equal(await page.textContent('#title'), entry.name)
    await shoot('shaped')
    await page.click('#reset-params')
    await page.locator('#source').waitFor({ state: 'hidden' })
    assert.deepEqual(await recipe(), first)
    assert.equal(page.url(), address, 'the same model has the same link')
    assert.equal(await page.evaluate(() => history.length), steps, 'one step back to the library')
    if (view === 'phone') {
      const high = () => page.locator('#stage').evaluate(stage => stage.clientHeight), before = await high()
      await page.click('#customize')
      assert(await page.isHidden('#generator') && await high() > before * 1.4, 'Done gives the model the screen')
      await page.click('#customize')
      assert(await page.isVisible('#generator'))
    }
    const others = catalog.saved.filter(other => other.kind === 'clock')
    await openKind(page, 'clock')
    await page.locator('#variants').getByRole('button', { name: others[1].name, exact: true }).click()
    await page.waitForFunction(name => document.getElementById('title').textContent === name && !document.getElementById('download').disabled, others[1].name)
    assert.deepEqual((await recipe()).options.rim, others[1].options.rim)
    await page.goBack()
    await page.waitForFunction(name => document.getElementById('title').textContent === name && !document.getElementById('download').disabled, entry.name)
  }
  // Everything except the recipes. False when only sharing was asked for.
  async function library() {
    if (view === 'phone') {
      step = 'header on the home screen'
      const app = await page.context().newPage(), session = await app.context().newCDPSession(app)
      // The browser cannot be put in this mode, so its rules are made to hold always.
      await app.route('**/style.css*', async route => {
        const response = await route.fetch()
        await route.fulfill({ response, body: (await response.text()).replace('(display-mode: standalone)', 'all') })
      })
      await session.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 59 } })
      await app.goto(base + '#library')
      assert.deepEqual(await app.evaluate(() => {
        const bar = document.elementFromPoint(innerWidth / 2, 4).closest('.topbar'), { width, top } = bar.getBoundingClientRect()
        return [getComputedStyle(bar).position, top, width === innerWidth, document.querySelector('.brand img').getBoundingClientRect().top > 69]
      }), ['sticky', 0, true, true], 'one solid bar reaches the top edge, and its text stands below the clock')
      await app.close()
    }
    const phone = view === 'phone'
    const home = await page.context().newPage()
    await home.setViewportSize(phone ? { width: 393, height: 659 } : { width: 1440, height: 900 })
    await home.goto(base)
    await home.locator('#saved button').first().waitFor()
    assert.equal(await home.locator('#customize:visible,#download:visible,#stage:visible').count(), 0)
    const whole = await home.evaluate(() => {
      const area = document.querySelector('#scroll-panel').getBoundingClientRect()
      return [...document.querySelectorAll('#saved button')].filter(button => {
        const card = button.getBoundingClientRect()
        return card.top >= area.top && card.bottom <= area.bottom && card.left >= area.left && card.right <= area.right
      }).length
    })
    assert.ok(whole >= (phone ? 4 : 15), whole + ' complete cards')
    const thumb = home.locator('.card-thumb img').first()
    await thumb.evaluate(img => img.decode())
    assert.ok(await thumb.evaluate(img => img.height <= img.parentElement.clientHeight && img.width <= img.parentElement.clientWidth))
    if (phone) {
      assert.ok((await home.locator('header').boundingBox()).height <= 56)
      assert.ok(await home.isHidden('footer'))
      await home.locator('#scroll-panel').evaluate(panel => { panel.scrollTop = 500 })
      await home.locator('body.header-away').waitFor()
      await home.locator('#scroll-panel').evaluate(panel => { panel.scrollTop = 0 })
      await home.locator('body:not(.header-away)').waitFor()
      await revealNavigation(home)
      for (const file of ['LICENSE.txt', 'three-LICENSE.txt', 'catalog.json']) {
        const link = home.locator(`#navigation a[href^="./${file}"]`)
        await link.waitFor()
        const url = new URL(await link.getAttribute('href'), home.url())
        assert.equal(url.pathname, '/' + file)
        assert.ok((await fetch(url)).ok)
      }
    }
    for (const colorScheme of ['light', 'dark']) {
      await home.emulateMedia({ colorScheme })
      const minimum = await home.evaluate(() => {
        const style = getComputedStyle(document.documentElement)
        function luminance(token) {
          const hex = style.getPropertyValue('--' + token).trim().slice(1)
          const rgb = (hex.length === 3 ? [...hex].map(v => v + v) : hex.match(/../g)).map(channel => {
            const c = parseInt(channel, 16) / 255
            return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4
          })
          return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722
        }
        function contrast(fg, bg) {
          const a = luminance(fg), b = luminance(bg)
          return (Math.max(a, b) + .05) / (Math.min(a, b) + .05)
        }
        return Math.min(...['text', 'text-muted', 'accent', 'copper'].flatMap(fg =>
          ['surface', 'bg', 'surface-subtle', 'surface-selected'].map(bg => contrast(fg, bg))),
          ...['accent', 'accent-hover', 'copper'].map(bg => contrast('on-accent', bg)))
      })
      assert.ok(minimum >= 4.5, colorScheme + ' contrast ' + minimum)
    }
    step = 'Sounds and voices'
    // The phone's menu from above lies over the button until it is closed.
    if (phone) {
      await home.keyboard.press('Escape')
      await home.locator('#navigation:popover-open').waitFor({ state: 'detached' })
    }
    await checkSounds(home)
    await home.close()
    const initialGlbs = []
    const trackGlb = req => { if (new URL(req.url()).pathname.endsWith('.glb')) initialGlbs.push(req.url()) }
    page.on('request', trackGlb)
    await page.goto(base)
    await page.locator('#saved button').first().waitFor()
    await page.waitForFunction(() => document.getElementById('stage').getAttribute('aria-busy') === 'false')
    assert.equal(initialGlbs.length, 0, 'library browse must make zero .glb requests before selection')
    const releases = await (await fetch(new URL('/changelog.json', base))).json()
    const ordered = newestFirst(releases, catalog.saved), everything = ordered.map(entry => entry.name)
    const allCards = () => readPages(page, everything.length)
    assert.deepEqual(await allCards(), everything, 'the new come first, then the changed, then the rest in catalog order')
    assert.equal(initialGlbs.length, 0, 'paging must not load a model')
    const showBrowse = async () => {
      if (await page.locator('#back-to-library').isVisible()) await page.click('#back-to-library')
    }
    const pick = async name => {
      await showBrowse()
      const card = page.getByRole('button', { name, exact: true })
      // The library opens where it was left, and which model comes first changes with each release. So look both ways.
      for (const way of ['#page-next', '#page-prev']) while (!await card.count() && await page.locator(way + ':visible:enabled').count()) await page.click(way)
      await card.click()
      await page.waitForFunction(expected => document.getElementById('title').textContent === expected && !document.getElementById('download').disabled, name)
      // The whole screen for the checks of the viewer.
      if (view === 'phone') await page.click('#customize')
    }
    await pick('Brass clock')
    assert.equal(initialGlbs.length, 1, 'selecting one model must fetch only that .glb')
    page.off('request', trackGlb)
    step = 'camera pan'
    await checkPan(page, view === 'phone')
    step = 'animation review'
    const player = page.locator('#animations')
    const action = player.getByRole('combobox', { name: 'Movement' })
    const active = async expected => assert.equal(await page.getAttribute('#stage', 'data-playing'), String(expected))
    const pixels = () => page.evaluate(() => document.querySelector('canvas').toDataURL())
    async function checkActions() {
      await active(false)
      assert(await page.isHidden('#stop'), 'nothing to stop')
      const names = await action.locator('option').allTextContents()
      assert.ok(names.length && names.length === new Set(names).size)
      const controls = await player.locator('#animation,#play').evaluateAll(nodes => nodes.map(node => {
        const { y, height } = node.getBoundingClientRect()
        return { y, height }
      }))
      assert(controls.every(c => c.y === controls[0].y && c.height === controls[0].height && c.height >= 44))
    }
    await pick('Drinks fridge')
    await checkActions()
    const initial = await pixels()
    await page.click('#play')
    await active(true)
    assert.equal(await action.inputValue(), 'Open door')
    assert.match(await page.textContent('#animation-source'), /Studio demo/)
    await page.waitForFunction(start => document.querySelector('canvas').toDataURL() !== start, initial)
    await shoot('playback')
    await page.click('#play') // Play again
    await page.click('#stop')
    await checkActions()
    assert.ok(await pixels() === initial, 'the door must return to the initial pose')
    step = 'click on a part'
    const door = player.getByRole('group', { name: 'Parts that move' }).getByRole('button'), middle = await page.locator('#stage canvas').boundingBox()
    // The left half is a fixed window.
    const spot = [middle.x + middle.width * .6, middle.y + middle.height / 2]
    const says = text => page.waitForFunction(text => document.querySelector('#part-buttons button').textContent === text, text)
    const settled = async () => { let seen; do { seen = await pixels(); await page.waitForTimeout(150) } while (seen !== await pixels()) }
    const address = page.url()
    await says('Door: closed')
    await (view === 'phone' ? page.touchscreen.tap(...spot) : page.mouse.click(...spot))
    await says('Door: open')
    await page.mouse.move(2, 2)
    await settled()
    assert.ok(await pixels() !== initial, 'a click opens the door')
    assert.equal(page.url(), address)
    await page.click('#reset')
    await says('Door: closed')
    assert.ok(await pixels() === initial, 'reset closes it')
    step = 'pull a part'
    const session = await page.context().newCDPSession(page)
    const finger = (type, dx = 0, dy = 0) => view === 'phone'
      ? session.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints: type === 'End' ? [] : [{ x: spot[0] + dx, y: spot[1] + dy }] })
      : type === 'End' ? page.mouse.up() : page.mouse.move(spot[0] + dx, spot[1] + dy).then(() => type === 'Start' && page.mouse.down())
    const partly = () => page.waitForFunction(() => /^Door: \d+% open$/.test(document.querySelector('#part-buttons button').textContent))
    await finger('Start')
    for (const far of [20, 40, 60]) await finger('Move', far / 4, far)
    await partly()
    await finger('End')
    await partly()
    await settled()
    assert.ok(await pixels() !== initial, 'the door stays where it was let go')
    await door.press('Enter')
    await says('Door: closed')
    await settled()
    assert.ok(await pixels() === initial, 'a click takes it to the nearer end, and the view has not turned')
    await finger('Start')
    await finger('Move', 10, 40)
    await partly()
    await page.keyboard.press('Escape')
    await says('Door: closed')
    await finger('End')
    await settled()
    assert.ok(await pixels() === initial, 'Escape puts it back')
    await door.press('Enter')
    await says('Door: open')
    await pan(page, view === 'phone')
    await says('Door: open')
    await page.click('#reset')
    step = 'pull a face'
    await pick('Woman')
    assert.equal(await action.locator('option').count(), 1, 'her movements are not loaded yet')
    assert.ok(await page.isHidden('#parts'), 'a face has its buttons up close')
    await tool(page, '#face')
    await says('Mouth: closed')
    const { x, y, width, height } = await page.locator('#stage canvas').boundingBox(), size = Math.min(width, height)
    spot.splice(0, 2, x + width / 2 + .068 * size, y + height / 2 + .222 * size) // Her chin
    await finger('Start')
    for (const far of [20, 40]) await finger('Move', 0, far)
    await page.waitForFunction(() => /^Mouth: \d+% open$/.test(document.querySelector('#part-buttons button').textContent))
    await finger('End')
    assert.ok(await action.locator('option').count() > 5, 'her movements are loaded too')
    await shoot('pulled-face')
    await page.click('#reset')
    await says('Mouth: closed')
    await session.detach()
    step = 'play with one tap'
    await pick('Older man')
    await page.click('#play')
    await active(true)
    assert.equal(await action.inputValue(), 'Walk')
    await page.click('#stop')
    await active(false)
    step = 'help'
    await tool(page, '#help-toggle')
    const keys = await page.locator('#controls-help kbd:visible').count()
    assert.ok(view === 'phone' ? !keys : keys, keys + ' keys in the help')
    assert.match(await page.locator('#controls-help').innerText(), /Pose[^]*Face/)
    await page.click('#help-close')
    step = 'animation review'
    await pick('Espresso machine')
    await checkActions()
    const machine = await pixels()
    await action.selectOption({ label:'Steam wands' })
    await page.waitForFunction(start => document.querySelector('canvas').toDataURL() !== start, machine)
    await action.selectOption({ label:'Portafilters' })
    await active(true)
    await page.click('#stop')
    await checkActions()
    assert.ok(await pixels() === machine, 'Stop restores both actions')
    await page.click('#play')
    await active(true)
    await pick('Stemmed goblet')
    assert(await player.isHidden())
    step = 'cloth follows pan'
    await active(false)
    assert.equal(await page.locator('#drag').count(), 0)
    await pick('Walker')
    await checkActions()
    const rest = await pixels()
    // Catch even one moving frame on a slow software renderer.
    const wakes = act => Promise.all([page.waitForFunction(() => document.getElementById('stage').dataset.playing === 'true'), act()])
    await wakes(() => pan(page, view === 'phone'))
    assert.ok(await page.isVisible('#play'))
    await page.waitForFunction(() => document.getElementById('stage').dataset.playing === 'false')
    assert.ok(await pixels() !== rest, 'pan persists after settling')
    await page.click('#reset')
    assert.ok(await pixels() === rest, 'reset restores the pose and camera')
    await action.selectOption({ label:'Walk' })
    assert.match(await page.textContent('#animation-source'), /GLB clip/)
    await pan(page, view === 'phone')
    await active(true)
    await page.click('#stop')
    await active(false)
    step = 'rest after an action that plays once'
    const upright = await pixels()
    // Count what WebGL draws, not what the player says.
    await page.evaluate(() => {
      const gl = document.querySelector('#stage canvas').getContext('webgl2')
      window.draws = 0
      for (const name of ['drawElements', 'drawArrays']) {
        const draw = gl[name]
        gl[name] = function (...args) { window.draws++; return draw.apply(this, args) }
      }
    })
    const drawn = () => page.evaluate(async () => {
      const before = window.draws
      await new Promise(done => setTimeout(done, 400))
      return window.draws - before
    })
    const rested = () => page.waitForFunction(() => document.getElementById('stage').dataset.playing === 'false')
    await action.selectOption({ label:'Sit' })
    await active(true)
    await rested()
    const seated = await pixels()
    assert.ok(seated !== upright, 'the last pose stays')
    assert.equal(await drawn(), 0, 'nothing is drawn at rest')
    assert.ok(await page.isVisible('#stop'))
    await wakes(() => pan(page, view === 'phone'))
    await rested()
    assert.equal(await drawn(), 0, 'clothes rest again after a pan')
    await page.locator('#stage canvas').press('ArrowLeft')
    assert.ok(await page.evaluate(() => window.draws) > 0)
    assert.ok(await pixels() !== seated, 'the camera still turns')
    await page.click('#play') // Replay
    await active(true)
    await page.click('#stop')
    await active(false)
    await page.click('#reset')
    assert.ok(await pixels() === rest, 'Stop and reset return the first pose and camera')
    await action.selectOption({ label:'Idle' })
    assert.ok(await drawn() > 0, 'a loop plays on')
    await page.click('#stop')
    const canvas = page.locator('#stage canvas')
    await canvas.press('ArrowLeft')
    await active(false)
    await wakes(() => canvas.press('Space+ArrowRight'))
    await pick('Stemmed goblet')
    await active(false)
    await canvas.press('Space+ArrowRight')
    await active(false)
    step = 'share a model'
    await showBrowse()
    await checkSharing(browser, page, views[view], shoot, note)
    await checkChanges(browser, base, views[view], (at, name) => at.screenshot({ path: join(folder, view + '-' + name + '.png') }))
    await checkAccessible(browser, base, views[view], (at, name) => at.screenshot({ path: join(folder, view + '-' + name + '.png') }))
    if (process.argv[4] === '--sharing') {
      await photoSkin()
      assert.deepEqual(problems, [])
      console.log(view, 'sharing passed')
      return false
    }
    step = 'filtered library'
    await showBrowse()
    // On a phone this has to show the list by itself, although a model was open before.
    await page.locator('#search').waitFor()
    const listed = () => page.locator('#saved button:visible').allTextContents()
    const choose = name => page.locator('#category-chips').getByText(name, { exact: true }).click()
    const first = page.locator('#saved button').first()
    if (view === 'phone') {
      await page.setViewportSize({ width: 393, height: 659 })
      assert.ok((await first.boundingBox()).y <= 220)
      await choose('Characters')
      assert.ok((await first.boundingBox()).y <= 220)
      await page.click('#category-chips button:first-child')
      await page.setViewportSize(views.phone.viewport)
    }
    await choose('Characters')
    await page.click('#filters-open')
    await page.click('#filter-animated')
    await page.click('#filters-done')
    const animated = await listed()
    assert.ok(animated.includes('European hedgehog') && animated.includes('Grey shark'))
    assert.ok(!animated.includes('Shark skeleton'))
    await page.getByRole('button', { name: 'Remove Animated' }).click()
    assert.ok((await listed()).includes('Shark skeleton'))
    await page.click('#clear')
    await page.fill('#search', 'WALNUT')
    assert.equal((await listed())[0], 'Walnut clock')
    assert(await page.isVisible('#clear'))
    await shoot('search')
    await page.locator('#category-chips').getByText('Characters', { exact: true }).click()
    assert.deepEqual(await listed(), [])
    assert.match(await page.textContent('#matches'), /No models match/)
    await page.click('#widen')
    assert.equal((await listed())[0], 'Walnut clock', 'the words without the category')
    assert(await page.isHidden('#widen'))
    await page.fill('#search', 'lila stol')
    assert.equal(await page.textContent('#matches'), 'Nothing has “lila”. Showing 3 without.')
    await page.fill('#search', 'zzzz')
    assert.match(await page.textContent('#matches'), /No models match “zzzz”/)
    await page.click('#clear')
    assert.deepEqual(await allCards(), everything, 'clearing restores the order')
    assert(await page.isHidden('#clear'))
    await page.fill('#search', 'beagle')
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'search-clear')
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.id), 'open-sounds')
    await page.keyboard.press('Tab')
    assert.equal(await page.evaluate(() => document.activeElement.parentElement.id), 'category-chips')
    await pick('Beagle')
    await showBrowse()
    assert.deepEqual(await listed(), ['Beagle'])
    assert.equal(await page.textContent('#title'), 'Beagle')
    await page.fill('#search', '')
    await page.click('#filters-open')
    await page.locator('#tags').getByRole('button', { name: /^Walnut/ }).click()
    await page.locator('#tags').getByRole('button', { name: /^Seating/ }).click()
    assert.deepEqual(await listed(), ['Bar stool'])
    assert.match(await page.textContent('#sheet-count'), /1 of /)
    await shoot('tags')
    await page.keyboard.press('Escape')
    await page.waitForSelector('#filters-open:focus')
    assert.equal(await page.textContent('#filter-count'), '2')
    assert.equal(new URL(page.url()).searchParams.get('tags'), 'walnut,seating')
    await page.getByRole('button', { name: 'Remove Walnut' }).click()
    await page.click('#filters-open')
    await page.selectOption('#sort', 'name')
    await page.click('#filters-done')
    const seats = ['Armchair', 'Bar stool', 'Shell desk chair', 'Sofa with a chaise', 'Tufted banquette']
    assert.deepEqual(await listed(), seats)
    const sorted = value => page.waitForFunction(value => document.getElementById('sort').value === value && document.getElementById('stage').ariaBusy === 'false', value)
    await page.goBack()
    await sorted('best')
    await showBrowse()
    await page.goForward()
    await sorted('name')
    await showBrowse()
    assert.deepEqual(await listed(), seats, 'forward restores the view')
    await page.click('#clear')
    assert.equal(await page.inputValue('#sort'), 'best')
    assert.equal(new URL(page.url()).search, '')
    assert.deepEqual(await allCards(), everything)
    await choose('Kitchen')
    await choose('Coffee equipment')
    const coffee = await listed()
    await page.goto(base + '/?category=Kitchen&section=Coffee+equipment#library')
    await page.locator('#saved button').first().waitFor()
    await showBrowse()
    assert.deepEqual(await listed(), coffee, 'old category and section query restores the selection')
    const grinder = catalog.saved.find(entry => entry.kind === 'grinder')
    const item = page.getByRole('button', { name: grinder.name, exact: true })
    await item.focus()
    await page.keyboard.press('Enter')
    await page.waitForFunction(expected => document.getElementById('title').textContent === expected && !document.getElementById('download').disabled, grinder.name)
    assert.equal(await page.locator('#title').textContent(), grinder.name)
    for (const selector of ['#download', view === 'phone' ? '#customize' : 'footer']) {
      assert(await page.locator(selector).evaluate(el => el.getBoundingClientRect().bottom <= innerHeight + 1))
    }
    const [file] = await Promise.all([page.waitForEvent('download'), page.click('#download')])
    assert.deepEqual(readFileSync(await file.path()), readFileSync(join(root, grinder.path)))
    await shape(grinder)
    await showBrowse()
    assert.deepEqual(await listed(), coffee, 'the filters stay')
    assert.equal(await item.getAttribute('aria-pressed'), 'true')
    await page.click('#category-chips button:first-child')
    lap('library')
    for (const [i, { name }] of ordered.entries()) {
      step = 'saved ' + name
      await showBrowse()
      const slot = i % DEFAULT_PAGE_SIZE
      if (i && !slot) await page.click('#page-next')
      const card = page.locator('#saved button').nth(slot)
      assert.equal(await card.textContent(), name)
      await card.click()
      await page.waitForFunction(expected => document.getElementById('title').textContent === expected && !document.getElementById('download').disabled, name)
      assert.equal(await page.locator('#title').textContent(), name)
      await visible(ordered[i].kind === 'bell')
      await download()
    }
    await shoot('library')
    lap('saved models')
    return true
  }

  step = 'library'
  for (const path of ['studio.js', 'studio-light.js', 'framing.js', 'library.js', 'search.js', 'swedish.js', 'site/playback.js', 'src/cloth.js', 'src/strands.js', 'catalog.json', 'tools/share.js']) assert.deepEqual(Buffer.from(await (await fetch(base + '/' + path)).arrayBuffer()), readFileSync(join(root, 'dist', path)))
  if (part.library && !await library()) return
  if (!part.library) {
    await page.goto(base)
    await page.locator('#saved button').first().waitFor()
  }

  step = 'tools'
  const offered = Object.keys(catalog.recipes)
  await openKind(page, offered[0])
  const set = (name, value) => page.locator('#option-' + name).evaluate((e, value) => {
    const target = e.tagName === 'SELECT' && /^#[0-9a-f]{6}$/i.test(value) ? document.getElementById(e.id + '-picker') : e
    target.value = value
    target.dispatchEvent(new Event('input', { bubbles: true }))
    target.dispatchEvent(new Event('change', { bubbles: true }))
  }, String(value))
  // The slider moves at once, and the model follows when it is let go or has rested.
  async function slide() {
    step = 'drag a slider'
    await openKind(page, 'mug')
    const slider = page.locator('#option-height'), recipe = () => page.locator('#recipe').textContent()
    await slider.scrollIntoViewIfNeeded()
    const { x, y, width, height } = await slider.boundingBox(), said = page.locator('label[for="option-height"] output')
    const session = view === 'phone' && await page.context().newCDPSession(page)
    const press = (type, share) => session
      ? session.send('Input.dispatchTouchEvent', { type: 'touch' + type, touchPoints: type === 'End' ? [] : [{ x: x + share * width, y: y + height / 2 }] })
      : type === 'End' ? page.mouse.up() : page.mouse.move(x + share * width, y + height / 2).then(() => type === 'Start' && page.mouse.down())
    // Every model that the page builds from now on: its size, where the slider stood, and how long it had rested or that it
    // was let go. A busy computer can pause between two moves, and then the page rightly builds in the middle of a drag.
    await page.evaluate(() => {
      const slider = document.getElementById('option-height'), recipe = document.getElementById('recipe')
      let moved = 0, free = false
      window.built = []
      slider.addEventListener('input', () => { moved = performance.now(); free = false }, true)
      slider.addEventListener('change', () => { free = true }, true)
      new MutationObserver(() => window.built.push({ size: JSON.parse(recipe.textContent).options.height * 1000, slider: Number(slider.value), rested: performance.now() - moved, free })).observe(recipe, { childList: true })
    })
    const builds = () => page.evaluate(() => window.built), built = async () => (await builds()).length, first = await recipe(), seen = new Set()
    const waited = async rest => { for (const b of await builds()) { assert.ok(Math.abs(b.size - b.slider) < 1e-6, 'the model follows the slider'); assert.ok(b.free || b.rested >= rest, `built ${b.rested} ms after a move`) } }
    const follows = () => page.waitForFunction(() => Math.abs(JSON.parse(document.getElementById('recipe').textContent).options.height * 1000 - document.getElementById('option-height').value) < 1e-6)
    await press('Start', .3)
    for (let i = 1; i < 9; i++) { await press('Move', .3 + .05 * i); seen.add(await said.textContent()) }
    assert.ok(seen.size > 4, 'the number follows the slider')
    await waited(690)
    await press('End')
    await follows()
    const second = await recipe(), shown = async text => assert.equal(JSON.parse(text).options.height * 1000, Number(await slider.inputValue()))
    assert.notEqual(second, first)
    await shown(second)
    await press('Start', .7)
    for (const share of [.6, .5, .4]) await press('Move', share)
    await follows()
    assert.ok((await builds()).some(b => !b.free), 'a slider that rests builds before it is let go')
    await waited(690)
    await shown(await recipe())
    await press('End')
    await slider.focus()
    const held = await built()
    for (let i = 0; i < 6; i++) await page.keyboard.down('ArrowRight')
    await page.keyboard.up('ArrowRight')
    await follows()
    const keyed = (await builds()).slice(held)
    assert.ok(keyed.length && keyed.every(b => b.rested >= 290), 'a held key builds when it rests')
    await shown(await recipe())
    await page.keyboard.press('ArrowRight')
    const { bytes } = await download()
    assert.ok(bytes.length, 'a download has the size that the slider shows')
    await shown(await recipe())
    await session?.detach?.()
    await page.evaluate(() => { window.built = [] })
  }
  await slide()
  // The controls that a person uses: colours, buttons, switches, one group at a time, a search and a way back.
  async function controls() {
    step = 'settings'
    const options = () => page.locator('#recipe').textContent().then(text => JSON.parse(text).options)
    const row = key => page.locator(`.setting[data-key="${key}"]`), tab = name => page.locator('#setting-tabs').getByRole('button', { name, exact: true }).click()
    const shown = () => page.evaluate(() => [...document.querySelectorAll('.setting')].filter(e => e.checkVisibility()).map(e => e.dataset.key))
    for (const kind of ['clock', 'human']) {
      await openKind(page, kind)
      await visible()
      const grey = await page.evaluate(() => [...document.querySelectorAll('.setting :is(input, select, textarea)')].filter(e => e.checkVisibility() && e.disabled).map(e => e.id || e.value))
      assert.deepEqual(grey, [], 'no setting is shown that does nothing')
      assert(await page.isHidden('#reset-params'), 'nothing to undo in a new model')
      const fits = await page.evaluate(() => [...document.querySelectorAll('.setting')].filter(e => e.checkVisibility() && e.scrollWidth > e.clientWidth + 1).map(e => e.dataset.key))
      assert.deepEqual(fits, [], 'the settings fit in width')
    }
    assert((await shown()).length <= 60)
    const first = await options()
    await tab('Clothes')
    assert(!(await shown()).includes('skin'), 'one group at a time')
    await row('shirt').getByRole('radio', { name: 'Navy', exact: true }).check({ force: true })
    assert.equal((await options()).shirt, 'navy')
    await row('jacket').getByRole('radio', { name: 'Blazer' }).check({ force: true })
    assert.equal((await options()).jacket, 'blazer')
    assert((await shown()).includes('jacketColour'), 'a jacket has a colour')
    await shoot('settings-clothes')
    await row('shirt').getByRole('button', { name: 'Undo shirt colour' }).click()
    assert.equal((await options()).shirt, first.shirt)
    await page.fill('#setting-search', 'glasses')
    assert((await shown()).includes('glasses'), 'a search looks in every group')
    assert(!(await shown()).includes('jacket'))
    await shoot('settings-search')
    await page.fill('#setting-search', '')
    await page.click('#reset-params')
    assert.deepEqual(await options(), first, 'undo all')
    await openKind(page, 'clock')
    await row('ticks').getByRole('switch').uncheck()
    assert.equal((await options()).ticks, 12)
  }
  await controls()
  // What an option depends on is a size, shown in millimetres, or a choice.
  // Sliders for sizes are in millimetres. Counts are shown as they are.
  const count = (kind, key) => catalog.recipes[kind].parameters[key].integer
  const metres = (kind, key, text) => text === '' || isNaN(text) ? text : text / (count(kind, key) ? 1 : 1000), shown = (kind, key, value) => typeof value === 'number' && !count(kind, key) ? value * 1000 : value
  const tried = offered.filter(part.takes)
  for (const kind of tried) {
    step = kind
    await openKind(page, kind)
    await visible()
    const file = await download()
    await shoot(kind)
    // One small, one large and one without segments.
    if (['jigger', 'gramophone', 'clock'].includes(kind)) await segmentAdvice(kind, file)
    for (const [key, p] of Object.entries(catalog.recipes[kind].parameters)) {
      if (!part.changes(kind, key)) continue
      const control = page.locator('#option-' + key)
      step = `${kind} ${key}`
      if (!await control.count()) { note('no control'); continue }
      const start = await control.inputValue(), before = {}
      // An option without anything to do is not shown.
      const needs = Object.entries(p.when ?? {}), idle = await Promise.all(needs.map(([other]) => page.locator('#option-' + other).inputValue()))
      for (const [other, choices] of needs) {
        const off = catalog.recipes[kind].parameters[other].enum.find(value => !choices.includes(value))
        await set(other, off)
      }
      const row = page.locator(`.setting[data-key="${key}"]`), hidden = () => row.evaluate(e => e.hidden)
      if (needs.length && !(await control.isDisabled() && await hidden())) note('can be moved without effect')
      for (const [other, choices] of needs) await set(other, choices[0])
      if (await control.isDisabled() || await hidden()) note('cannot be moved')
      for (const other of Object.keys({ ...p.minWith, ...p.maxWith })) before[other] = metres(kind, other, await page.locator('#option-' + other).inputValue())
      const values = p.type === 'colour' ? choicesOf(p).map(colour => [colour]) : p.samples?.map(text => [text]) ?? await control.evaluate(e => e.tagName === 'SELECT' ? [...e.options].map(o => [o.value]) : [[e.min, 'minWith'], [e.max, 'maxWith']])
      for (const [value, extra] of [...values, [start, 'start']]) {
        step = `${kind} ${key}=${value}`
        // Sizes that depend on each other pass through states that do not fit, so set the value last.
        for (const [other, size] of Object.entries(extra === 'start' ? before : p[extra] ?? {})) await set(other, shown(kind, other, size))
        await set(key, value)
        if (extra === 'start') for (const [other, size] of Object.entries(before)) await set(other, shown(kind, other, size))
        const status = await page.locator('#status').textContent()
        if (!status.startsWith('Drag to turn')) note('the studio says "' + status + '"')
        const used = JSON.parse(await page.locator('#recipe').textContent()).options[key]
        const now = typeof used === 'number' && !p.integer && !p.enum ? used * 1000 : used
        if (typeof used === 'number' ? Math.abs(now - value) > 1e-6 : now !== value) note('the recipe says ' + used)
        await visible()
      }
      for (const [i, [other]] of needs.entries()) await set(other, idle[i])
    }
    const person = kind === 'human' || kind === 'child'
    if (person && part.rest) {
      for (const close of [true, false]) {
        await tool(page, '#face')
        assert.equal(await page.getAttribute('#face', 'aria-pressed'), String(close))
      }
      for (const meshes of ['parts', 'merged']) {
        step = 'face view of ' + meshes
        const merged = meshes === 'merged'
        if (merged) { await set('detail', 'low'); await set('meshes', meshes) }
        const whole = await look()
        await tool(page, '#face')
        const near = await look()
        if (!(near.share > whole.share * 1.5)) note(`the face does not fill the view (${near.share.toFixed(3)} against ${whole.share.toFixed(3)})`)
        await shoot(kind === 'human' ? (merged ? 'face-merged' : 'face') : (merged ? 'child-face-merged' : 'child-face'))
        await page.click('#reset')
        if (merged) { await set('meshes', 'parts'); await set('detail', 'high') }
      }
      if (kind === 'human') {
        step = 'random skin'
        const seed = () => page.locator('#recipe').textContent().then(text => JSON.parse(text).options.seed), first = await seed()
        await page.click('#random-skin')
        if (await seed() === first) note('the seed did not change')
        await visible()
        await photoSkin()
      }
    } else if (!person && await page.locator('#face:not([hidden])').count()) note('a face button without a face')
    step = kind + ' buttons'
    for (const problem of await covered(page, view === 'phone' ? [[320, 568], [393, 659]] : [[768, 900], [1040, 900], [1440, 900]])) note(problem)
    step = kind + ' after all controls'
    await download()
    lap(kind)
  }
  await finish((part.library ? catalog.saved.length + ' saved models and ' : '') + tried.length + ' recipes')
}

await preview(names, check)

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { inspect } from './glb.js'
import { findCard } from './library-pages.js'
import { listen, openKind, covered, tool } from './preview.js'

const recipe = page => page.locator('#recipe').textContent().then(JSON.parse)
async function exported(page) {
  // Export the scene as displayed, before Edit can regenerate it.
  const [file] = await Promise.all([page.waitForEvent('download'), page.evaluate(() => document.getElementById('download').click())])
  const data = readFileSync(await file.path())
  assert.deepEqual((await inspect(data)).problems, [])
  return data
}
// GLTFExporter finishes encoding textures asynchronously. Compare each
// image in material order, even when it occupies a different buffer view.
function contents(glb) {
  const end = 20 + glb.readUInt32LE(12)
  const json = JSON.parse(glb.toString('utf8', 20, end))
  const bin = glb.subarray(end + 8)
  const views = json.bufferViews
  assert.deepEqual((json.images ?? []).map(i => i.bufferView).sort((a,b) => a-b), (json.images ?? []).map((_, i) => views.length - json.images.length + i))
  const images = (json.images ?? []).map(image => {
    const { byteOffset, byteLength } = views[image.bufferView]
    delete image.bufferView
    return bin.subarray(byteOffset, byteOffset + byteLength)
  })
  const geometry = bin.subarray(0, views[views.length - images.length]?.byteOffset)
  json.bufferViews = views.slice(0, views.length - images.length)
  return { json, geometry, images }
}

async function drag(page, key, ...values) {
  // Check before releasing in the same task so the rest timer cannot fire between assertions.
  const pending = await page.locator('#option-' + key).evaluate((input, values) => {
    const status = document.getElementById('status')
    const before = [location.href, status.textContent]
    for (const mm of values) {
      input.value = mm
      input.dispatchEvent(new Event('input'))
    }
    const during = [location.href, status.textContent]
    input.dispatchEvent(new Event('change'))
    return { before, during }
  }, values)
  assert.deepEqual(pending.during, pending.before, key + ' changed the link or status before release')
}

async function copy(page) {
  await page.bringToFront()
  await tool(page, '#share')
  await page.getByText('Link copied', { exact: true }).waitFor()
  const url = await page.evaluate(() => navigator.clipboard.readText())
  assert.equal(url, page.url())
  return { url, settings: await recipe(page), glb: await exported(page) }
}

export async function checkSharing(browser, page, viewport, shoot, note) {
  // Use fresh storage, including a separate history, for each recipient.
  async function open(sent, name) {
    const recipient = await browser.newPage({ ...viewport, permissions: ['clipboard-read','clipboard-write'] })
    listen(recipient, note)
    const assets = []
    recipient.on('request', request => { if (new URL(request.url()).pathname.endsWith('.glb')) assets.push(request.url()) })
    // Hold each cold-start dependency until we have inspected the pending UI.
    const steps = name === 'saved' ? 3 : 2
    let checked = 0
    await recipient.route(url => /\/(studio\.js|catalog\.json|[^/]+\.glb)$/.test(url.pathname), async route => {
      try {
        await recipient.locator('#stage[aria-busy=true] #loading[role=status]').waitFor({ timeout: 5000 })
        assert.equal(await recipient.locator('#stage canvas:visible,.caption:visible,#reset:visible,#more:visible,#share:visible,#edit:visible,#animations:visible,aside:visible').count(), 0)
        checked++
      } catch (error) { note(String(error)) }
      await route.continue()
    }, { times: steps })
    await recipient.goto(sent.url)
    await recipient.locator('#edit:enabled').waitFor()
    assert.equal(checked, steps)
    assert(await recipient.locator('#loading').isHidden())
    assert.equal(await recipient.locator('aside').isVisible(), false)
    assert.deepEqual(await recipe(recipient), sent.settings)
    assert.equal(assets.length, name === 'saved' ? 1 : 0)
    assert.deepEqual(contents(await exported(recipient)), contents(sent.glb), name + ' GLB changed')
    assert.equal(await recipient.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
    await shoot(name, recipient)
    return recipient
  }
  await page.context().grantPermissions(['clipboard-read','clipboard-write'])
  await (await findCard(page, 'Walnut clock')).click()
  await page.waitForFunction(() => document.getElementById('title').textContent === 'Walnut clock' && !document.getElementById('share').disabled)
  const original = await copy(page)
  const editor = await open(original, 'saved')
  await editor.click('#edit')
  assert.deepEqual(await recipe(editor), original.settings)
  const entries = await editor.evaluate(() => history.length)
  await editor.uncheck('#second-hand')
  await drag(editor, 'diameter', 402, 299, 251)
  assert.equal(await editor.evaluate(() => history.length), entries)
  assert.equal(await editor.locator('#option-depth').getAttribute('max'), '125')
  const changed = await copy(editor)
  assert.equal(changed.settings.options.diameter, .251)
  assert.equal(changed.settings.options.second, null)
  assert.notEqual(changed.url, original.url)
  assert(!changed.glb.equals(original.glb))
  await shoot('edited', editor)
  await editor.goBack()
  await editor.locator('#edit:enabled').waitFor()
  assert.equal(editor.url(), original.url)
  assert((await exported(editor)).equals(original.glb))
  await editor.goForward()
  await editor.locator('#option-diameter').waitFor()
  assert.equal(editor.url(), changed.url)
  await editor.reload()
  await editor.locator('#edit:enabled').waitFor()
  assert.deepEqual(await recipe(editor), changed.settings)
  await editor.click('#edit')
  await editor.goBack()
  await editor.locator('#edit:enabled').waitFor()
  assert.equal(editor.url(), changed.url)
  await editor.close()
  const next = await open(changed, 'received')
  await next.click('#edit')
  assert.equal(await next.inputValue('#option-diameter'), '251')
  assert.equal(await next.isChecked('#second-hand'), false)
  await openKind(next, 'mug')
  const valid = next.url()
  await drag(next, 'attachment', 120)
  assert.equal(next.url(), valid)
  assert.match(await next.locator('#status').textContent(), /rim/)
  await next.goto(original.url + 'x')
  await next.locator('#link-error').waitFor()
  assert.equal(await next.locator('#loading:visible,.caption:visible,#edit:visible').count(), 0)
  await shoot('invalid', next)
  await next.click('#link-error a')
  await next.waitForURL('**/#library')
  await next.close()

  await page.bringToFront()
  await openKind(page, 'espresso')
  const wide = page.url()
  await drag(page, 'width', 280)
  assert.notEqual(page.url(), wide)
  assert.equal(await page.inputValue('#option-groups'), '1')
  // Sharing during a demo must still reproduce the rest pose and recipe.
  const link = page.url()
  await page.selectOption('#animation', { label: 'Steam wands' })
  assert.equal(page.url(), link)
  const narrow = await open(await copy(page), 'narrow')
  assert.ok(await page.isHidden('#stop') && await narrow.isHidden('#stop'), 'a link opens at rest')
  for (const problem of await covered(narrow, [[320, 568], [768, 900], [1440, 900]])) assert.fail(problem)
  // At this width the shared viewer's header wraps to two lines.
  await narrow.setViewportSize({ width: 320, height: 698 })
  assert(await narrow.evaluate(() => {
    const icon = document.querySelector('header img')
    return icon.naturalWidth > 0 && icon.src === document.querySelector('link[rel=icon]').href &&
      document.documentElement.scrollHeight <= innerHeight && document.documentElement.scrollWidth <= innerWidth
  }), 'the project icon and playback controls fit in the shared viewer')
  await narrow.selectOption('#animation', { label: 'Portafilters' })
  assert.equal(await narrow.getAttribute('#stage', 'data-playing'), 'true')
  await narrow.click('#edit')
  assert.ok(await narrow.isHidden('#stop'))
  assert.equal(await narrow.inputValue('#option-width'), '280')
  assert.equal(await narrow.inputValue('#option-groups'), '1')
  assert(await narrow.locator('#option-groups option[value="2"]').isDisabled())
  await narrow.close()
  await page.bringToFront()
  await openKind(page, 'winter')
  await page.selectOption('#option-piece', 'tree')
  await page.locator('.setting[data-key=lights]').getByRole('radio', { name: 'Off' }).check({ force: true })
  const winter = await open(await copy(page), 'winter')
  await winter.close()
  await page.bringToFront()
  await openKind(page, 'human')
  const tab = name => page.locator('#setting-tabs').getByRole('button', { name, exact: true }).click()
  await tab('Shoes')
  await page.selectOption('#option-shoeStyle', 'trainers')
  await page.selectOption('#option-shoeEU', '42')
  assert(await page.isDisabled('#option-shoeSize'))
  await tab('Body')
  await page.click('#random-skin')
  const human = await copy(page)
  assert(Number.isInteger(human.settings.options.seed))
  const reader = await open(human, 'seeded')
  await reader.click('#edit')
  assert.equal(await reader.inputValue('#option-shoeEU'), '42')
  assert.equal(await reader.inputValue('#option-seed'), String(human.settings.options.seed))
  await reader.close()
  await page.bringToFront()
}

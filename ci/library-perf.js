// node ci/library-perf.js [evidence-dir]
// Verifies lazy GLB loading (0 .glb requests on browse/search), thumbnail fallback,
// rapid-switch cancellation, error/retry recovery, WebGL context loss/restore,
// visibility pause, 50-switch memory stability, and a synthetic 1,000-model benchmark.
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_PAGE_SIZE } from '../site/library.js'
import { catalog } from './cases.js'
import { listen, preview } from './preview.js'

const evidenceDir = process.argv[2] ? process.argv[2] : null
if (evidenceDir) mkdirSync(evidenceDir, { recursive: true })

async function run(browser, base) {
  const report = { chromium: browser.version() }

  // 1. Browse, search, filter, zero-GLB assertion, lazy thumbnails, after screenshots.
  for (const [view, opts] of [
    ['desktop', { viewport: { width: 1280, height: 800 } }],
    ['phone', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]
  ]) {
    const context = await browser.newContext(opts)
    const page = await context.newPage()
    const problems = []
    listen(page, msg => problems.push(msg))

    let reqs = 0, glbReqs = 0, thumbReqs = 0, bytes = 0, glbBytes = 0, thumbBytes = 0
    page.on('response', async res => {
      reqs++
      const url = new URL(res.url())
      let len = Number(res.headers()['content-length'] || 0)
      if (!len) { try { len = (await res.body()).length } catch {} }
      bytes += len
      if (url.pathname.endsWith('.glb')) { glbReqs++; glbBytes += len }
      if (url.pathname.endsWith('.webp')) { thumbReqs++; thumbBytes += len }
    })

    const t0 = performance.now()
    await page.goto(base)
    await page.locator('#saved button').first().waitFor()
    await page.waitForFunction(() => document.getElementById('stage').getAttribute('aria-busy') === 'false')
    const browseMs = Math.round(performance.now() - t0)

    // Wait briefly for visible lazy thumbnails to settle.
    await page.waitForTimeout(300)
    assert.equal(glbReqs, 0, `${view}: initial library browse must make 0 .glb requests`)
    assert.ok(thumbReqs > 0 && thumbReqs < catalog.saved.length, `${view}: expected lazy subset of thumbnails, got ${thumbReqs}/${catalog.saved.length}`)
    const browseReqs = reqs, browseBytes = bytes, browseThumbReqs = thumbReqs, browseThumbBytes = thumbBytes

    if (evidenceDir) {
      await page.screenshot({ path: join(evidenceDir, `after-browse-${view}.png`) })
    }

    // Search, Clear filters and category filter must still make 0 .glb requests.
    await page.fill('#search', 'WALNUT')
    assert.equal(await page.locator('#saved button').first().textContent(), 'Walnut clock')
    assert.ok(await page.locator('#clear').isVisible())
    await page.locator('#category-chips').getByText('Characters', { exact: true }).click()
    assert.equal(await page.locator('#saved button').count(), 0)
    assert.match(await page.textContent('#matches'), /No models match/)
    await page.click('#clear')
    assert.ok(await page.locator('#clear').isHidden())
    assert.equal(glbReqs, 0, `${view}: filtering/searching/clearing must make 0 .glb requests`)

    // Select a single model -> exactly 1 .glb request.
    const tSel = performance.now()
    await page.getByRole('button', { name: 'Brass clock', exact: true }).click()
    await page.waitForFunction(() => document.getElementById('title').textContent === 'Brass clock' && !document.getElementById('download').disabled)
    const selectMs = Math.round(performance.now() - tSel)
    assert.equal(glbReqs, 1, `${view}: selecting 1 model must fetch exactly 1 .glb`)

    if (evidenceDir) {
      await page.screenshot({ path: join(evidenceDir, `after-selected-${view}.png`) })
    }

    report[view] = { browseMs, browseReqs, browseBytes, browseThumbReqs, browseThumbBytes, selectMs, reqs, glbReqs, bytes, glbBytes }
    assert.deepEqual(problems, [])
    await context.close()
  }

  // 2. Rapid switching, failed load + Retry, missing thumbnail fallback, WebGL context loss/restore.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const pageErrors = []
    page.on('pageerror', e => pageErrors.push(String(e)))

    // Without history the cards come in catalog order, with the walnut clock second.
    await page.route('**/changelog.json*', route => route.fulfill({ json: [] }))
    // Break one thumbnail to verify clean SVG fallback without broken image.
    let failWalnutGlb = true
    await page.route('**/thumbnails/walnut.webp*', route => route.fulfill({ status: 404 }))
    await page.route('**/examples/walnut.glb*', route => {
      if (failWalnutGlb) return route.abort('failed')
      return route.continue()
    })
    // Slow down first GLB so rapid switching cancels/ignores it.
    let holdClock
    await page.route('**/examples/clock.glb*', async route => {
      if (holdClock) await holdClock
      return route.continue()
    })

    await page.goto(base)
    await page.locator('#saved button').first().waitFor()
    await page.waitForSelector('#saved button:nth-child(2) svg.thumb-fallback')

    // Rapid switch: click Brass clock (held), immediately click Beagle.
    let releaseClock
    holdClock = new Promise(r => { releaseClock = r })
    await page.getByRole('button', { name: 'Brass clock', exact: true }).click()
    await page.click('#back-to-library')
    await page.getByRole('button', { name: 'Beagle', exact: true }).click()
    await page.waitForFunction(() => document.getElementById('title').textContent === 'Beagle' && !document.getElementById('download').disabled)
    releaseClock()
    holdClock = null
    await page.waitForTimeout(150)
    assert.equal(await page.locator('#title').textContent(), 'Beagle', 'stale selection must not overwrite latest selection')

    // A failed load says so and offers Retry, with the way back at hand.
    await page.click('#back-to-library')
    await page.getByRole('button', { name: 'Walnut clock', exact: true }).click()
    await page.locator('#load-error').waitFor({ state: 'visible' })
    await page.click('#back-to-library', { trial: true })
    failWalnutGlb = false
    await page.click('#retry-load')
    await page.waitForFunction(() => document.getElementById('title').textContent === 'Walnut clock' && !document.getElementById('download').disabled)
    assert.ok(await page.locator('#load-error').isHidden())

    // WebGL context loss shows #unavailable and context restore recovers.
    await page.evaluate(() => {
      const c = document.querySelector('#stage canvas')
      c.dispatchEvent(new Event('webglcontextlost', { cancelable: true }))
    })
    assert.ok(await page.locator('#unavailable').isVisible(), 'webglcontextlost must show fallback')
    await page.evaluate(() => {
      const c = document.querySelector('#stage canvas')
      c.dispatchEvent(new Event('webglcontextrestored'))
    })
    assert.ok(await page.locator('#unavailable').isHidden(), 'webglcontextrestored must recover')

    // Visibility pause: hiding the tab pauses WebGL drawing during playback.
    await page.click('#play')
    assert.equal(await page.getAttribute('#stage', 'data-playing'), 'true')
    await page.evaluate(() => {
      const gl = document.querySelector('#stage canvas').getContext('webgl2')
      window.__draws = 0
      for (const fn of ['drawElements', 'drawArrays']) {
        const orig = gl[fn]
        gl[fn] = function (...a) { window.__draws++; return orig.apply(this, a) }
      }
      Object.defineProperty(document, 'hidden', { value: true, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.waitForTimeout(250)
    const hiddenDraws = await page.evaluate(() => window.__draws)
    assert.equal(hiddenDraws, 0, 'hidden tab must not draw WebGL frames')
    await page.evaluate(() => {
      Object.defineProperty(document, 'hidden', { value: false, configurable: true })
      document.dispatchEvent(new Event('visibilitychange'))
    })
    await page.click('#stop')
    assert.deepEqual(pageErrors, [])
    await context.close()
  }

  // 3. 50+ model switches memory stability check.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const cdp = await context.newCDPSession(page)
    await cdp.send('Performance.enable')
    // select() finds the page of a model by its place in the catalog.
    await page.route('**/changelog.json*', route => route.fulfill({ json: [] }))
    await page.goto(base)
    await page.locator('#saved button').first().waitFor()

    const names = ['Brass clock', 'Walnut clock', 'Stemmed goblet', 'Coffee mug', 'Cocktail shaker', 'Reception bell', 'Teaspoon', 'Beer bottle', 'Wet coaster', 'Coffee bean']
    const heapMb = async () => {
      await cdp.send('HeapProfiler.collectGarbage')
      const { metrics } = await cdp.send('Performance.getMetrics')
      const used = metrics.find(m => m.name === 'JSHeapUsedSize')?.value ?? 0
      return Number((used / (1024 * 1024)).toFixed(2))
    }

    let current = 0
    async function select(name) {
      const index = catalog.saved.findIndex(entry => entry.name === name)
      assert.ok(index >= 0, name)
      const target = Math.floor(index / DEFAULT_PAGE_SIZE)
      if (await page.isVisible('#back-to-library')) await page.click('#back-to-library')
      while (current !== target) {
        const forward = current < target
        await page.click(forward ? '#page-next' : '#page-prev')
        current += forward ? 1 : -1
      }
      await page.getByRole('button', { name, exact: true }).click()
      await page.waitForFunction(expected => document.getElementById('title').textContent === expected && !document.getElementById('download').disabled, name)
    }

    // Warm up 5 switches so initial shaders/allocator settle.
    for (let i = 0; i < 5; i++) await select(names[i % names.length])
    const heapStart = await heapMb()
    for (let i = 0; i < 50; i++) await select(names[i % names.length])
    const heapEnd = await heapMb()
    const growthMb = Number((heapEnd - heapStart).toFixed(2))
    report.switches50 = { heapStartMb: heapStart, heapEndMb: heapEnd, growthMb }
    assert.ok(growthMb < 40, `Expected bounded heap growth across 50 switches, grew ${growthMb} MB (${heapStart} -> ${heapEnd})`)
    await context.close()
  }

  // 4. Synthetic 1,000-model catalog test in browser.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 800 } })
    const page = await context.newPage()
    const problems = []
    listen(page, msg => problems.push(msg))

    const syntheticCatalog = structuredClone(catalog)
    syntheticCatalog.saved = Array.from({ length: 1000 }, (_, i) => {
      const base = catalog.saved[i % catalog.saved.length]
      return {
        ...base,
        name: `${base.name} ${i + 1}`,
        thumbnail: 'thumbnails/' + base.path.split('/').pop().replace(/\.glb$/, '.webp')
      }
    })

    await page.route('**/catalog.json*', route => route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify(syntheticCatalog)
    }))

    let glbReqs = 0, thumbReqs = 0, totalBytes = 0
    page.on('response', async res => {
      const url = new URL(res.url())
      let len = Number(res.headers()['content-length'] || 0)
      if (!len) { try { len = (await res.body()).length } catch {} }
      totalBytes += len
      if (url.pathname.endsWith('.glb')) glbReqs++
      if (url.pathname.endsWith('.webp')) thumbReqs++
    })

    const t0 = performance.now()
    await page.goto(base)
    await page.locator('#saved button').first().waitFor()
    await page.waitForFunction(() => document.getElementById('stage').getAttribute('aria-busy') === 'false')
    const initMs = Math.round(performance.now() - t0)

    assert.equal(glbReqs, 0, '1,000-model browse must make 0 .glb requests')
    assert.equal(await page.locator('#saved button').count(), 100, 'pagination must cap rendered DOM nodes')
    assert.ok(await page.locator('#pagination').isVisible(), 'pagination must appear for 1,000 models')
    assert.equal(await page.locator('#page-info').textContent(), '1–100 of 1000')

    // Measure filtering latency in the browser.
    const filterMs = await page.evaluate(() => {
      const input = document.getElementById('search')
      const t = performance.now()
      input.value = 'clock'
      input.dispatchEvent(new Event('input', { bubbles: true }))
      return performance.now() - t
    })
    assert.ok(filterMs < 100, `1,000-model search filter took ${filterMs.toFixed(2)} ms (target < 100 ms)`)

    // Clear search and test pagination Next -> select model on page 2.
    await page.fill('#search', '')
    await page.click('#page-next')
    assert.equal(await page.locator('#page-info').textContent(), '101–200 of 1000')
    const tSel = performance.now()
    await page.locator('#saved button').first().click()
    await page.waitForFunction(() => !document.getElementById('download').disabled)
    const selectMs = Math.round(performance.now() - tSel)
    assert.equal(glbReqs, 1, 'selecting from 1,000-model catalog must load only 1 .glb')

    report.synthetic1000 = {
      initMs,
      filterMs: Number(filterMs.toFixed(2)),
      selectMs,
      glbReqs,
      thumbReqs,
      totalBytes
    }
    assert.deepEqual(problems, [])
    await context.close()
  }

  console.log('LIBRARY_PERF_REPORT', JSON.stringify(report))
}

await preview(['perf'], run)

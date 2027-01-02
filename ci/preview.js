// Build the studio, serve it on PORT and hand a headless browser to the check.
import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { chromium } from 'playwright'

export const root = join(import.meta.dirname, '..')
/** Runs work(browser, address) for each name at once. Any failure fails the process. */
export async function preview(names, work) {
  const port = process.env.PORT ?? '4197'
  const server = spawn(process.execPath, ['tools/preview.js'], { cwd: root, env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'inherit'] })
  let browser
  try {
    await new Promise((resolve, reject) => {
      server.stdout.once('data', resolve)
      server.once('exit', code => reject(Error('Preview stopped with ' + code)))
    })
    browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
    const results = await Promise.allSettled(names.map(name => work(browser, 'http://127.0.0.1:' + port, name)))
    const failed = results.filter(r => r.status === 'rejected')
    for (const { reason } of failed) console.error(reason)
    process.exitCode = failed.length ? 1 : 0
  } finally {
    await browser?.close()
    server.kill()
  }
}
/** Collect everything the page complains about. */
export function listen(page, note) {
  page.on('pageerror', error => note(String(error)))
  page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning' && !/GPU stall|GL Driver Message/.test(m.text())) note(m.text()) })
  page.on('response', r => { if (r.status() >= 400) note(r.status() + ' ' + r.url()) })
}

export async function revealNavigation(page) {
  const button = page.locator('#menu-button')
  if (await button.isVisible() && !await page.isVisible('#navigation:popover-open')) {
    await button.focus()
    await button.press('Enter')
  }
}

/** Open a kind of model as it is before anything is chosen. */
export async function openKind(page, kind) {
  await page.evaluate(kind => { location.hash = 'tools=' + kind }, kind)
  await page.waitForFunction(() => !location.hash.startsWith('#tools=') && !document.getElementById('download').disabled)
}

/** Press one of the tools above the model. In a narrow view some of them are in the menu More. */
export async function tool(page, button) {
  if (!await page.isVisible(button)) await page.click('#more')
  await page.click(button)
}

/** What covers the model or another button, at the sizes of a phone, a tablet and a computer. */
export async function covered(page, sizes) {
  const found = [], previous = page.viewportSize()
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height })
    found.push(...await page.evaluate(() => {
      const box = node => node.getBoundingClientRect(), id = node => '#' + (node.id || node.textContent)
      const over = (a, b) => a.left < b.right - .5 && b.left < a.right - .5 && a.top < b.bottom - .5 && b.top < a.bottom - .5
      const scroller = document.getElementById('part-buttons')
      // The parts are in a row that scrolls, so those that are out of it are not seen.
      const buttons = [...document.querySelectorAll('#stage button, #stage select')].filter(node => node.checkVisibility() && (!scroller.contains(node) || over(box(node), box(scroller))))
      const clip = node => { const { left, right, top, bottom } = box(node), row = scroller.contains(node) ? box(scroller) : null; return row ? { left: Math.max(left, row.left), right: Math.min(right, row.right), top, bottom } : { left, right, top, bottom } }
      const canvas = box(document.querySelector('#stage canvas')), problems = []
      buttons.forEach((a, i) => {
        if (over(clip(a), canvas)) problems.push(id(a) + ' is on the model')
        if (clip(a).left < 0 || clip(a).right > innerWidth + .5) problems.push(id(a) + ' is outside the screen')
        for (const b of buttons.slice(i + 1)) if (over(clip(a), clip(b))) problems.push(id(a) + ' is on ' + id(b))
      })
      if (innerWidth <= 740 && canvas.height < .4 * innerHeight - 1) problems.push('the model has only ' + Math.round(canvas.height) + ' px')
      return problems.map(problem => innerWidth + ' px: ' + problem)
    }))
  }
  await page.setViewportSize(previous)
  return found
}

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
    browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] })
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

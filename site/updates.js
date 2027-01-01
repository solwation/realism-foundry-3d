import { readModel } from './tools/share.js'
import { t } from './site/words.js'

const { build, built } = document.documentElement.dataset
const $ = id => document.getElementById(id)
export const asset = (file, id = build) => file + '?v=' + id

// Only an update carries the editor and camera across a reload. A manual
// refresh of a model URL still opens the clean viewer. Consume this once.
export function resume() {
  const state = history.state?.update
  if (!state) {
    if (history.state?.page) history.replaceState(null, '')
    return
  }
  const url = new URL(location.href)
  url.searchParams.delete('studioBuild')
  history.replaceState({ page: state.page }, '', url)
  return state
}

async function fresh(path) {
  const response = await fetch(path, {
    cache: 'no-store', mode: 'same-origin', redirect: 'error', signal: AbortSignal.timeout(10000)
  })
  if (!response.ok) throw Error('Update unavailable')
  return response
}

function confirmUpdate() {
  if (document.hidden) {
    document.addEventListener('visibilitychange', confirmUpdate, { once: true })
    return
  }
  $('updated').textContent = t('The studio is updated')
  setTimeout(() => { $('updated').textContent = '' }, 6000)
}

/** How long a visible page is left alone before it updates by itself, and how long a hidden one (ms). */
const IDLE = 300000, AWAY = 120000

/** `blocked` tells what an update would lose: a text for the prompt, or true. */
export function watchUpdates(state, blocked, snapshot) {
  const prompt = $('update'), message = $('update-message'), now = $('update-now')
  // An old HTML response must never start another reload for the same build.
  const attempted = state?.id
  if (attempted === build && $('link-error').hidden) confirmUpdate()
  let pending, later, checking, again, loading, warning, asked, last = Date.now()
  // When the user left the page, and when they came back to it after a while.
  let away = document.hidden ? last : null, back = null
  const pointers = new Set()
  function activity() {
    // Waking a computer or its screen does not always hide the page first.
    if (!pending && !document.hidden && Date.now() - last >= IDLE) returned()
    last = Date.now()
    warning = null
  }
  function returned() {
    back = Date.now()
    check()
  }
  for (const event of ['pointermove', 'wheel', 'input', 'keydown', 'scroll', 'focus', 'visibilitychange']) {
    window.addEventListener(event, activity, { capture: true, passive: true })
  }
  window.addEventListener('pointerdown', e => {
    if (!prompt.contains(e.target)) pointers.add(e.pointerId)
    activity()
  }, true)
  for (const event of ['pointerup', 'pointercancel']) {
    window.addEventListener(event, e => { pointers.delete(e.pointerId); activity() }, true)
  }
  // Whoever has started to do something is not interrupted. Moving the pointer on the way in does not count.
  for (const event of ['pointerdown', 'wheel', 'input', 'keydown']) window.addEventListener(event, () => { back = null }, { capture: true, passive: true })

  // What keeps the page from updating by itself. It never holds back the button.
  const busy = () => pointers.size > 0 || blocked()

  async function check() {
    // A request from before the page went to sleep may still be waiting. Ask again when it has given up.
    if (checking) again = true
    if (checking || loading || !navigator.onLine) return
    checking = true
    again = false
    try {
      const { id, built: time } = await (await fresh('./build.json?check=' + Date.now())).json()
      if (typeof id !== 'string' || !/^[a-f0-9]{24}$/.test(id) || !Number.isSafeInteger(time)) return
      if (id !== pending) warning = null
      if (id === build || id === attempted || time <= Number(built)) {
        pending = null
        prompt.hidden = true
      } else {
        pending = id
        tick()
      }
    } catch { /* An offline tab keeps working. Retry on the next check. */ }
    finally { checking = false }
    if (again) check()
  }

  async function refresh(explicit) {
    if (explicit && pending) {
      asked = true
      message.textContent = t('Updating the studio…')
    }
    if (!pending || loading || (!asked && busy())) return
    loading = true
    const id = pending, started = last, arrived = back, url = new URL(location.href)
    url.searchParams.set('studioBuild', id)
    try {
      // Pages may still be serving an earlier document or catalogue.
      const html = await (await fresh(url)).text()
      if (!html.includes('data-build="' + id + '"')) throw Error('Stale page')
      const catalog = await (await fresh(asset('./catalog.json', id))).json()
      if (!asked && (busy() || (arrived ? back !== arrived : last !== started))) return
      const view = snapshot()
      url.hash = view.hash
      // By itself the page never gives up a model that the new version cannot open.
      if (!asked && url.hash.startsWith('#model=')) readModel(catalog, url.hash)
      history.replaceState({ update: { ...view, id } }, '', url)
      pending = null
      location.reload()
    } catch {
      activity()
      pending = null
      prompt.hidden = true
      if (asked) {
        $('updated').textContent = t('Could not update. Try again later.')
        setTimeout(() => { $('updated').textContent = '' }, 6000)
      }
    } finally { loading = asked = false }
  }

  function tick() {
    if (!pending || loading) return
    const wait = busy()
    if (back && !wait && Date.now() - back < 15000) return refresh(false)
    const idle = Date.now() - last >= (document.hidden ? AWAY : IDLE)
    if (!idle || wait) warning = null
    else if (document.hidden || (warning && Date.now() >= warning)) return refresh(false)
    else warning ??= Date.now() + 15000
    if (pointers.size) return
    prompt.hidden = document.hidden || (later === pending && !warning)
    const text = warning ? t('Updating soon. Move the mouse or press a key to wait.') :
      typeof wait === 'string' ? t('New version. {0}', wait) : t('A new version of the studio')
    if (message.textContent !== text) message.textContent = text
  }

  now.onclick = () => refresh(true)
  $('update-later').onclick = () => { later = pending; activity(); tick() }
  window.addEventListener('online', check)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      // A touch that leaves the page may never be reported as lifted.
      pointers.clear()
      away = Date.now()
      back = null
    } else if (away && Date.now() - away >= AWAY) return returned()
    check()
  })
  setInterval(check, 120000)
  setInterval(tick, 1000)
}

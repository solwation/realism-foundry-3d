import { readModel } from './tools/share.js'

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
  $('updated').textContent = 'Studion är uppdaterad'
  setTimeout(() => { $('updated').textContent = '' }, 6000)
}

export function watchUpdates(state, blocked, snapshot) {
  const prompt = $('update'), message = $('update-message'), now = $('update-now')
  // An old HTML response must never start another reload for the same build.
  const attempted = state?.id
  if (attempted === build && !$('download').disabled) confirmUpdate()
  let pending, later, checking, loading, warning, last = Date.now()
  const pointers = new Set()
  function activity() {
    last = Date.now()
    warning = null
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

  function busy() {
    if (pointers.size || document.querySelector('dialog[open]')) return 'Avsluta det du gör först.'
    // An action that has played to its end still holds its pose, although nothing is drawn.
    if (!$('stop').disabled) return 'Pausa uppspelningen först.'
    if ($('stage').dataset.playing === 'true') return 'Vänta tills tyget stannat.'
    return blocked()
  }

  async function check() {
    if (checking || loading || !navigator.onLine) return
    checking = true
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
  }

  async function refresh(explicit) {
    if (!pending || loading || busy()) return
    loading = true
    const id = pending, started = last, url = new URL(location.href)
    url.searchParams.set('studioBuild', id)
    try {
      // Pages may still be serving an earlier document or catalogue.
      const html = await (await fresh(url)).text()
      if (!html.includes('data-build="' + id + '"')) throw Error('Stale page')
      const catalog = await (await fresh(asset('./catalog.json', id))).json()
      if (busy() || (!explicit && last !== started)) return
      const view = snapshot()
      url.hash = view.hash
      readModel(catalog, url.hash)
      history.replaceState({ update: { ...view, id } }, '', url)
      pending = null
      location.reload()
    } catch {
      activity()
      pending = null
      prompt.hidden = true
      if (explicit) {
        $('updated').textContent = 'Kunde inte uppdatera. Försök igen senare.'
        setTimeout(() => { $('updated').textContent = '' }, 6000)
      }
    } finally { loading = false }
  }

  function tick() {
    if (!pending || loading) return
    const reason = busy()
    const idle = Date.now() - last >= (document.hidden ? 120000 : 300000)
    if (!idle || reason) warning = null
    else if (document.hidden || (warning && Date.now() >= warning)) return refresh(false)
    else warning ??= Date.now() + 15000
    if (pointers.size) return
    prompt.hidden = document.hidden || (later === pending && !warning)
    now.disabled = !!reason
    const text = warning ? 'Uppdaterar snart. Rör musen eller tryck för att vänta.' :
      reason ? 'Ny version. ' + reason : 'Ny version av studion'
    if (message.textContent !== text) message.textContent = text
  }

  now.onclick = () => refresh(true)
  $('update-later').onclick = () => { later = pending; activity(); tick() }
  window.addEventListener('online', check)
  document.addEventListener('visibilitychange', check)
  setInterval(check, 120000)
  setInterval(tick, 1000)
}

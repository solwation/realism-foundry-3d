import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

export async function checkSounds(page) {
  const requests = []
  const track = req => { if (new URL(req.url()).pathname.endsWith('.mp3')) requests.push(req.url()) }
  page.on('request', track)
  const download = async selector => {
    const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)])
    return readFileSync(await file.path())
  }
  await page.click('#open-sounds')
  await page.waitForSelector('#stage[aria-busy=false]')
  await page.waitForSelector('#speaker option', { state: 'attached' })
  assert.equal(await page.locator('#voice-fields input[type=range]').count(), 6)
  await page.fill('#voice-search', 'no matching line here')
  assert.equal(await page.isDisabled('#voice-play'), true)
  await page.fill('#voice-search', 'sv-m5')
  assert.equal(await page.inputValue('#speaker'), 'sv-m5')
  await page.selectOption('#line', 'cheers')
  await page.fill('#voice-fields input[type=number] >> nth=0', '1')
  await page.fill('#voice-fields input[type=number] >> nth=5', '0.5')
  const recipe = JSON.parse(await download('#voice-json'))
  assert.equal(recipe.take.file, 'sv-m5-cheers.mp3')
  assert.equal(recipe.settings.pitch, 1)
  assert.equal(recipe.settings.room, .5)
  assert.equal(requests.length, 0)
  const audio = await download('#voice-wave')
  assert.equal(audio.toString('ascii', 0, 4), 'RIFF')
  assert.equal(audio.readUInt16LE(22), 2)
  assert.ok(audio.length > 96000)
  assert.ok(requests.length && requests.every(url => url.includes(recipe.take.file)))
  await page.click('#voice-reset')
  assert.equal(await page.inputValue('#voice-room'), '0')
  await page.click('#voice-play')
  await page.waitForFunction(() => document.getElementById('voice-play').textContent === 'Play')
  assert.equal(await page.textContent('#voice-status'), '')
  await page.click('#back-to-library')
  await page.waitForSelector('#saved button')
  page.off('request', track)
}

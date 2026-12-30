import assert from 'node:assert/strict'

// Sample the opaque clock in CSS pixels, independently of pixel ratio.
export async function checkPan(page, phone, capture = async () => {}) {
  const canvas = page.locator('#stage canvas')
  const sample = () => canvas.evaluate(from => {
    const to = document.createElement('canvas')
    to.width = from.clientWidth
    to.height = from.clientHeight
    const ctx = to.getContext('2d')
    ctx.drawImage(from, 0, 0, to.width, to.height)
    const { data } = ctx.getImageData(0, 0, to.width, to.height)
    let count = 0, x = 0, y = 0
    for (let i = 0; i < data.length/4; i++) {
      if (data[i*4+3] < 128) continue
      x += i % to.width
      y += Math.floor(i / to.width)
      count++
    }
    return { x:x/count, y:y/count, count }
  })
  const before = await sample()
  await capture('initial')
  let moved
  await pan(page, phone, async () => {
    if (phone) await page.waitForTimeout(120)
    moved = await sample()
    const [dx, dy] = phone ? [24, 17] : [72, 40]
    assert(Math.abs(moved.x-before.x-dx)<3 && Math.abs(moved.y-before.y-dy)<3, JSON.stringify({before,moved}))
  })
  if (phone) {
    await page.waitForTimeout(120)
    const zoom = await sample()
    assert(zoom.count > moved.count*1.1 && zoom.x > moved.x && zoom.y > moved.y, JSON.stringify({moved,zoom}))
  }
  await capture('panned')
  await page.click('#reset')
  const reset = await sample()
  assert(Math.abs(reset.x-before.x)<1 && Math.abs(reset.y-before.y)<1 && Math.abs(reset.count/before.count-1)<.01)
}

export async function pan(page, phone, moved) {
  const canvas = page.locator('#stage canvas')
  const box = await canvas.boundingBox()
  const x = Math.round(box.x + box.width/2), y = Math.round(box.y + box.height/2)
  if (phone) {
    const session = await page.context().newCDPSession(page)
    const touch = (type, dx, dy, radius) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints:type === 'touchEnd' ? [] : [-1,1].map((side,id) => ({x:x+dx+side*radius,y:y+dy,id}))
    })
    await touch('touchStart', 0, 0, 50)
    await touch('touchMove', 24, 17, 50)
    await moved?.()
    await touch('touchMove', 36, 24, 60)
    await touch('touchEnd')
    await session.detach()
  } else {
    await canvas.focus()
    await page.mouse.move(x, y)
    await page.keyboard.down('Space')
    await page.mouse.down()
    await page.mouse.move(x+72, y+40, {steps:3})
    await page.keyboard.up('Space')
    await page.mouse.move(x+95, y+65)
    await page.mouse.up()
    await moved?.()
  }
}

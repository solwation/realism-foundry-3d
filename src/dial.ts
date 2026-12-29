import * as THREE from 'three'

const turn = Math.PI * 2
export function handAngles(localHour: number, seconds: number | null) {
  const hour = localHour % 12
  return {
    hour: hour * turn / 12,
    minute: Math.round(hour * 60) % 60 * turn / 60,
    second: seconds === null ? null : seconds * turn / 60,
  }
}

export function paintDial(ctx: CanvasRenderingContext2D, hands: ReturnType<typeof handAngles>,
  { ink = '#112121', paper = '#f8dfac', accent = '#b32515', numerals = true } = {}) {
  ctx.setTransform(1, 0, 0, 1, 128, 128)
  const brass = ctx.createLinearGradient(-90, -90, 90, 90)
  brass.addColorStop(0, '#815532')
  brass.addColorStop(.24, '#ffe4a0')
  brass.addColorStop(.58, '#ac6a26')
  brass.addColorStop(.86, '#efbc63')
  brass.addColorStop(1, '#573019')
  function disc(r: number, colour: string | CanvasGradient) {
    ctx.fillStyle = colour
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, turn)
    ctx.fill()
  }
  ctx.fillStyle = brass
  ctx.fillRect(-128, -128, 256, 256)
  disc(122, ink)
  disc(115, brass)
  disc(109, '#553116')
  disc(106, paper)
  ctx.fillStyle = ink
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = 'bold 31px sans-serif'
  for (let i = 0; i < 60; i++) {
    const a = i * turn / 60
    ctx.save()
    ctx.rotate(a)
    if (i % 5 === 0) ctx.fillRect(-4, -102, 8, 15)
    else ctx.fillRect(-1, -102, 2, 7)
    ctx.restore()
    if (numerals && i % 15 === 0) ctx.fillText(String(i / 5 || 12), 68 * Math.sin(a), -68 * Math.cos(a) + 2)
  }
  function hand(angle: number, length: number, width: number) {
    ctx.save()
    ctx.rotate(angle)
    ctx.beginPath()
    ctx.moveTo(-width / 2, 13)
    ctx.lineTo(-width, 12 - length)
    ctx.lineTo(0, -length)
    ctx.lineTo(width, 12 - length)
    ctx.lineTo(width / 2, 13)
    ctx.fill()
    ctx.restore()
  }
  hand(hands.hour, 58, 9)
  hand(hands.minute, 91, 6)
  if (hands.second !== null) {
    ctx.save()
    ctx.rotate(hands.second)
    ctx.fillStyle = accent
    ctx.fillRect(-2, -96, 4, 125)
    ctx.restore()
  }
  disc(10, ink)
  disc(6, brass)
}

export function dialGeometry(r: number, depth = .075, segments = 40) {
  if (!(r > 0 && depth > 0 && Number.isFinite(r + depth) && Number.isInteger(segments) && segments >= 12 && segments <= 512)) throw RangeError('Invalid dial dimensions')
  const casework = new THREE.LatheGeometry([
    new THREE.Vector2(r, -depth), new THREE.Vector2(r, 0), new THREE.Vector2(0, 0),
  ], segments).rotateX(Math.PI / 2)
  const { position, uv } = casework.attributes
  for (let i = 0; i < position.count; i++) uv.setXY(i, .5 + position.getX(i) / (2 * r), .5 + position.getY(i) / (2 * r))
  return casework
}

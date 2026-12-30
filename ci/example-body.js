// A weighted trunk with two arms, only to check body-shape.js on. The page that
// compares the shader with the CPU gets this function as text, so it imports nothing.
export function exampleBody(T, bodyShape) {
  const shape = bodyShape({
    trunk: [[.78,.15,.20],[.90,.17,.24],[1.02,.28,.42],[1.10,.32,.46],[1.19,.20,.32],[1.29,.05,.15],[1.38,0,0]].map(([y, width, depth]) => ({ y, width, depth, z: -.006 })),
    limbs: [1, -1].map(side => ({ from: [side*.22, 1.36, 0], to: [side*.30, .86, .02], girth: .22 }))
  })
  const position = [], normal = [], shapeWeight = [], index = []
  const tube = (rings, around, at, weight) => {
    const first = position.length/3
    for (let r = 0; r <= rings; r++) for (let a = 0; a < around; a++) {
      const t = r/rings, angle = a/around*2*Math.PI
      position.push(...at(t, Math.cos(angle), Math.sin(angle)))
      normal.push(Math.cos(angle), 0, Math.sin(angle))
      shapeWeight.push(...weight(t))
      if (r) { const p = first + (r-1)*around, b = (a+1)%around; index.push(p+a, p+around+a, p+around+b, p+around+b, p+b, p+a) }
    }
  }
  // Head and hands have no weight, so they must never move.
  tube(80, 60, (t, c, s) => [.14*c, .75 + t, .10*s - .006], t => [Math.min(1, Math.max(0, (.75 - t)/.1)), 0, 0])
  shape.limbs.forEach(({ from, to }, n) => tube(40, 24, (t, c, s) => [from[0] + (to[0]-from[0])*t*1.3 + .04*c, from[1] + (to[1]-from[1])*t*1.3, from[2] + (to[2]-from[2])*t*1.3 + .04*s],
    t => [0, Math.min(1, Math.max(0, (.72 - t)/.1)), n]))
  const geometry = new T.BufferGeometry()
  for (const [name, list] of Object.entries({ position, normal, shapeWeight })) geometry.setAttribute(name, new T.Float32BufferAttribute(list, 3))
  geometry.setIndex(index)
  return { geometry, shape }
}

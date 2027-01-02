const { sin, cos } = Math

/** How far a vertex with this `sway` attribute moves, in metres. The shader below does the same. */
export function swayAt(metres, phase, time, strength = 1) {
  const a = .9 * time + phase, gust = strength * metres * (.75 + .25 * sin(.23 * time + phase))
  return [gust * sin(a), gust * .3 * sin(1.7 * a + 1), gust * .7 * cos(.8 * a)]
}

/**
 * Lets a material's vertices move by their `sway` attribute. `wind` holds { time, strength }
 * uniforms, one object for as many plants as you like. An existing hook on the material stays.
 */
export function swaying(target, wind) {
  const before = target.onBeforeCompile, key = target.customProgramCacheKey
  target.onBeforeCompile = function (shader, renderer) {
    before.call(this, shader, renderer)
    const from = '#include <begin_vertex>'
    if (!shader.vertexShader.includes(from)) throw Error('The material has no ' + from)
    shader.uniforms.palmTime = wind.time
    shader.uniforms.palmStrength = wind.strength
    shader.vertexShader = 'attribute vec2 sway;\nuniform float palmTime;\nuniform float palmStrength;\n' + shader.vertexShader.replace(from, `${from}
      float palmA = .9 * palmTime + sway.y;
      transformed += palmStrength * sway.x * (.75 + .25 * sin(.23 * palmTime + sway.y)) * vec3(sin(palmA), .3 * sin(1.7 * palmA + 1.), .7 * cos(.8 * palmA));`)
  }
  target.customProgramCacheKey = function () { return key.call(this) + '|palm-sway' }
  return target
}

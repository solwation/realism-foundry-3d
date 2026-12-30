// Wear finer than a vertex or a texture: a roughness variation and a faint relief for wood,
// leather, brass and plaster, from noise in the geometry's own metres. It lives in a shader,
// so it is for a running app and does not travel in a GLB.
// size is one feature in metres, stretched along the grain. patch is a coarse, worn area.
export const fineKinds = {
  // Long thin streaks where lacquer catches the light unevenly.
  wood: { size: .006, stretch: 20, octaves: 2, roughness: .07, depth: .0001, patch: .12, patchRoughness: .05, patchBump: 1, seed: 101 },
  // A fine crinkle, with patches worn smooth and glossier where it is sat on.
  leather: { size: .004, stretch: 1, octaves: 2, roughness: .05, depth: .00005, patch: .06, patchRoughness: -.16, patchBump: .35, seed: 103 },
  // Polishing scratches, and a duller patina in patches.
  brass: { size: .003, stretch: 30, octaves: 1, roughness: .06, depth: .00004, patch: .07, patchRoughness: .09, patchBump: 1, seed: 105 },
  plaster: { size: .004, stretch: 1, octaves: 2, roughness: .06, depth: .00015, patch: .2, patchRoughness: .05, patchBump: 1, seed: 107 }
}
const AXES = ['level', 'upright']

// The pattern exists twice, for the CPU and for the shader. Keep both in step:
// ci/shaders.js renders both and fails when roughness or relief differ.
const mix = (a, b, t) => a + (b - a) * t, GAIN = .71 / .27
const smooth = (a, b, n) => { const t = Math.min(1, Math.max(0, (n - a) / (b - a))); return t * t * (3 - 2 * t) }
function hash(x, y, z, seed) {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(z, 0x1b873593) ^ Math.imul(seed, 0x2c1b3c6d)
  h = Math.imul(h ^ h >>> 15, 0x85ebca6b)
  h = Math.imul(h ^ h >>> 13, 0xc2b2ae35)
  return ((h ^ h >>> 16) >>> 8) / 16777216
}
function noise(p, seed) {
  const [x, y, z] = p.map(Math.floor), [u, v, w] = p.map(n => { const t = n - Math.floor(n); return t * t * t * (t * (t * 6 - 15) + 10) })
  const face = k => mix(mix(hash(x, y, k, seed), hash(x + 1, y, k, seed), u), mix(hash(x, y + 1, k, seed), hash(x + 1, y + 1, k, seed), u), v)
  return 2 * mix(face(z), face(z + 1), w) - 1
}
function grain(p, size, seed, octaves) {
  let sum = 0, total = 0
  for (let o = 0, amplitude = 1, scale = 1; o < octaves; o++, amplitude *= .5, scale *= 2.03) {
    sum += amplitude * noise(p.map((n, k) => n / size * scale + [17.3, -9.1, 5.7][k] * o), seed + 101 * o)
    total += amplitude
  }
  return Math.min(1, Math.max(-1, sum / total * GAIN))
}
/** Change in roughness and relief in metres at a point, seen so closely that nothing fades. */
export function fineAt(point, normal, kind, axis = 'level') {
  const s = fineKinds[kind], [ax, ay, az] = normal.map(Math.abs)
  let along = ay >= ax && ay >= az || ax < az ? [1, 0, 0] : [0, 0, 1]
  if (axis === 'upright') {
    const up = [0, 1, 0].map((n, k) => n - normal[k] * normal[1]), long = Math.hypot(...up)
    along = long > .3 ? up.map(n => n / long) : [1, 0, 0]
  }
  const far = point.reduce((sum, n, k) => sum + n * along[k], 0) * (1 - 1 / s.stretch)
  const fine = grain(point.map((n, k) => n - along[k] * far), s.size, s.seed, s.octaves), patch = smooth(0, .6, grain(point, s.patch, s.seed + 1, 1))
  return { roughness: s.roughness * fine + s.patchRoughness * patch, relief: s.depth * fine * mix(1, s.patchBump, patch) }
}

const f = n => n.toFixed(6)
const NOISE = `
float fineHash(ivec3 c, int seed) {
  uint h = uint(c.x) * 0x27d4eb2du ^ uint(c.y) * 0x165667b1u ^ uint(c.z) * 0x1b873593u ^ uint(seed) * 0x2c1b3c6du;
  h = (h ^ h >> 15) * 0x85ebca6bu;
  h = (h ^ h >> 13) * 0xc2b2ae35u;
  return float((h ^ h >> 16) >> 8) / 16777216.;
}
float fineNoise(vec3 p, int seed) {
  ivec3 c = ivec3(floor(p));
  vec3 t = p - floor(p), w = t * t * t * (t * (t * 6. - 15.) + 10.);
  float near = mix(mix(fineHash(c, seed), fineHash(c + ivec3(1, 0, 0), seed), w.x), mix(fineHash(c + ivec3(0, 1, 0), seed), fineHash(c + ivec3(1, 1, 0), seed), w.x), w.y);
  float far = mix(mix(fineHash(c + ivec3(0, 0, 1), seed), fineHash(c + ivec3(1, 0, 1), seed), w.x), mix(fineHash(c + ivec3(0, 1, 1), seed), fineHash(c + ivec3(1), seed), w.x), w.y);
  return 2. * mix(near, far, w.z) - 1.;
}
float fineGrain(vec3 p, float size, int seed, int octaves) {
  float sum = 0., amplitude = 1., total = 0., scale = 1.;
  for (int o = 0; o < octaves; o++) {
    sum += amplitude * fineNoise(p / size * scale + vec3(17.3, -9.1, 5.7) * float(o), seed + 101 * o);
    total += amplitude;
    amplitude *= .5;
    scale *= 2.03;
  }
  return clamp(sum / total * ${f(GAIN)}, -1., 1.);
}`
const AXIS = {
  level: 'vec3 a = abs(n); return a.y >= a.x && a.y >= a.z || a.x < a.z ? vec3(1., 0., 0.) : vec3(0., 0., 1.);',
  upright: 'vec3 up = vec3(0., 1., 0.) - n * n.y; return length(up) > .3 ? normalize(up) : vec3(1., 0., 0.);'
}

const applied = new WeakSet()
/** Extend a Standard or Physical material in place. A second call does nothing. axis is how the
 * grain runs: level along the piece, or upright as on a leg or a post. Leave it out on phones. */
export function fineDetail(material, kind, axis = 'level') {
  if (!Object.hasOwn(fineKinds, kind) || !AXES.includes(axis)) throw RangeError('Check kind and axis')
  if (applied.has(material)) return material
  applied.add(material)
  const s = fineKinds[kind], compile = material.onBeforeCompile, key = material.customProgramCacheKey, ownKey = Object.hasOwn(material, 'customProgramCacheKey')
  material.onBeforeCompile = function (shader, renderer) {
    compile.call(this, shader, renderer)
    const edit = (stage, chunk, change) => {
      const mark = `#include <${chunk}>`, from = shader[stage]
      if (!from.includes(mark)) throw Error('Fine detail needs a built-in Standard or Physical material')
      shader[stage] = from.replace(mark, () => change(mark))
    }
    edit('vertexShader', 'common', m => m + '\nvarying vec3 vFineAt, vFineNormal;')
    edit('vertexShader', 'begin_vertex', m => m + '\nvFineAt = transformed;\nvFineNormal = objectNormal;')
    edit('fragmentShader', 'common', m => m + '\nvarying vec3 vFineAt, vFineNormal;' + NOISE + `\nvec3 fineAxis(vec3 n) { ${AXIS[axis]} }`)
    // The fine term fades out where a pixel spans more than one feature.
    edit('fragmentShader', 'metalnessmap_fragment', m => `
float fineSeen = 1. - smoothstep(.5, 1., length(fwidth(vFineAt)) / ${f(s.size)}), fineTerm = 0.;
float finePatch = smoothstep(0., .6, fineGrain(vFineAt, ${f(s.patch)}, ${s.seed + 1}, 1));
vec3 fineAlong = fineAxis(normalize(vFineNormal));
if (fineSeen > 0.) fineTerm = fineSeen * fineGrain(vFineAt - fineAlong * dot(vFineAt, fineAlong) * ${f(1 - 1 / s.stretch)}, ${f(s.size)}, ${s.seed}, ${s.octaves});
float fineRough = ${f(s.roughness)} * fineTerm + ${f(s.patchRoughness)} * finePatch, fineRelief = ${f(s.depth)} * fineTerm * mix(1., ${f(s.patchBump)}, finePatch);
roughnessFactor = clamp(roughnessFactor + fineRough, 0., 1.);
` + m)
    edit('fragmentShader', 'normal_fragment_maps', m => m + `
{
  vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), rx = cross(py, normal), ry = cross(normal, px);
  float area = dot(px, rx) * faceDirection;
  normal = normalize(abs(area) * normal - sign(area) * (dFdx(fineRelief) * rx + dFdy(fineRelief) * ry));
}`)
  }
  material.customProgramCacheKey = function () { return `fine ${kind} ${axis}|` + (ownKey ? key.call(this) : compile.toString()) }
  material.needsUpdate = true
  return material
}

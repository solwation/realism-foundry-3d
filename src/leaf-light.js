import { BufferAttribute, FrontSide } from 'three'

const lit = new WeakSet()

/**
 * Light through leaves: a side turned from the sun glows a little in the leaf's own colour, and the back of a leaf keeps
 * the crown's soft shading. For a running app. It does not travel in a GLB: see `savedLeaves`.
 */
export function leafLight(material, amount = .55, twigs = false) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey
  material.onBeforeCompile = function (shader, renderer) {
    before?.call(this, shader, renderer)
    // Far away a bare twig covers part of a pixel. It then shows in that share of them.
    if (twigs) shader.fragmentShader = shader.fragmentShader.replace('#include <alphatest_fragment>', 'if (diffuseColor.a < .06 + .88*fract(52.9829189*fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))))) discard;')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        vec3 leafTint = vec3(0.);
        void leafDirect(const in IncidentLight light, const in vec3 p, const in vec3 n, const in vec3 v, const in vec3 c, const in PhysicalMaterial m, inout ReflectedLight sum) {
          RE_Direct_Physical(light, p, n, v, c, m, sum);
          sum.directDiffuse += light.color*BRDF_Lambert(leafTint)*${amount.toFixed(3)}*saturate(.35 - dot(n, light.direction));
        }
        #undef RE_Direct
        #define RE_Direct leafDirect`)
      .replace('#include <lights_fragment_begin>', 'leafTint = diffuseColor.rgb*vec3(1.05, 1.1, .6);\n#include <lights_fragment_begin>')
  }
  material.customProgramCacheKey = function () { return key.call(this) + '|leafLight' + amount + twigs }
  lit.add(material)
  return material
}

/**
 * A copy of a plant to save as a GLB. A file keeps only a plain two-sided material, which turns the light around on the back
 * of a leaf, so a treetop seen from below goes black. In the copy each leaf has a front on both sides, with the same light.
 * Anything without such leaves comes back as it is. The copy shares everything else, so dispose only of its leaves.
 */
export function savedLeaves(root) {
  let any = false
  root.traverse(o => any ||= lit.has(o.material))
  if (!any) return root
  const copy = root.clone()
  copy.traverse(o => {
    if (!lit.has(o.material)) return
    const index = o.geometry.index?.array ?? Uint32Array.from({ length: o.geometry.attributes.position.count }, (_, i) => i), both = new index.constructor(index.length*2)
    both.set(index)
    for (let i = 0; i < index.length; i += 3) both.set([index[i], index[i + 2], index[i + 1]], index.length + i)
    o.geometry = o.geometry.clone().setIndex(new BufferAttribute(both, 1))
    o.material = o.material.clone()
    o.material.side = FrontSide
  })
  return copy
}

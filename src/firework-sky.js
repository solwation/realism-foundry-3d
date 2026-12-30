import { Vector4 } from 'three'
import { DRAG, KINDS } from './fireworks.js'

// The bursts of fireworks.js as light in a sky that the host draws in its own
// fragment shader, for example a window over a painted city. The host decides
// when a rocket goes up and where it stands, and what hides or mirrors it.
// Lengths are the sky's own metres.

/** The light a burst throws around it: up in a twentieth of a second, gone in about one. */
const FLARE = { attack: .05, decay: 2.6 }
export function flare(age) {
  return age <= 0 ? 0 : Math.min(1, age / FLARE.attack) * Math.exp(-FLARE.decay * age)
}
/** How bright a burst is. `glow` is its light on the smoke and the snow round
 *  it: faint and local, so no burst flashes the whole view. */
const LIGHT = { spark: 3.2, lowSpark: 1.8, halo: .5, trail: 1.5, glow: .2, smoke: .035 }
/** How far from its centre a burst lights a pixel, in its radius. */
export const BURST_REACH = 1.8
/** And how far its sparks come. */
export const SPARK_REACH = 1.04

/** Room for `slots` bursts at once. Give the same objects to every material that reads the show. */
export function fireworkUniforms(slots) {
  if (!Number.isInteger(slots) || slots < 1 || slots > 16) throw RangeError('Expected 1 to 16 bursts')
  const each = () => Array.from({ length: slots }, () => new Vector4())
  return {
    /** How many of the slots are in use, packed from the first. */
    fwLive: { value: 0 },
    /** x, y, age (s, negative while it climbs), radius. */
    fwAt: { value: each() },
    /** Colour, and a ring's tilt. */
    fwTint: { value: each() },
    /** The heart's colour, and the seed. */
    fwHeart: { value: each() },
    /** Its climb (s), life (s), trail (s) and droop (m/s). */
    fwGo: { value: each() },
    /** The rocket's slant: metres to the side at the foot of its climb. */
    fwLean: { value: Array.from({ length: slots }, () => 0) },
  }
}

/** Puts a burst in a slot, `age` s after it burst, or before it (negative) on its way up. Allocates nothing. */
export function setBurst(uniforms, slot, { kind, x, y, radius, rise = 1, lean = 0, tilt = 0, tint, heart = tint, seed = 0 }, age) {
  const { life, trail, droop } = KINDS[kind]
  uniforms.fwAt.value[slot].set(x, y, age, radius)
  uniforms.fwTint.value[slot].set(tint[0], tint[1], tint[2], tilt)
  uniforms.fwHeart.value[slot].set(heart[0], heart[1], heart[2], seed)
  uniforms.fwGo.value[slot].set(rise, life, trail, droop)
  uniforms.fwLean.value[slot] = lean
}

const glsl = n => n.toFixed(3)

/** `fwFlare(age)` in a shader, with the uniforms it needs: enough for light on a frame, a sill or water. */
export const flareGlsl = slots => /* glsl */ `
  uniform int fwLive;
  uniform vec4 fwAt[${slots}];
  uniform vec4 fwTint[${slots}];
  float fwFlare(float age) {
    return age <= 0. ? 0. : min(1., age / ${glsl(FLARE.attack)}) * exp(-${glsl(FLARE.decay)} * age);
  }`

/**
 * `vec3 firework(vec2 p, float px, int i)`: what burst `i` lights at `p`, whose
 * pixel is `px` wide. Add it to the sky for each `i` under `fwLive`. A spark is
 * never looped over: each shell of a burst is a ring of cells round its centre,
 * one spark in each, so a pixel asks `shells` cells of every burst it is inside,
 * whatever the number of sparks. `climb` is how far below its burst a rocket is
 * first drawn, `near` the radius of the nearest burst, whose rocket is widest.
 */
export function fireworkGlsl({ slots, shells = 4, detail = 'high', climb = .85, near = .42 }) {
  if (!['low', 'high'].includes(detail) || !Number.isInteger(shells) || shells < 2 || shells > 6) throw RangeError('Check firework detail')
  const low = detail === 'low'
  return /* glsl */ `
  ${flareGlsl(slots)}
  uniform vec4 fwHeart[${slots}];
  uniform vec4 fwGo[${slots}];
  uniform float fwLean[${slots}];
  float fwHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }

  // The rocket: a point that slows as it climbs, on a thin trail that dies
  // behind it and a moment after the burst.
  vec3 fwRocket(vec2 q, float px, float age, float rise, float lean, float size) {
    float u = max(-age / rise, 0.);
    float s = sqrt(max(-q.y, 0.) / ${glsl(climb)});
    float w = max(.0045 * size, .75 * px);
    float off = abs(q.x - lean * s * s - .004 * sin(q.y * 90.) * (s - u));
    float trail = step(q.y, 0.) * step(u, s) * step(s, 1.) * exp(-9. * (s - u)) * (1. - smoothstep(0., w, off));
    vec2 head = q - vec2(lean * u * u, -${glsl(climb)} * u * u);
    float point = (1. - smoothstep(0., 1.6 * w, length(head))) * step(age, 0.);
    return vec3(1., .66, .34) * (.55 * trail * (1. - smoothstep(0., .35, age)) + 1.4 * point);
  }

  vec3 firework(vec2 p, float px, int i) {
    vec4 at = fwAt[i], tint = fwTint[i], heart = fwHeart[i], go = fwGo[i];
    float age = at.z, R = at.w;
    vec2 q = p - at.xy;
    vec3 sum = vec3(0.);
    if (age < .35) sum += fwRocket(q, px, age, go.x, fwLean[i], R / ${glsl(near)});
    if (age <= 0.) return sum;
    float over = length(q);
    // Its light on the smoke and the snow round it.
    sum += tint.rgb * (${glsl(LIGHT.glow)} * fwFlare(age) * exp(-over * over / (.5 * R * R))
      + ${glsl(LIGHT.smoke)} * smoothstep(0., .5, age) * (1. - smoothstep(.4, 1., age / go.y)) * exp(-over * over / (.7 * R * R)))
      * (1. - smoothstep(1.2 * R, ${glsl(BURST_REACH)} * R, over));
    // The sparks fly out against the air and fall; the outermost arms sag most.
    float out_ = 1. - exp(-${glsl(DRAG)} * age);
    float fall = go.w * (age - out_ / ${glsl(DRAG)});
    q.y += fall * mix(.4, 1., min(over * over / (R * R), 1.));
    if (tint.w > 0.) {
      float turn = heart.w;
      q = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * q;
      q.y /= tint.w;
    }
    float r = length(q);
    if (r > ${glsl(SPARK_REACH)} * R || r < 1e-4) return sum;
    float behind = 1. - exp(-${glsl(DRAG)} * max(age - go.z, 0.));
    float w = max(${low ? '.017' : '.013'} * R + .0012, .75 * px);
    for (int k = 0; k < ${shells}; k++) {
      if (tint.w > 0. && k > 0) break;
      float shell = float(k);
      float n = tint.w > 0. ? 38. : floor(mix(${low ? '34., 14.' : '46., 13.'}, shell / ${glsl(shells - 1)}));
      float turn = (atan(q.y, q.x) / 6.2832 + fwHash(vec2(heart.w, shell))) * n;
      float id = mod(floor(turn), n) + 41. * shell;
      float one = fwHash(vec2(id, heart.w + 3.)), two = fwHash(vec2(id, heart.w + 7.)), three = fwHash(vec2(id, heart.w + 13.));
      // Even over the ball: seen from the side, most sparks are near its edge.
      float deep = (shell + one) / ${glsl(shells)};
      float reach = R * (tint.w > 0. ? 1. : sqrt(1. - deep * deep) * (.82 + .18 * two));
      float head = reach * out_, tail = reach * behind;
      float side = (fract(turn) - .5 - .5 * (three - .5)) / n * 6.2832 * r;
      float thin = 1. - smoothstep(0., w, abs(side));
      float streak = r < head ? smoothstep(tail, head + 1e-4, r) : 0.;
      float away = length(vec2(side, r - head));
      // A bright point in a glow of its own colour, which keeps the colour
      // where the point itself burns out toward white.
      float dot_ = ${glsl(low ? LIGHT.lowSpark : LIGHT.spark)} * (1. - smoothstep(.2 * w, 1.5 * w, away))
        + ${glsl(LIGHT.halo)} * exp(-away * away / (6. * w * w));
      // Each burns out in its own time, glittering softly at the end.
      float spent = age / (go.y * (.66 + .34 * two));
      float burn = 1. - smoothstep(.45, 1., spent);
      burn *= 1. - smoothstep(.35, .7, spent) * (.5 + .5 * sin(13. * age + 6.2832 * three));
      vec3 salt = shell < ${glsl(shells / 2)} ? tint.rgb : heart.rgb;
      salt = mix(vec3(1., .9, .72) * max(salt.r, max(salt.g, salt.b)), salt, smoothstep(0., .3, age));
      sum += salt * burn * (dot_ + ${glsl(LIGHT.trail)} * streak * streak * thin);
    }
    return sum;
  }
  `
}

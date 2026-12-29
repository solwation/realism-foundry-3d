import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ageOf, cutHead, eyeOf, idsOf, macroWeights, mix, parseObj, parseTarget } from '../src/human.ts'

const [dir, output, json = '{}'] = process.argv.slice(2)
if (!dir || !output?.endsWith('.obj')) throw Error('Usage: node tools/head.js DATA_DIR output.obj [JSON options]')
const { years = 25, male = false, muscle = .5, weight = .5, height = .5 } = JSON.parse(json)
if (typeof male !== 'boolean' || !Number.isFinite(years) || years < 25 || years > 90 ||
    ![muscle, weight, height].every(n => Number.isFinite(n) && n >= 0 && n <= 1)) throw RangeError('Invalid profile')
const read = file => readFileSync(join(dir, file), 'utf8')
const base = parseObj(read('3dobjs/base.obj'))
const weights = macroWeights({ male, muscle, weight, height, age: ageOf(years),
  ethnic: { african: 1/3, asian: 1/3, caucasian: 1/3 } })
const vertices = mix(base.vertices, weights, name => parseTarget(read('targets/macrodetails/' + name + '.target')))
const faces = name => base.faces.filter(face => face.group === name)
const eye = side => eyeOf(vertices, idsOf(faces('helper-' + side + '-eye')))
const { positions, index } = cutHead(vertices, faces('body'), { l: eye('l'), r: eye('r') })
if (!index.length || !positions.every(Number.isFinite)) throw Error('Incompatible mesh or missing eye groups')
let obj = '# metres, origin midway between eyes\n'
for (let i=0; i<positions.length; i+=3) obj += 'v ' + positions.subarray(i,i+3).join(' ') + '\n'
for (let i=0; i<index.length; i+=3) obj += 'f ' + [index[i]+1,index[i+1]+1,index[i+2]+1].join(' ') + '\n'
writeFileSync(output, obj, {flag:'wx'})
console.log(index.length/3, 'triangles')

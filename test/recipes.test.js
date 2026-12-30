import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Box3, Vector3, SRGBColorSpace } from 'three'
import { pixelRows } from '../ci/pixels.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { clock, glass } from '../src/objects.js'
import { material } from '../src/materials.js'
import { GLASS_SHAPES, pourGlassFor, rimOf } from '../src/glass.ts'
import { handAngles, dialGeometry } from '../src/dial.ts'
import { parseObj, parseTarget, mix, macroWeights, cutHead, morphOffsets } from '../src/human.ts'

const near = (a,b) => assert.ok(Math.abs(a-b) < 1e-6, [a,b].join(' vs '))
test('clock contact, pivot angles, quiet option and invalid sizes', () => {
  const {root,setTime} = clock({diameter:.45,depth:.03,rim:'walnut',ticks:12,second:null})
  setTime(15,30)
  near(root.getObjectByName('Hour').rotation.z,-3.5*Math.PI/6)
  near(root.getObjectByName('Minute').rotation.z,-Math.PI)
  assert.equal(root.getObjectByName('Second'),undefined)
  const bounds = new Box3().setFromObject(root,true)
  near(bounds.min.z,0)
  near(bounds.max.z,.03)
  near(bounds.max.x,.225)
  assert.throws(()=>clock({diameter:-1}))
  assert.throws(()=>clock({rim:'unknown'}))
  assert.equal(handAngles(0,null).second,null)
  assert.equal(dialGeometry(.2).index.count,480)
})
for (const shape of Object.keys(GLASS_SHAPES)) test('vessel '+shape, () => {
  const bounds = new Box3().setFromObject(glass({shape,height:.2}).root,true)
  near(bounds.min.y,0)
  near(bounds.max.y,.2)
  const {shape:s,level} = pourGlassFor(shape,330,10)
  assert.ok(level > s.floor && level < rimOf(s))
})
test('repeatable colour and separate linear roughness', () => {
  for (const name of ['brass','walnut','velvet']) {
    const a=material(name,{resolution:64}), b=material(name,{resolution:64})
    assert.equal(a.map.colorSpace,SRGBColorSpace)
    assert.notEqual(a.roughnessMap.colorSpace,SRGBColorSpace)
    assert.deepEqual(a.map.image.data,b.map.image.data)
    assert.ok(a.roughnessMap.image.data.some((v,i)=>i%4===1 && v>0))
  }
})
test('synthetic morph, head topology, metres and target weights', () => {
  const base = parseObj('g body\nv 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3')
  const points = mix(base.vertices,new Map([['a',.5]]),()=>parseTarget('0 0 0 1'))
  assert.deepEqual(base.vertices[0],[0,0,0])
  const eyes={l:{centre:[-.3,0,0]},r:{centre:[.3,0,0]}}
  const head = v=>cutHead(v,base.faces,eyes)
  near(morphOffsets(head(base.vertices),head(points),[0])[2],.05)
  const weights=macroWeights({male:true,age:.5,muscle:.5,weight:.5,height:.5,ethnic:{african:1,asian:0,caucasian:0}})
  assert.equal(weights.get('universal-male-young-averagemuscle-averageweight'),1)
})
for (const [file,recipe] of [['clock',clock()],['walnut',clock({diameter:.45,rim:'walnut',ticks:12,second:null})],['goblet',glass({shape:'belgian'})]]) {
  test('portable GLB '+file, async () => {
    const bytes=readFileSync(new URL('../examples/'+file+'.glb',import.meta.url))
    const {scene}=await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer,'')
    const size = root=>new Box3().setFromObject(root,true).getSize(new Vector3())
    near(size(scene).distanceTo(size(recipe.root)),0)
  })
}

import catalog from '../catalog.json' with {type:'json'}
import {validate} from '../tools/validate.js'
import {finishes} from '../src/materials.js'

test('agent catalog matches the live generators and rejects invalid instructions',()=>{
  assert.deepEqual(catalog.finishes,Object.keys(finishes))
  assert.deepEqual(catalog.recipes.glass.parameters.shape.enum,Object.keys(GLASS_SHAPES))
  for(const entry of catalog.saved) validate(catalog,entry.kind,entry.options)
  for(const [kind,recipe] of Object.entries(catalog.recipes))validate(catalog,kind,recipe.example)
  for(const bad of [{diameter:28},{depth:.21},{rim:'foil'},{ticks:11},{second:1.5},{bogus:true}])assert.throws(()=>validate(catalog,'clock',bad))
  const line=readFileSync('AGENTS.md','utf8').split('\n').find(x=>x.includes('wall.glb'))
  const [, ,kind,,opts]=JSON.parse(line.split('`')[1])
  validate(catalog,kind,JSON.parse(opts))
})

test('dial choices, minute marks and grain are independent',()=>{
  const {root}=clock({rim:'walnut',numbers:'roman',ticks:12})
  assert.ok(root.getObjectByName('Numerals'))
  assert.ok(root.getObjectByName('Second'))
  assert.ok(!root.getObjectByName('Index-0'))
  const colors=root.getObjectByName('Walnut frame').geometry.attributes.color
  assert.ok(new Set(colors.array).size>500)
  for(const [ticks,count] of [[12,12],[60,60]]){
    const plain=clock({numbers:'none',ticks,second:null}).root
    assert.equal(plain.children.filter(x=>x.name.startsWith('Index-')).length,count)
    assert.ok(!plain.getObjectByName('Numerals'))
    assert.ok(!plain.getObjectByName('Second'))
  }
  assert.throws(()=>clock({numbers:'unknown'}))
})

import { shaker, jigger } from '../src/objects.js'
for(const [kind,factory,height,pieces] of [['shaker',shaker,.2165,3],['jigger',jigger,.108,1]]){
  test(kind+' seats on its base and preserves all parts on export',async()=>{
    const bytes=readFileSync(new URL('../examples/'+kind+'.glb',import.meta.url))
    const {scene}=await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer,'')
    for(const [object,h] of [[scene,height],[factory({height:height*.8}).root,height*.8]]){
      const bounds=new Box3().setFromObject(object,true)
      near(bounds.min.y,0)
      near(bounds.max.y,h)
      let count=0
      object.traverse(m=>{if(m.isMesh)count++})
      assert.equal(count,pieces)
    }
    assert.throws(()=>factory({height:-1}))
  })
}

test('glass optical depth scales with the vessel and leaves opaque finishes alone', () => {
  const vessel = options => glass({ shape: 'belgian', ...options }).root.getObjectByName('Vessel')
  const small = vessel({ height: .1 }), tall = vessel({ height: .2 })
  near(tall.material.thickness, small.material.thickness * 2)
  assert.ok(tall.material.thickness > .002)
  const { color } = small.geometry.attributes
  assert.ok(color.getX(0) < color.getY(0))
  assert.ok(color.array.includes(255))
  assert.equal(vessel({ finish: 'steel' }).geometry.attributes.color, undefined)
})

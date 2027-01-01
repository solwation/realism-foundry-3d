import * as T from 'three'
import { OrbitControls } from './addons/controls/OrbitControls.js'
import { GLTFLoader } from './addons/loaders/GLTFLoader.js'
import { GLTFExporter } from './addons/exporters/GLTFExporter.js'
import { clock, glass, shaker, jigger, strainer, scoop, corkscrew, coaster, toolMat } from './src/objects.js'
import { bottle, bottleClosures } from './src/bottle.js'
import { mug } from './src/mug.js'
import { saucer } from './src/saucer.js'
import { fridge, glassShelf, shelfHeight } from './src/storage.js'
import { lamp } from './src/lamp.js'
import { taps } from './src/taps.js'
import { bean, espresso, espressoPoints, grinder, jug } from './src/espresso.js'
import { spoon } from './src/spoon.js'
import { stool, banquette, loungeTable } from './src/furniture.js'
import { loftBed } from './src/loft-bed.js'
import { sofa } from './src/sofa.js'
import { belongings } from './src/belongings.js'
import { oktoberfest } from './src/oktoberfest.js'
import { waterfront } from './src/waterfront.js'
import { summer } from './src/summer.js'
import { newYear } from './src/new-year.js'
import { winter } from './src/winter.js'
import { gramophone } from './src/gramophone.js'
import { bell } from './src/bell.js'
import { chalkboard } from './src/chalkboard.js'
import { snacks } from './src/snacks.js'
import { palm } from './src/palm.js'
import { drink } from './src/drink.js'
import { board } from './src/timber.js'
import { slab } from './src/slab.js'
import { counterFront, cofferedCeiling } from './src/joinery.js'
import { bareChestFrom, human } from './src/people.js'
import { partBox } from './src/merged-figure.js'
import { dog } from './src/dog.js'
import { clone } from './addons/utils/SkeletonUtils.js'
import { modelHash, readModel, settings } from './tools/share.js'
import { asset, resume, watchUpdates } from './updates.js'
import { playback } from './site/playback.js'
import { photoDialog } from './photo-skin.js'
import { studioLight } from './studio-light.js'
import { segmentPanel } from './segments.js'

const $ = id=>document.getElementById(id)
const canvas=document.querySelector('canvas'),status=$('status')
const factories={clock,board,glass,human,shaker,jigger,bottle,mug,saucer,fridge,glassShelf,lamp,taps,espresso,grinder,jug,bean,spoon,strainer,scoop,corkscrew,coaster,toolMat,stool,banquette,loungeTable,sofa,loftBed,belongings,winter,summer,gramophone,bell,chalkboard,snacks,palm,dog,drink,oktoberfest,waterfront,newYear,slab,counterFront,cofferedCeiling}
let catalog,kind,params,root,active,renderer,close=false,photoSkin=null
const camera=new T.PerspectiveCamera(36,1,.001,80)
const scene=new T.Scene(), controls=new OrbitControls(camera,canvas)
// OrbitControls handles two-finger pan and pinch as a single gesture.
// Capture Space + primary drag before orbit takes the pointer.
controls.touches.TWO=T.TOUCH.DOLLY_PAN
let space=false, panPointer=null
function endPan(){
  const id=panPointer?.pointerId
  panPointer=null
  if(id!=null && canvas.hasPointerCapture(id))canvas.releasePointerCapture(id)
}
function releaseSpace(){
  space=false
  endPan()
}
window.addEventListener('keydown',e=>{
  if(e.code!=='Space'||e.altKey||e.ctrlKey||e.metaKey||e.defaultPrevented)return
  if(e.target!==canvas && !(e.target===document.body && canvas.matches(':hover')))return
  e.preventDefault()
  if(!e.repeat)space=true
})
window.addEventListener('keyup',e=>{if(e.code==='Space')releaseSpace()})
window.addEventListener('blur',releaseSpace)
canvas.addEventListener('blur',releaseSpace)
document.addEventListener('visibilitychange',releaseSpace)
canvas.addEventListener('pointerdown',e=>{
  if(!space||e.pointerType!=='mouse'||e.button!==0||!controls.enabled)return
  e.stopImmediatePropagation()
  canvas.focus({preventScroll:true})
  canvas.setPointerCapture(e.pointerId)
  panPointer=e
},true)
canvas.addEventListener('pointermove',e=>{
  if(e.pointerId!==panPointer?.pointerId)return
  controls.pan(e.clientX-panPointer.clientX,e.clientY-panPointer.clientY)
  panPointer=e
})
canvas.addEventListener('pointerup',e=>{if(e.pointerId===panPointer?.pointerId)endPan()})
for(const type of ['pointercancel','lostpointercapture']){
  canvas.addEventListener(type,e=>{if(e.pointerId===panPointer?.pointerId)releaseSpace()})
}
controls.zoomSpeed=.65
const player=playback($('stage'),()=>{
  // Only moving bases need a new footprint. Orbiting reuses the depth map.
  if(['human','dog','waterfront'].includes(kind))lightPreview.update()
  draw()
},controls)
const adviseSegments=segmentPanel(()=>({catalog,kind,params,root,make:factories[kind],camera,height:canvas.height}))
function draw(){
  // Keep the markings distinct from the face even on a 3 m × 5 mm clock.
  // At the closest zoom the rim is still over a third of the distance away.
  const near=kind==='clock'?controls.getDistance()*.2:.001
  if(camera.near!==near){
    camera.near=near
    camera.updateProjectionMatrix()
  }
  if(root)renderer.render(scene,camera)
  adviseSegments()
}
// The apparent model translation is the opposite of the pan. Normalise
// by the distance before each change so opposite finger movements in a
// pinch cancel even when OrbitControls changes the zoom between events.
const target=controls.target.clone(), shift=new T.Vector3()
let lastDistance=controls.getDistance()
controls.addEventListener('change',()=>{
  shift.subVectors(target,controls.target)
  const pan=root && !exportsPending && lastDistance && shift.lengthSq()>1e-14 && player.pan(shift.divideScalar(lastDistance))
  target.copy(controls.target)
  lastDistance=controls.getDistance()
  if(!pan)draw()
})
canvas.onkeydown=e=>{
  const delta={ArrowLeft:[-.12,0],ArrowRight:[.12,0],ArrowDown:[0,.12],ArrowUp:[0,-.12]}[e.key]
  if(!delta)return
  e.preventDefault()
  if(space)return controls.pan(Math.sign(delta[0])*24,Math.sign(delta[1])*24)
  const orbit=new T.Spherical().setFromVector3(camera.position.clone().sub(controls.target))
  orbit.theta+=delta[0];orbit.phi+=delta[1]
  camera.position.setFromSpherical(orbit.makeSafe()).add(controls.target)
  controls.update()
}
function frame(bounds){
  endPan()
  player.resetPan()
  bounds??=new T.Box3().setFromObject(root,true)
  const size=bounds.getSize(new T.Vector3())
  bounds.getCenter(controls.target)
  const dogs=kind==='dog'
  // A long suspension leaves little of the shade visible at the usual distance.
  const tallPendant=kind==='lamp' && (params.style??'pendant')==='pendant' && size.y>4*size.x
  const strand=(kind==='oktoberfest'&&['hops','bunting','arch'].includes(params.piece)) || (kind==='winter'&&['lights','garland'].includes(params.piece)) || (kind==='summer'&&['flags','garland'].includes(params.piece))
  const distance=kind==='human'||strand?1.95:tallPendant?1.8:2.65
  let d=dogs?Math.max(size.y,(size.z*.75+size.x*.65)/camera.aspect)*1.95:Math.max(size.y,size.x/camera.aspect,size.z)*distance
  const eyes=partBox(root,'Eyes')
  $('face').hidden=!eyes
  $('face').setAttribute('aria-pressed',String(close))
  if(eyes&&close){
    eyes.getCenter(controls.target)
    controls.target.add(new T.Vector3(0,-.02,-.07))
    d=.62/Math.min(1,camera.aspect)
  }
  const lying=kind==='spoon'||kind==='scoop'
  const flat=(kind==='newYear'&&params.piece==='confetti')||(kind==='belongings'&&(['napkin','phone','bowl'].includes(params.item)||params.hanging==='no'))||kind==='coaster'||kind==='strainer'||kind==='slab'||(kind==='toolMat'&&params.layout==='bare')
  const view=kind==='waterfront'&&['quay','harbour'].includes(params.item)?new T.Vector3(0,0,.81):kind==='loftBed'?new T.Vector3(.45,.32,1):dogs?new T.Vector3(-.78,.3,.68):kind==='belongings'&&!flat&&['coat','scarf'].includes(params.item)?new T.Vector3(1,.19,.5):lying?new T.Vector3(-.67,.76,.31):flat?new T.Vector3(-.22,.84,.63):new T.Vector3(-.32,kind==='loungeTable'||kind==='sofa'?.34:.19,1)
  // A ceiling is seen from the floor.
  if(kind==='cofferedCeiling')view.set(-.31,-1,.69)
  camera.position.copy(controls.target).add(view.multiplyScalar(d))
  controls.minDistance=.35*d;controls.maxDistance=4*d
  target.copy(controls.target)
  controls.update()
  draw()
}
$('reset').onclick=()=>{close=false;frame()}
$('face').onclick=()=>{close=!close;frame()}
function resize(){
  renderer.setSize(canvas.clientWidth,canvas.clientHeight,false)
  camera.aspect=canvas.clientWidth/canvas.clientHeight
  camera.updateProjectionMatrix()
  if(root){
    // Retain the orbit and zoom when Edit reveals the sidebar.
    const offset=camera.position.clone().sub(controls.target).divideScalar(controls.maxDistance)
    frame()
    camera.position.copy(controls.target).addScaledVector(offset,controls.maxDistance)
    controls.update()
    draw()
  }
}
let mounted, lightPreview
function mount(model,reset=true){
  player.load(kind,params,model,motion.matches)
  mounted=model
  const old=root
  if(old)scene.remove(old)
  root=model.root
  scene.add(root)
  const bounds=new T.Box3().setFromObject(root,true)
  const clear=lightPreview.mount(root,bounds,kind,params)
  $('stage').style.color=clear?'white':''
  $('reset').style.color=$('face').style.color='#232822'
  $('source').style.color=clear?'#ffd4ad':''
  if(reset)frame(bounds);else draw()
  // Last, so that the next model can use the shaders of the one before it.
  old?.traverse(m=>{
    if(m.isInstancedMesh)m.dispose()
    m.geometry?.dispose()
    for(const material of [m.material].flat()){
      material?.map?.dispose()
      material?.roughnessMap?.dispose()
      material?.transmissionMap?.dispose()
      material?.normalMap?.dispose()
      material?.specularIntensityMap?.dispose()
      material?.emissiveMap?.dispose()
      material?.dispose()
    }
  })
}
let page, link, copied, invalid=false, exportsPending=0
let draft={kind:'clock',options:{diameter:.32}}
$('share').onclick=async()=>{
  const url=link
  try{
    await navigator.clipboard.writeText(url)
    if(url!==link)return
    $('share').querySelector('span').textContent='Link copied'
    clearTimeout(copied)
    copied=setTimeout(()=>$('share').querySelector('span').textContent='Copy link',2200)
  }catch{
    if(url!==link)return
    const dialog=$('manual-link'), input=dialog.querySelector('input')
    input.value=url
    dialog.showModal()
    input.select()
  }
}

function describe(update=true){
  invalid=false
  const local=kind==='human' && photoSkin
  const hash=local?'#tools':modelHash(catalog,kind,params,active)
  link=local?null:location.origin+location.pathname+hash
  $('share').disabled=!!local
  $('share').querySelector('span').textContent='Copy link'
  $('private').hidden=!local
  if(page==='tools')draft={kind,options:{...params},photo:photoSkin}
  // Keep the address of the last successful render. A slider drag edits
  // one history entry, and no photo pixels or file names enter history.
  if(update && page!=='viewer' && location.hash!==hash)history.replaceState({page},'',hash)
  $('kind').value=kind
  $('title').textContent=active?.name ?? $('kind').selectedOptions[0].textContent
  $('source').textContent=active?'SAVED GLB':'GENERATED'
  $('recipe').textContent=JSON.stringify({kind,options:params},null,2)
  $('copy').textContent='Copy JSON'
  for(const [i,b] of [...$('saved').children].entries())b.setAttribute('aria-pressed',String(catalog.saved[i]===active))
}
const hint='Drag to orbit · Space + drag or two fingers to pan · Scroll or pinch to zoom'
const motion=matchMedia('(prefers-reduced-motion: reduce)')
motion.addEventListener('change',()=>{
  if($('download').disabled)return
  player.stop()
  if(kind==='winter'&&!active)generate(false)
  else if(mounted && (kind==='lamp'||kind==='winter'||kind==='newYear'||kind==='human'||kind==='espresso'))player.load(kind,params,mounted,motion.matches)
})
function generate(reset=true,update=true){
  player.stop()
  let made
  try{
    params=settings(catalog,kind,params)
    const options=kind==='human'&&photoSkin?{...params,skinMap:photoSkin}:params
    made=factories[kind](options,kind==='winter'?{reducedMotion:motion.matches}:undefined)
  }
  catch(e){
    // Sizes that do not fit together. Keep the last model and its recipe.
    if(!(e instanceof RangeError))throw e
    invalid=true
    status.textContent=e.message
    return
  }
  // Light passes through the drink on screen. The saved file gets the materials of a GLB.
  made.live?.({detail:innerWidth<700?'light':'full'})(2,{tilt:[0,0]})
  status.textContent=kind==='winter'&&motion.matches?hint+' · Reduced motion turns lights off':hint
  active=null
  mount(made,reset)
  describe(update)
  return true
}
// Move the options that a limit depends on along with the slider.
function follow(p,value){
  const [end,extra]=value<p.default?[p.min,p.minWith]:[p.max,p.maxWith]
  for(const key of Object.keys({...p.minWith,...p.maxWith})){
    const start=catalog.recipes[kind].parameters[key].default
    const x=start+((extra?.[key]??start)-start)*(value-p.default)/(end-p.default)
    params[key]=Math.round(x*1e4)/1e4
    const input=$('option-'+key)
    input.value=params[key]*1000
    input.previousElementSibling.querySelector('output').textContent=input.value+' mm'
  }
}
// Options that need another choice first, such as the height of a seat, rest until it is made.
function enable(){
  if(kind==='human'){
    const dress=params.bottom==='dress', skirted=dress || params.bottom==='skirt'
    $('shirt-help').hidden=params.shirt!=='none'
    $('trousers-help').hidden=params.trousers!=='none' || skirted
    $('bottom-help').hidden=!dress
    $('jacket-help').hidden=(params.jacket??'none')==='none'
    // A dress is one garment with its bodice, and a jacket is worn over a top. Both need a colour there.
    $('option-shirt').querySelector('option[value="none"]').disabled=dress || (params.jacket??'none')!=='none'
  }
  const defs=catalog.recipes[kind].parameters
  for(const [key,{when={}}] of Object.entries(defs)){
    const input=$('option-'+key)
    // The standing rig also uses the seat height in its temporary Sit action.
    if(kind==='human' && key==='seat' && params.skeleton==='humanoid' && (params.stand??'flat')==='flat'){
      input.disabled=false
      continue
    }
    if(kind==='human' && key==='metal'){
      input.disabled=(params.ring??'none')==='none' && (params.bracelet??'none')==='none' && (params.watch??'none')==='none'
      continue
    }
    if(kind==='human' && key==='headphones' && input){
      const over=input.querySelector('option[value="over-ear"]')
      if(over)over.disabled=(params.hat??'none')!=='none'
    }
    if(input)input.disabled=Object.entries(when).some(([other,choices])=>!choices.includes(params[other]??defs[other].default))
  }
}
// A narrow machine fits a single group. Keep that choice when widened
// again, so a user-selected single group survives edits and sharing.
function fitGroups(){
  const input=$('option-groups')
  const single=espressoPoints({width:params.width}).groups.length===1
  input.querySelector('option[value="2"]').disabled=single
  if(single){
    params.groups=1
    input.value='1'
  }
}
function fields(){
  $('skin-tools').hidden=kind!=='human'
  $('plain-skin').hidden=!photoSkin
  params=settings(catalog,kind,params)
  const bench=kind==='banquette'
  const container=$('fields')
  container.replaceChildren()
  const defs=catalog.recipes[kind].parameters
  for(const [key,p] of Object.entries(defs)){
    const value=params[key], shelfSize=kind==='glassShelf' && key==='height'
    if(key==='second'){
      const toggle=document.createElement('label')
      toggle.textContent='Second hand'
      const check=document.createElement('input')
      check.type='checkbox'
      check.id='second-hand'
      check.checked=value!==null
      check.onchange=()=>{
        params.second=check.checked?p.default:null
        fields()
        generate(false)
        $('second-hand').focus()
      }
      toggle.append(check)
      container.append(toggle)
      if(!check.checked)continue
    }
    const choices=p.type==='finish'?catalog.finishes:kind==='bottle' && key==='closure'?bottleClosures(params.shape):p.enum
    const label=document.createElement('label')
    if(p.type==='colour'){
      const input=document.createElement('input')
      input.type='color'
      input.id='option-'+key
      input.value=value
      input.oninput=()=>{params[key]=input.value;generate(false)}
      label.append(key==='colour'?'Colour':'Foam colour',input)
      container.append(label)
      continue
    }
    label.textContent=key==='ticks'?'Minute marks':(key.charAt(0).toUpperCase()+key.slice(1)).replace(/(?<=.)[A-Z]/g,c=>' '+c.toLowerCase())
    const input=document.createElement(p.type==='text'?'textarea':choices?'select':'input')
    input.id='option-'+key
    if(kind==='human' && key==='detail')label.textContent='Whole figure detail'
    if(kind==='human' && key==='bottom')label.textContent='Lower garment'
    if(kind==='human' && key==='shoeEU')label.textContent='Shoe size (EU)'
    if(kind==='human' && key==='shoeSize')label.textContent='Relative shoe size'
    if(p.type==='text'){
      input.value=value
      input.maxLength=p.max
      label.htmlFor=input.id
      container.append(label,input)
      // Draw a moment after the last key, so that typing stays quick.
      let wait
      const use=()=>{
        clearTimeout(wait)
        // A model picked in the meantime keeps its own text.
        if(page!=='tools' || !input.isConnected || params[key]===input.value)return
        params[key]=input.value
        generate(kind==='newYear')
      }
      input.oninput=()=>{clearTimeout(wait);wait=setTimeout(use,250)}
      input.onchange=use
    }else if(choices){
      for(const choice of choices)input.add(new Option(choice==='none'?'None':key==='ticks'?(choice===60?'On':'Off'):String(choice).replace(/[A-Z]/g,c=>' '+c.toLowerCase()),choice))
      if(kind==='human' && key==='shoeEU'){
        for(const option of input.options)option.text=option.value==='0'?'Relative':`EU ${option.value}`
      }
      input.value=value
      label.append(input)
      container.append(label)
      if(kind==='human' && ['shirt','trousers','bottom','jacket'].includes(key)){
        const help=document.createElement('div')
        help.id=key+'-help'
        help.textContent=key==='jacket'
          ? 'Worn over the shirt. The top shows at the neck and in the opening.'
          : key==='bottom'
          ? 'Shirt, Top and Pattern choose the colour and cut of the whole dress.'
          : key==='trousers'
          ? 'Fitted briefs stay on. Muscle shapes the exposed thighs and calves.'
          : `With no shirt, Figure shows a sports bra below ${bareChestFrom*100}% and a bare chest from ${bareChestFrom*100}%.`
        input.setAttribute('aria-describedby',help.id)
        container.append(help)
      }
      input.onchange=()=>{
        params[key]=choices.find(choice=>String(choice)===input.value)
        if(kind==='human' && (key==='shoes'||key==='shoeStyle') && (params.shoes==='none'||params.shoeStyle==='classic')){
          params.shoeEU=0
          $('option-shoeEU').value='0'
        }
        if(kind==='human' && (key==='bottom' && params.bottom==='dress' || key==='jacket' && params.jacket!=='none') && params.shirt==='none'){
          params.shirt=defs.shirt.default
          $('option-shirt').value=params.shirt
        }
        if(bench && key==='bays'){
          delete params.length
          fields()
          $('option-bays').focus()
          generate()
          return
        }
        const newStyle=kind==='spoon' && key==='style'
        if(newStyle){
          delete params.length
          fields()
          $('option-style').focus()
        }
        // Each shape, closure or shelf count starts at its own nominal height.
        const natural=(kind==='bottle' && ['shape','closure'].includes(key)) || (kind==='glassShelf' && key==='shelves')
        if(natural || (kind==='glass' && key==='shape')){
          delete params.height
          if(kind==='bottle' && !bottleClosures(params.shape).includes(params.closure))delete params.closure
          fields()
          $('option-'+key).focus()
        }
        // The level of detail picks the sides until they are chosen.
        if(kind==='coaster' && key==='detail'){
          delete params.segments
          fields()
          $('option-detail').focus()
        }
        if(kind==='drink' && key==='glass'){
          delete params.height
          fields()
          $('option-glass').focus()
        }
        // Every kind of foam starts with its own thickness and colour.
        if(kind==='drink' && key==='top'){
          delete params.foam
          delete params.foamColour
          fields()
          $('option-top').focus()
        }
        enable()
        generate(natural || newStyle || (kind==='waterfront' && key==='item') || (['winter','summer','oktoberfest','newYear'].includes(kind) && ['piece','bays'].includes(key)) || (kind==='lamp' && key==='style') || (kind==='snacks' && ['food','serving'].includes(key)) || key==='layout' || key==='stand' && kind==='chalkboard' || kind==='glass')
      }
    }else{
      const k=p.integer?1:1000
      input.type='range'
      input.step=kind==='bottle' && key==='height' ? .1 : key==='height' && kind==='shaker' ? .5 : p.unit==='ratio' ? 10 : kind==='mug' && (p.max<.03 || key==='attachment') ? .1 : ['mug','saucer','jug','bean','spoon','bell','drink'].includes(kind) && !p.integer ? .5 : kind==='board' && p.max<=.03 ? .5 : 1
      input.min=shelfSize?Math.round(shelfHeight(params.shelves,true)*k):p.min*k
      input.max=p.maxRatioOfDiameter?(params.diameter??defs.diameter.default)*500:p.max*k
      if(bench && key==='length'){
        input.min=450*params.bays
        input.max=900*params.bays
        input.step=.25
      }
      input.value=value===null?-1:value*k
      if(value!==null && Math.abs(Number(input.value)-value*k)>1e-6){
        input.step='any'
        input.value=value*k
      }
      const output=document.createElement('output')
      label.htmlFor=input.id
      label.append(output)
      container.append(label,input)
      const show=()=>{output.textContent=input.value==='-1'?'Off':p.unit==='ratio'?input.value/10+' %':input.value+(p.integer?'':' mm')}
      show()
      input.oninput=()=>{
        params[key]=p.nullable&&input.value==='-1'?null:Number(input.value)/k
        if(key==='diameter' && defs.depth?.maxRatioOfDiameter){
          const depth=$('option-depth')
          depth.max=Math.floor(params.diameter*500)
          if(params.depth>params.diameter/2){params.depth=Number(depth.value)/1000;depth.previousElementSibling.querySelector('output').textContent=depth.value+' mm'}
        }
        if(kind==='espresso' && key==='width')fitGroups()
        if(kind==='mug' && key==='height')follow(p,params.height)
        show()
        generate(false)
      }
      if(!p.integer || key==='count' || key==='scatter')input.onchange=()=>frame()
    }
  }
  if(kind==='espresso')fitGroups()
  enable()
}
$('random-skin').onclick=()=>{
  photoSkin=null
  params={...params,complexion:'random',seed:Math.floor(Math.random()*65536),freckles:Math.round(100*Math.max(0,Math.random()*1.6-.8))/100,moles:Math.floor(Math.random()*6),blotches:Math.round(20+60*Math.random())/100}
  close=true
  fields()
  generate()
}
$('photo-skin').onclick=()=>photoDialog(map=>{photoSkin=map;close=true;fields();generate();status.textContent='Skin made from photos. It is in the GLB you download, not in the recipe.'})
$('plain-skin').onclick=()=>{photoSkin=null;fields();generate(false)}
$('kind').onchange=()=>{
  photoSkin=null
  kind=$('kind').value
  params=kind==='glass'?{shape:'ipa',height:.17}:{}
  fields()
  generate()
}
$('download').onclick=async()=>{
  player.stop()
  exportsPending++
  $('play').disabled=$('animation').disabled=true
  try{
    const link=document.createElement('a')
    link.download=active?.path.split('/').pop() ?? kind+'.glb'
    let blob
    if(active){
      const response=await fetch(asset(active.path))
      if(!response.ok)throw Error('Missing GLB')
      blob=await response.blob()
    }else{
      const bytes=await new GLTFExporter().parseAsync(kind==='drink'?drink(params).root:root,{binary:true,animations:root.animations})
      blob=new Blob([bytes],{type:'model/gltf-binary'})
    }
    link.href=URL.createObjectURL(blob)
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    link.click()
  }catch{status.textContent='Export failed. Try another recipe.'}
  finally{$('play').disabled=$('animation').disabled=--exportsPending>0}
}
$('copy').onclick=async()=>{
  try{await navigator.clipboard.writeText($('recipe').textContent);$('copy').textContent='Copied'}
  catch{$('copy').textContent='Select the JSON above to copy'}
}
async function start(){
  const response=await fetch(asset('./catalog.json'))
  if(!response.ok)throw Error('Missing catalog')
  catalog=await response.json()
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true})
  renderer.setPixelRatio(Math.min(2,devicePixelRatio))
  renderer.toneMapping=T.ACESFilmicToneMapping
  lightPreview=studioLight(renderer,scene)
  resize()
  // A direct link only needs its own preset. Build the thumbnail list on
  // the first library visit, using the same cached GLBs for later visits.
  const loader=new GLTFLoader(), files=new Map()
  function saved(entry){
    if(!files.has(entry))files.set(entry,loader.loadAsync(asset(entry.path)).catch(error=>{
      files.delete(entry) // Returning to the library must retry a failed download.
      throw error
    }))
    return files.get(entry)
  }
  let selected=catalog.saved[0], visit=0
  function show(entry,glb){
    active=entry
    kind=entry.kind
    params=settings(catalog,kind,entry.options)
    const copy=clone(glb.scene)
    copy.traverse(m=>{if(m.isMesh){m.geometry=m.geometry.clone();m.material=m.material.clone()}})
    mount({root:copy,clips:glb.animations})
  }
  // Keep the catalog order and entry identity intact, even when filtered.
  const groups=[
    ['Kitchen','Coffee equipment','espresso grinder jug bean'],
    ['Kitchen','Tableware','mug saucer spoon'],
    ['Bar','Drinks & glasses','glass drink bottle'],
    ['Bar','Snacks','snacks'],
    ['Bar','Bar tools','shaker jigger strainer scoop corkscrew coaster toolMat'],
    ['Bar','Equipment','fridge glassShelf taps bell chalkboard'],
    ['Exterior','Waterfront','waterfront'],
    ['Interior','Furniture','sofa stool banquette loungeTable loftBed belongings'],
    ['Interior','Plants','palm'],
    ['Interior','Decor & lighting','clock lamp winter summer oktoberfest newYear gramophone'],
    ['Interior','Materials','board slab'],
    ['Interior','Panelling & ceilings','counterFront cofferedCeiling'],
    ['Characters','People','human'],
    ['Characters','Animals','dog']
  ]
  const paths=new Map(catalog.saved.map(entry=>[entry,
    groups.find(([, ,kinds])=>kinds.split(' ').includes(entry.kind))??['Other','Unclassified']
  ]))
  const category=$('category'), sub=$('subcategory')
  function choices(select,label,values){
    select.replaceChildren(new Option(label,''),...[...new Set(values)].map(v=>new Option(v,v)))
  }
  choices(category,'All models',[...paths.values()].map(path=>path[0]))
  function filter(){
    for(const [i,button] of [...$('saved').children].entries()){
      const [group,section]=paths.get(catalog.saved[i])
      button.hidden=!!category.value && (category.value!==group || !!sub.value && sub.value!==section)
    }
    $('scroll-panel').scrollTop=0
  }
  category.onchange=()=>{
    choices(sub,'All sections',[...paths.values()].filter(path=>path[0]===category.value).map(path=>path[1]))
    sub.disabled=!category.value
    filter()
  }
  category.onchange()
  sub.onchange=filter
  function locate(entry){
    const [group,section]=paths.get(entry)
    $('location').textContent=group+' › '+section+' › '+entry.name
    const button=$('saved').children[catalog.saved.indexOf(entry)]
    if(button.hidden){
      category.value=group
      category.onchange()
      sub.value=section
      filter()
    }
    button.scrollIntoView({block:'nearest'})
  }
  function library(files){
    for(const [i,entry] of catalog.saved.entries()){
      show(entry,files[i])
      const img=new Image()
      img.alt=''
      const thumb=document.createElement('canvas')
      thumb.width=thumb.height=180
      const side=Math.min(canvas.width,canvas.height)*.78
      thumb.getContext('2d').drawImage(canvas,(canvas.width-side)/2,(canvas.height-side)/2,side,side,0,0,180,180)
      img.src=thumb.toDataURL()
      const button=document.createElement('button')
      button.append(img,entry.name)
      button.onclick=()=>{
        selected=entry
        show(entry,files[i])
        describe()
        locate(entry)
      }
      $('saved').append(button)
    }
  }
  function layout(next){
    page=next
    document.body.classList.toggle('viewer',page==='viewer')
    $('customize').hidden=page!=='library'
    $('scroll-panel').scrollTop=0
    $('collection').hidden=page!=='library'
    $('generator').hidden=page!=='tools'
    $('edit').hidden=page!=='viewer'
    $('link-error').hidden=true
    for(const a of document.querySelectorAll('.sections a')){
      if(a.hash==='#'+page)a.setAttribute('aria-current','page')
      else a.removeAttribute('aria-current')
    }
    window.scrollTo(0,0)
    resize()
  }
  async function navigate(mode){
    player.clear()
    const current=++visit, hash=location.hash
    const direct=hash && hash!=='#tools' && hash!=='#library'
    $('share').disabled=$('download').disabled=$('customize').disabled=$('edit').disabled=true
    $('stage').ariaBusy='true'
    link=null
    close=false
    photoSkin=null
    let model
    try{
      model=direct?readModel(catalog,hash):null
      const tools=hash==='#tools' || (direct && mode==='tools')
      const gallery=!tools && (!direct || mode==='library')
      layout(tools?'tools':gallery?'library':'viewer')
      if(gallery && !$('saved').childElementCount){
        const files=await Promise.all(catalog.saved.map(saved))
        if(current!==visit)return
        library(files)
      }
      if(gallery || model?.entry){
        const entry=model?.entry??selected
        const glb=await saved(entry)
        if(current!==visit)return
        selected=entry
        show(entry,glb)
        status.textContent=hint
        describe(false)
        if(gallery)locate(entry)
      }else{
        const recipe=model??draft
        kind=recipe.kind
        params=settings(catalog,kind,recipe.options)
        if(!model)photoSkin=draft.photo
        if(tools)fields()
        if(!generate(true,false))throw Error('Incompatible recipe')
      }
      $('download').disabled=$('customize').disabled=$('edit').disabled=false
      $('stage').ariaBusy='false'
    }catch{
      if(current!==visit)return
      layout('viewer')
      const alert=$('link-error')
      alert.querySelector('p').textContent=direct && !model?.entry
        ?'The link is incomplete, invalid or from an unsupported version.'
        :'The model could not be loaded. Check your connection and try again.'
      $('stage').ariaBusy='false'
      alert.hidden=false
      alert.querySelector('a').focus()
    }
  }
  // Following the same hash again does not fire popstate.
  $('link-error').querySelector('a').onclick=()=>{
    if(location.hash==='#library')navigate()
  }
  function edit(){
    history.pushState({page:'tools'},'','#tools')
    layout('tools')
    fields()
    generate(false)
    $('kind').focus({preventScroll:true})
  }
  $('customize').onclick=$('edit').onclick=edit
  // Same-tab history entries know which section was open. A copied URL
  // always starts in the viewer, even when it came from the editor.
  window.addEventListener('popstate',event=>navigate(event.state?.page))
  const previous=resume()
  await navigate(previous?.page)
  if(previous && visit===1 && !$('download').disabled){
    close=previous.close
    frame()
    camera.position.fromArray(previous.offset).multiplyScalar(controls.maxDistance).add(controls.target)
    controls.update()
    $('scroll-panel').scrollTop=previous.scroll
  }
  watchUpdates(previous,()=>{
    if(photoSkin || draft.photo)return 'Väntar medan du använder en fotobaserad hud.'
    if(exportsPending)return 'Vänta på exporten.'
    if(invalid || $('download').disabled)return 'Välj en giltig modell först.'
  },()=>({
    page,hash:new URL(link).hash,close,scroll:$('scroll-panel').scrollTop,
    offset:camera.position.clone().sub(controls.target).divideScalar(controls.maxDistance).toArray()
  }))
  new ResizeObserver(resize).observe(canvas)
}
await start()

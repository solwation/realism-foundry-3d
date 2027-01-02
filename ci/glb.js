// Reload an exported model and report everything a consumer would trip over.
import { Box3, Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import validator from 'gltf-validator'
import { pixelRows } from './pixels.js'

export async function inspect(bytes) {
  const problems = []
  const report = await validator.validateBytes(new Uint8Array(bytes), { maxIssues: 20 })
  for (const { severity, code, message, pointer } of report.issues.messages) {
    // Bones and skinned meshes share one parent here, so moving that parent moves both.
    if (severity < 2 && code !== 'NODE_SKINNED_MESH_NON_ROOT') problems.push(`${code} ${pointer}: ${message}`)
  }
  const { scene, animations } = await new GLTFLoader().register(pixelRows).parseAsync(Uint8Array.from(bytes).buffer, '')
  const meshes = []
  scene.updateMatrixWorld(true)
  scene.traverse(mesh => {
    if (!mesh.isMesh) return
    meshes.push(mesh)
    if (mesh.isSkinnedMesh) {
      let top = mesh.skeleton.bones[0]
      while (top.parent?.isBone) top = top.parent
      if (top.parent !== mesh.parent) problems.push(mesh.name + ': bones elsewhere than the mesh')
    }
    const { position, normal } = mesh.geometry.attributes, { index } = mesh.geometry
    const fail = text => problems.push(mesh.name + ': ' + text)
    if (!position?.count) return fail('no vertices')
    if (!position.array.every(Number.isFinite)) fail('non-finite position')
    if (!normal) fail('no normals')
    else {
      const v = new Vector3()
      let bad = 0
      for (let i = 0; i < normal.count; i++) if (Math.abs(v.fromBufferAttribute(normal, i).length() - 1) > .01) bad++
      if (bad) fail(bad + ' normals without unit length')
    }
    const count = index ? index.count : position.count
    if (!count || count % 3) fail('incomplete triangles')
    if (index && index.array.some(i => i >= position.count)) fail('index outside the vertices')
    const { material } = mesh
    if (!material?.isMeshStandardMaterial) fail('missing PBR material')
    else if (![material.roughness, material.metalness].every(n => n >= 0 && n <= 1)) fail('roughness or metalness outside 0–1')
  })
  if (!meshes.length) problems.push('no meshes')
  const bounds = new Box3().setFromObject(scene, true), size = bounds.getSize(new Vector3())
  // A tree may be 30 m tall, and is wide too.
  if (!size.toArray().every(n => n > .001 && n < 50)) problems.push('unlikely size in metres: ' + size.toArray())
  return { problems, meshes, bounds, size, scene, animations }
}

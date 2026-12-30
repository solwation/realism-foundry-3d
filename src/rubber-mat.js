import { BoxGeometry, ExtrudeGeometry, Group, Mesh, MeshStandardMaterial, Shape } from 'three'

// Six millimetres of black rubber. The bar tool mat has raised ribs, the shelf a flat liner.
export function rubberMat(detail, width = .26, depth = .13, ridged = true) {
  const root = new Group(), low = detail === 'low'
  root.name = ridged ? 'Tool mat' : 'Shelf liner'
  function add(name, geometry, material) {
    const mesh = new Mesh(geometry, material)
    mesh.name = name
    root.add(mesh)
    return mesh
  }
  const rubber = new MeshStandardMaterial({ name: 'Rubber', color: ridged ? 0x1a1a1a : 0x151210, roughness: .78 })
  add('Base', new BoxGeometry(width, .006, depth).translate(0, .003, 0), rubber)
  if (!ridged) return root
  const ribs = new MeshStandardMaterial({ name: 'Ribbed rubber', color: 0x262626, roughness: .78 })
  const cross = new Shape()
  cross.moveTo(-.006, 0)
  cross.lineTo(-.006, .001)
  cross.quadraticCurveTo(-.006, .002, -.005, .002)
  cross.lineTo(.005, .002)
  cross.quadraticCurveTo(.006, .002, .006, .001)
  cross.lineTo(.006, 0)
  const span = depth - .01, count = Math.floor((width - .012) / .04)
  const ridge = low ? new BoxGeometry(.012, .002, span).translate(0, .001, 0)
    : new ExtrudeGeometry(cross, { depth: span, bevelEnabled: false, curveSegments: 3 }).translate(0, 0, -span / 2)
  for (let i = -count; i <= count; i++) add('Ridge', ridge, ribs).position.set(i * .02, .006, 0)
  return root
}

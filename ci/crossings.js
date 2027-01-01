import { Box3, Ray, Vector3 } from 'three'

// Where one drawn surface passes through another, for the tests of clothes.

/** Every vertex as it is drawn, with the live expressions and the bones. */
export function drawn(mesh) {
  let top = mesh
  while (top.parent) top = top.parent
  top.updateMatrixWorld(true)
  return Array.from({ length: mesh.geometry.attributes.position.count }, (_, i) => mesh.getVertexPosition(i, new Vector3()))
}

/** Every triangle of a mesh as it is drawn, with its box, or only those with a vertex in the set. */
export function triangles(mesh, only) {
  const at = drawn(mesh), { array } = mesh.geometry.index, list = []
  for (let t = 0; t < array.length; t += 3) {
    const ids = [...array.subarray(t, t + 3)]
    if (only && !ids.some(i => only.has(i))) continue
    const corners = ids.map(i => at[i])
    list.push([corners, new Box3().setFromPoints(corners)])
  }
  return list
}
/** How many of the first triangles pass through the others. */
export function crossings(some, others) {
  const ray = new Ray(), at = new Vector3(), reach = some.reduce((all, [, box]) => all.union(box), new Box3())
  const near = others.filter(([, box]) => box.intersectsBox(reach))
  const through = (edges, [a, b, c]) => edges.some((from, k) => {
    const to = edges[(k + 1) % 3]
    ray.origin.copy(from); ray.direction.subVectors(to, from).normalize()
    return ray.intersectTriangle(a, b, c, false, at) && at.distanceTo(from) < to.distanceTo(from)
  })
  return some.filter(([t, box]) => near.some(([c, room]) => room.intersectsBox(box) && (through(t, c) || through(c, t)))).length
}

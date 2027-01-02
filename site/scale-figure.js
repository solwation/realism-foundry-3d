import { Mesh, MeshBasicMaterial, Shape, ShapeGeometry } from 'three'

// Half an outline of a person standing at ease, from the crown of the head to between the feet: metres from the middle and from the floor.
const half = [[0, 1.75], [.05, 1.74], [.083, 1.69], [.086, 1.62], [.07, 1.55], [.048, 1.51], [.05, 1.46], [.12, 1.43], [.19, 1.4], [.222, 1.33], [.236, 1.18], [.252, 1.02],
  [.266, .86], [.272, .78], [.252, .74], [.232, .8], [.215, .95], [.194, 1.1], [.18, 1.22], [.165, 1.06], [.17, .92], [.168, .78], [.15, .5], [.13, .3], [.115, .1], [.15, .03], [.15, 0], [.06, 0], [.05, .1], [.035, .46], [.012, .8]]

/**
 * A plain figure of a 1.75 m person, always turned to the camera, to compare something large with.
 * It belongs to the Studio's picture and never to the model.
 */
export function scaleFigure() {
  const shape = new Shape()
  for (const [i, [x, y]] of [...half, ...half.slice(1).reverse().map(([x, y]) => [-x, y])].entries()) i ? shape.lineTo(x, y) : shape.moveTo(x, y)
  const figure = new Mesh(new ShapeGeometry(shape), new MeshBasicMaterial({ color: 0x7c827c, toneMapped: false }))
  figure.name = 'Scale figure'
  figure.onBeforeRender = (renderer, scene, camera) => {
    figure.rotation.y = Math.atan2(camera.position.x - figure.position.x, camera.position.z - figure.position.z)
    figure.updateMatrixWorld()
  }
  return figure
}

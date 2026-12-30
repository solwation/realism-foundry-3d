import { Color } from 'three'

// The bar's grid of shaded patches. Patterns are cut in mm and assembled in metres.
export class Form {
  position = []
  colours = []
  index = []

  patch(tint, cols, rows, vertex) {
    const color = new Color(tint)
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
      const [x, y, z, shade = 1] = vertex(i / cols, j / rows), n = this.position.length / 3
      this.position.push(x / 1000, y / 1000, z / 1000)
      this.colours.push(color.r * shade, color.g * shade, color.b * shade)
      if (i && j) this.index.push(n - cols - 2, n - cols - 1, n, n - cols - 2, n, n - 1)
    }
  }
}

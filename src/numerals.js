import { Path, Shape } from 'three'

// Original lining figures. Coordinates run from 0 to 60 across and 0 to 100
// down. Each segment ends at its last pair, with an optional quadratic control
// point before it. The first path is the silhouette, the others are counters.
const figures = [
  [
    [[30,0],[60,0,60,50],[60,100,30,100],[0,100,0,50],[0,0,30,0]],
    [[30,7],[17,7,17,50],[17,93,30,93],[43,93,43,50],[43,7,30,7]]
  ],
  [
    [[5,98],[5,92],[22,89],[22,17],[6,22],[5,16],[36,1],[39,1],[39,89],[55,92],[55,98]]
  ],
  [
    [[1,98],[1,91],[42,50,42,27],[42,10,26,10],[14,10,6,26],[0,23],[7,0,31,0],[59,0,59,25],
      [59,44,40,61],[15,84],[47,84],[54,72],[60,72],[56,98]]
  ],
  [
    [[3,21],[10,0,32,0],[56,0,56,20],[56,37,35,45],[60,47,60,68],[60,100,23,100],[1,100,1,88],
      [1,81,8,81],[12,81,17,88],[21,93,27,93],[42,93,42,71],[42,51,15,51],[15,45],[39,40,39,23],
      [39,10,27,10],[15,10,8,24]]
  ],
  [
    [[33,98],[33,73],[0,73],[0,65],[43,1],[49,1],[49,62],[60,62],[60,73],[49,73],[49,98]],
    [[33,62],[33,29],[11,62]]
  ],
  [
    [[8,2],[57,2],[54,16],[16,16],[13,38],[60,33,60,66],[60,100,23,100],[1,100,1,88],
      [1,81,8,81],[12,81,18,89],[21,93,27,93],[43,93,43,72],[43,47,4,50]]
  ],
  [
    [[53,0],[55,6],[24,12,18,46],[25,39,37,39],[60,39,60,67],[60,100,31,100],[0,100,0,57],[0,9,53,0]],
    [[17,54],[16,93,31,93],[43,93,43,69],[43,48,31,48],[24,48,17,54]]
  ],
  [
    [[1,29],[5,2],[60,2],[60,9],[33,58,29,99],[12,99],[19,62,49,16],[13,16],[7,29]]
  ],
  [
    [[17,52],[3,42,3,26],[3,0,31,0],[57,0,57,23],[57,37,42,45],[60,56,60,72],[60,100,29,100],
      [0,100,0,76],[0,61,17,52]],
    [[35,41],[44,34,44,22],[44,7,30,7],[17,7,17,20],[17,30,35,41]],
    [[23,56],[14,63,14,77],[14,93,30,93],[45,93,45,79],[45,68,23,56]]
  ],
  // The 9 is the 6 turned by half a turn.
]

export function digitShape(character) {
  if (typeof character !== 'string' || !/^[0-9]$/.test(character)) throw RangeError('Expected one decimal digit')
  const invert = character === '9'
  const [outside, ...inside] = figures[invert ? 6 : character]
  function draw(path, segments) {
    for (const [i, points] of segments.entries()) {
      const p = invert ? points.map((n, k) => (k % 2 ? 100 : 60) - n) : points
      if (!i) path.moveTo(...p)
      else if (p.length === 2) path.lineTo(...p)
      else path.quadraticCurveTo(...p)
    }
    path.closePath()
    return path
  }
  const shape = draw(new Shape(), outside)
  shape.holes = inside.map(points => draw(new Path(), points))
  return shape
}

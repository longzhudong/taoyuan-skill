// 桃源工具包：数学小函数、可重复的随机数、可平铺的噪声、把很多小几何体合成一个网格的 Batch、光晕贴图。
// 这个文件是我们自己写的（Copyright (c) 2026 Longzhu Dong（抖音：饭团老师 | 51357120699）），不含别的项目的代码。
// 随机数用的是两个公开的通用算法：FNV-1a 字符串散列和 mulberry32。
import * as T from 'three'

export const PI = Math.PI
export const TAU = 2 * Math.PI

/** 把 v 限制在 lo 和 hi 之间，默认 0 到 1。 */
export function clamp(v, lo = 0, hi = 1) {
  if (v < lo) return lo
  return v > hi ? hi : v
}

/** 平滑台阶：v 从 from 走到 to，结果从 0 平滑地升到 1。from 可以比 to 大，那样方向反过来。 */
export function smooth(from, to, v) {
  const t = clamp((v - from) / (to - from))
  return t * t * (3 - 2 * t)
}

export function lerp(a, b, t) {
  return a + (b - a) * t
}

/** 可重复的随机数。同一个种子（数字或字符串）每次给出同一串 0 到 1 的数。 */
export function rng(seed) {
  // FNV-1a：把种子的每个字符揉进一个 32 位整数。
  let state = 0x811c9dc5
  const text = String(seed)
  for (let k = 0; k < text.length; k++) {
    state ^= text.charCodeAt(k)
    state = Math.imul(state, 0x01000193)
  }
  // mulberry32。
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0
    let t = state
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function vec(x, y, z) {
  return new T.Vector3(x, y, z)
}

/** 一个颜色乘上亮度系数。 */
export function tint(hex, gain = 1) {
  return new T.Color(hex).multiplyScalar(gain)
}

// ---------------------------------------------------------------------------
// 可平铺的值噪声
// ---------------------------------------------------------------------------

/** 一张 cells × cells 的随机格子，值由 draw() 给出。 */
export function lattice(cells, draw) {
  const grid = new Float32Array(cells * cells)
  for (let k = 0; k < grid.length; k++) grid[k] = draw()
  return grid
}

/**
 * 把一张随机格子放大成 size × size 的场，四周能无缝平铺。
 * eased 为真时格子之间用平滑台阶过渡，为假时用直线过渡。
 */
export function stretch(grid, cells, size, eased) {
  const field = new Float32Array(size * size)
  const scale = cells / size
  for (let row = 0; row < size; row++) {
    const gy = row * scale, y0 = Math.floor(gy), y1 = (y0 + 1) % cells
    let wy = gy - y0
    if (eased) wy = wy * wy * (3 - 2 * wy)
    for (let column = 0; column < size; column++) {
      const gx = column * scale, x0 = Math.floor(gx), x1 = (x0 + 1) % cells
      let wx = gx - x0
      if (eased) wx = wx * wx * (3 - 2 * wx)
      const top = lerp(grid[y0 * cells + x0], grid[y0 * cells + x1], wx)
      const bottom = lerp(grid[y1 * cells + x0], grid[y1 * cells + x1], wx)
      field[row * size + column] = lerp(top, bottom, wy)
    }
  }
  return field
}

/**
 * 几层噪声叠起来。layers 是 [格子数, 幅度] 的列表，返回每一层放大后的场（已经乘过幅度）和它们的和。
 */
export function octaves(size, layers, draw, eased) {
  const sum = new Float32Array(size * size), parts = []
  for (const [cells, gain] of layers) {
    const field = stretch(lattice(cells, draw), cells, size, eased)
    for (let k = 0; k < field.length; k++) { field[k] *= gain; sum[k] += field[k] }
    parts.push(field)
  }
  return { sum, parts }
}

/** 把一块字节数据做成能平铺、带多级缩小图的贴图。 */
export function tileTexture(bytes, size, format = T.RGBAFormat) {
  const texture = new T.DataTexture(bytes, size, size, format)
  texture.wrapS = T.RepeatWrapping
  texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

// ---------------------------------------------------------------------------
// Batch：把很多小几何体攒成一个带顶点色的网格，一次画完
// ---------------------------------------------------------------------------

// 六种基本形状，都是单位大小，放的时候再缩放。
const SHAPES = {
  box: new T.BoxGeometry(1, 1, 1),
  rock: new T.DodecahedronGeometry(1, 0),        // 十二面体，做石头
  puff: new T.IcosahedronGeometry(1, 1),         // 细分一次的二十面体，做一团东西
  dot: new T.OctahedronGeometry(1, 0),           // 八面体，做小点
  cyl: new T.CylinderGeometry(1, 1, 1, 8),       // 八边的圆柱
  pole: new T.CylinderGeometry(0.75, 1, 1, 6),   // 六边、上细下粗的柱子，做树干和杆子
}
const IDENTITY = new T.Matrix4()
const WHITE = new T.Color(1, 1, 1)
const UP = new T.Vector3(0, 1, 0)
const scratch = {
  point: new T.Vector3(), normal: new T.Vector3(), scale: new T.Vector3(), color: new T.Color(),
  normalMatrix: new T.Matrix3(), matrix: new T.Matrix4(), turn: new T.Quaternion(), angles: new T.Euler(),
}

export class Batch {
  constructor() { this.clear() }

  clear() {
    this.positions = []
    this.normals = []
    this.colors = []
    this.indices = []
  }

  /** 已经攒了多少个顶点。 */
  get count() { return this.positions.length / 3 }

  /**
   * 加一个几何体。color 可以是 T.Color 或十六进制数；几何体自带顶点色时两者相乘。
   * matrix 是这个几何体要放到的位置、朝向和大小。
   */
  add(geometry, color = WHITE, matrix = IDENTITY) {
    const position = geometry.attributes.position, normal = geometry.attributes.normal, own = geometry.attributes.color
    const paint = color && color.isColor ? color : scratch.color.set(color)
    const first = this.count
    scratch.normalMatrix.getNormalMatrix(matrix)
    for (let k = 0; k < position.count; k++) {
      const p = scratch.point.fromBufferAttribute(position, k).applyMatrix4(matrix)
      this.positions.push(p.x, p.y, p.z)
      const n = scratch.normal.fromBufferAttribute(normal, k).applyMatrix3(scratch.normalMatrix).normalize()
      this.normals.push(n.x, n.y, n.z)
      if (own) this.colors.push(paint.r * own.getX(k), paint.g * own.getY(k), paint.b * own.getZ(k))
      else this.colors.push(paint.r, paint.g, paint.b)
    }
    if (geometry.index) {
      const list = geometry.index.array
      for (let k = 0; k < list.length; k++) this.indices.push(first + list[k])
    } else {
      for (let k = 0; k < position.count; k++) this.indices.push(first + k)
    }
    return this
  }

  /** 放一个几何体：位置 x y z，三个方向的大小，绕 y、x、z 轴的转角（先 y 后 x 再 z）。 */
  shape(geometry, color, x, y, z, sx, sy = sx, sz = sx, turnY = 0, turnX = 0, turnZ = 0) {
    scratch.turn.setFromEuler(scratch.angles.set(turnX, turnY, turnZ, 'YXZ'))
    scratch.matrix.compose(scratch.point.set(x, y, z), scratch.turn, scratch.scale.set(sx, sy, sz))
    return this.add(geometry, color, scratch.matrix)
  }

  box(...placement) { return this.shape(SHAPES.box, ...placement) }
  rock(...placement) { return this.shape(SHAPES.rock, ...placement) }
  puff(...placement) { return this.shape(SHAPES.puff, ...placement) }
  dot(...placement) { return this.shape(SHAPES.dot, ...placement) }
  cyl(...placement) { return this.shape(SHAPES.cyl, ...placement) }
  pole(...placement) { return this.shape(SHAPES.pole, ...placement) }

  /** 从 A 点到 B 点架一根杆子（上细下粗的六边柱），半径 radius。 */
  beam(color, ax, ay, az, bx, by, bz, radius) {
    const along = new T.Vector3(bx - ax, by - ay, bz - az)
    const length = along.length()
    scratch.turn.setFromUnitVectors(UP, along.divideScalar(length || 1))
    scratch.matrix.compose(
      scratch.point.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2),
      scratch.turn,
      scratch.scale.set(radius, length, radius))
    return this.add(SHAPES.pole, color, scratch.matrix)
  }

  /** 把攒下的东西做成一个网格，然后清空。不给材质时用带顶点色的 Lambert 材质。 */
  mesh(material = null, castShadow = true) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.setIndex(this.indices)
    this.clear()
    const mesh = new T.Mesh(geometry, material || new T.MeshLambertMaterial({ vertexColors: true }))
    mesh.castShadow = castShadow
    mesh.receiveShadow = true
    return mesh
  }
}

// ---------------------------------------------------------------------------
// 光晕贴图：中心亮、往外很快变暗的白色圆斑，给加色的面片用（灯笼、窗光、地上的光斑）
// ---------------------------------------------------------------------------

export function glowTexture(size = 128) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d'), image = ctx.createImageData(size, size), half = size / 2
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const t = Math.min(1, Math.hypot(x + 0.5 - half, y + 0.5 - half) / half)
    // 一个窄的亮核加一圈宽的柔光。
    const alpha = 0.6 * Math.exp(-((t / 0.22) ** 2)) + 0.4 * (1 - t) ** 1.8
    const o = (y * size + x) * 4
    image.data[o] = image.data[o + 1] = image.data[o + 2] = 255
    image.data[o + 3] = Math.round(255 * alpha)
  }
  ctx.putImageData(image, 0, 0)
  return new T.CanvasTexture(canvas)
}

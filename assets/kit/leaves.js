// 桃源工具包：树叶。一张画在画布上的叶丛图集（四格），加上往树枝上贴的弯曲叶片卡片。
// 树的明暗和色调由调用处给每张卡片的颜色决定，图集只管叶丛的形状和基本的绿。
// 这个文件是我们自己写的（Copyright (c) 2026 Longzhu Dong（抖音：饭团老师 | 51357120699）），不含别的项目的代码。
import * as T from 'three'
import { TAU, rng, clamp } from './tools.js'

// 图集的四格。编号就是 branch() 的第一个参数。
export const LEAF = { light: 0, dark: 1, needle: 2, blossom: 3 }

const CELL = 512
const GOLDEN = 2.39996   // 黄金角，按它转圈摆放的东西分布均匀

const css = (r, g, b) => `rgb(${Math.round(clamp(r, 0, 255))},${Math.round(clamp(g, 0, 255))},${Math.round(clamp(b, 0, 255))})`

function stroke(ctx, x0, y0, x1, y1, width, color) {
  ctx.strokeStyle = color
  ctx.lineWidth = width
  ctx.beginPath()
  ctx.moveTo(x0, y0)
  ctx.lineTo(x1, y1)
  ctx.stroke()
}

/**
 * 阔叶的一格：从格子底边中点长出几十根小枝，枝头各有一簇椭圆小叶。
 * 簇按黄金角一圈圈摆，先画外圈再画里圈。每簇先画暗的里层叶，再画亮的外层叶，最后一部分叶子上加一道浅黄的高光。
 * base 是叶子的基本色，petal 不为空时大部分叶子换成花瓣色。
 */
function drawBroadleaf(ctx, draw, base, petal) {
  const rootY = 486, crownY = 244, crownR = 220, clumps = 48, leaves = 124
  for (let c = 0; c < clumps; c++) {
    const around = c * GOLDEN + draw() * 0.3
    const reach = Math.sqrt(1 - c / (clumps + 1)) * crownR * (0.66 + 0.34 * draw())
    const cx = Math.sin(around) * reach, cy = crownY + Math.cos(around) * reach
    // 靠树冠中心的簇亮一些，靠边的暗一些。
    const clumpShade = lerpShade(reach / crownR) * (0.87 + draw() * 0.24)
    const forkX = cx * 0.5 + (draw() - 0.5) * 24, forkY = lerpY(cy, rootY)
    stroke(ctx, 0, rootY, forkX, forkY, 3.5, '#54402b')
    stroke(ctx, forkX, forkY, cx, cy, 2.2, '#6f563c')
    for (let n = 0; n < leaves; n++) {
      const dir = draw() * TAU, out = Math.pow(draw(), 0.75) * 52
      const x = cx + out * Math.sin(dir), y = cy + out * Math.cos(dir)
      const inner = n < leaves * 0.4
      // 上面的叶子亮，下面的暗。
      const shade = (clumpShade + draw() * 0.4) * (inner ? 0.72 : 1.1) + (0.5 - y / CELL) * 0.4
      const rgb = petal && n > leaves * 0.1 ? [petal[0], petal[1] + draw() * 55, petal[2] + draw() * 65] : base
      const tilt = dir + draw() * 1.5
      const long = petal ? 4 + draw() * 4 : 4.5 + draw() * 6.5, short = 2 + draw() * 3.5
      ctx.fillStyle = css(rgb[0] * shade, rgb[1] * shade, rgb[2] * shade)
      ctx.beginPath()
      ctx.ellipse(x, y, long, short, tilt, 0, TAU)
      ctx.fill()
      if (n > leaves * 0.66) stroke(ctx, x, y, x + Math.cos(tilt) * long, y + Math.sin(tilt) * long, 1.1, 'rgba(255,246,180,0.42)')
    }
  }
}
// 簇离树冠中心越远越暗：中心 0.97，边缘 0.52。
const lerpShade = far => 0.97 - 0.45 * clamp(far)
// 小枝的分叉点在簇和树根之间，偏向树根一侧。
const lerpY = (clumpY, rootY) => rootY - (rootY - clumpY) * 0.62

/** 针叶的一格：一根竖的主干，两边一层层伸出大枝，大枝上再分小枝，小枝上是一根根针。越往上大枝越短。 */
function drawNeedles(ctx, draw) {
  const bark = '#5a4632'
  function needles(x, y, heading, length) {
    const dx = Math.sin(heading), dy = -Math.cos(heading)
    stroke(ctx, x, y, x + dx * length, y + dy * length, 2, bark)
    const green = 82 + draw() * 44
    for (let along = 0; along < length; along += 2) {
      const off = heading + (draw() > 0.5 ? 1 : -1) * (0.45 + draw() * 0.85)
      const px = x + dx * along, py = y + dy * along, size = 7 + 12 * draw()
      const v = (green + 30 * along / length) * (0.58 + 0.6 * draw())
      stroke(ctx, px, py, px + Math.sin(off) * size, py - Math.cos(off) * size, 1.6 + draw() * 2, css(v * 0.58, v, v * 0.58))
    }
  }
  function bough(x, y, heading, length) {
    const dx = Math.sin(heading), dy = -Math.cos(heading)
    stroke(ctx, x, y, x + dx * length, y + dy * length, 3, bark)
    for (let along = 0; along < length; along += 10) {
      const twig = 19 + 42 * (1 - along / length)
      for (const s of [-1, 1]) needles(x + dx * along, y + dy * along, heading + s * (0.55 + draw() * 0.55), twig)
    }
  }
  const footY = 478, tipY = 58, tiers = 16
  stroke(ctx, 0, footY, 0, tipY, 6, '#63452e')
  for (let tier = 0; tier < tiers; tier++) {
    const y = footY - 20 - tier * 23, length = 213 * (1 - tier / 21) + draw() * 16
    for (const s of [-1, 1]) bough(0, y, s * (0.82 + draw() * 0.64), length)
  }
  bough(0, 155, 0, 122)
}

/** 画整张图集：1024 像素见方，四格各 512。左上浅色阔叶，右上深色阔叶，左下针叶，右下开花的树。 */
export function leafAtlas(seed) {
  const draw = rng('nursery' + seed)
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = CELL * 2
  const ctx = canvas.getContext('2d')
  ctx.lineCap = 'round'
  for (let kind = 0; kind < 4; kind++) {
    ctx.save()
    // 每一格的原点放在这一格顶边的中点。
    ctx.translate((kind % 2) * CELL + CELL / 2, Math.floor(kind / 2) * CELL)
    if (kind === LEAF.needle) drawNeedles(ctx, draw)
    else if (kind === LEAF.blossom) drawBroadleaf(ctx, draw, [82, 130, 55], [242, 146, 148])
    else drawBroadleaf(ctx, draw, kind === LEAF.light ? [142, 168, 48] : [82, 130, 55], null)
    ctx.restore()
  }
  const texture = new T.CanvasTexture(canvas)
  texture.colorSpace = T.SRGBColorSpace
  texture.anisotropy = 2
  return texture
}

/**
 * 攒叶片卡片。每张卡片是一块竖着的小面片，贴图集里的一格，中间向前鼓出一点。
 * 很多张卡片朝不同方向插在枝头，就成了树冠。
 */
export class Foliage {
  /** seed 决定图集。atlas 传 false 时不画图集，之后自己给 this.texture 赋值。 */
  constructor(seed, atlas = true) {
    this.texture = atlas ? leafAtlas(seed) : null
    this.positions = []
    this.normals = []
    this.colors = []
    this.uvs = []
    this.indices = []
  }

  get count() { return this.positions.length / 3 }

  /**
   * 加一张卡片。
   * kind：图集的哪一格。x y z：卡片底边中点。width、height：宽和高。
   * facing：卡片朝向（绕 y 轴的角）。lean：向前倒的角度。
   * color：一个亮度系数，或者一个 T.Color。
   */
  card(kind, x, y, z, width, height, facing, lean, color = 1) {
    const columns = kind === LEAF.needle ? 2 : 3
    const sinF = Math.sin(facing), cosF = Math.cos(facing), sinL = Math.sin(lean), cosL = Math.cos(lean)
    const paint = typeof color === 'number' ? { r: color, g: color, b: color } : color
    const first = this.count
    const cellU = kind % 2, cellV = Math.floor(kind / 2)
    for (let row = 0; row < 2; row++) {
      for (let column = 0; column < columns; column++) {
        const u = column / (columns - 1)
        const across = (u - 0.5) * width
        // 中间一列向前鼓，两边一列稍微向后。
        const bulge = (u === 0.5 ? 0.17 : -0.055) * width
        const forward = sinL * height * row + bulge
        this.positions.push(
          x + cosF * across + sinF * forward,
          y + cosL * height * row - sinL * bulge,
          z - sinF * across + cosF * forward)
        // 法线朝前上方，上排更朝上，这样树冠顶上受光多。
        const nx = sinF * 0.38 + cosF * (u - 0.5) * 0.88, ny = 0.58 + row * 0.45, nz = cosF * 0.38 - sinF * (u - 0.5) * 0.88
        const len = Math.hypot(nx, ny, nz)
        this.normals.push(nx / len, ny / len, nz / len)
        // 卡片下排暗，上排亮。
        const lit = 0.58 + 0.61 * row
        this.colors.push(paint.r * lit, paint.g * lit, paint.b * lit)
        // 每格四周留一点边，免得取到邻格的颜色。
        this.uvs.push((cellU + 0.005 + 0.99 * u) / 2, 1 - (cellV + 0.005 + 0.99 * (1 - row)) / 2)
      }
    }
    for (let column = 0; column < columns - 1; column++) {
      const a = first + column, b = a + 1, c = a + columns, d = c + 1
      this.indices.push(a, b, c, c, b, d)
    }
    return this
  }

  /** 把攒下的卡片做成一个网格。贴图透明的地方不画，正反两面都画，背面的法线翻过来。 */
  mesh() {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
    geometry.setIndex(this.indices)
    const material = new T.MeshLambertMaterial({ map: this.texture, alphaTest: 0.46, side: T.DoubleSide, vertexColors: true })
    material.onBeforeCompile = shader => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <normal_fragment_begin>',
        '#include <normal_fragment_begin>\n  if (!gl_FrontFacing) normal = -normal;')
    }
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.name = 'foliage'
    return mesh
  }
}

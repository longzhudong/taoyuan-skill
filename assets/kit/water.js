// 桃源工具包：静水的水面（湖、池塘、缓流的江面）。
// 三样东西：一张可平铺的波纹贴图，一张「岸在哪里、树线多高」的小图，一个改过片元着色器的 Lambert 材质。
// 水面不重新渲染倒影。倒影是沿着反射方向在岸的小图上查出来的：查到岸就画岸石的颜色，查到树线就画树的颜色，否则画天。
// 这个文件是我们自己写的（Copyright (c) 2026 Longzhu Dong（抖音：饭团老师 | 51357120699）），不含别的项目的代码。
import * as T from 'three'
import { rng, smooth, octaves, tileTexture } from './tools.js'

/**
 * 波纹贴图：256 像素，六层平滑的值噪声。
 * R、G 是波面在 x、y 两个方向的坡度，B 是波面的高度，A 是只含细层的碎波。四个通道的中间值都是 128。
 */
export function waveTexture(seed = 'ripples') {
  const size = 256, draw = rng(seed)
  const layers = [[4, 0.44], [8, 0.28], [16, 0.19], [32, 0.13], [64, 0.09], [128, 0.06]]
  const { sum: swell, parts } = octaves(size, layers, () => 2 * draw() - 1, true)
  const chop = new Float32Array(size * size)
  parts.forEach((part, k) => { if (layers[k][0] >= 16) for (let i = 0; i < chop.length; i++) chop[i] += 2.44 * part[i] })
  const at = (x, y) => swell[((y + size) % size) * size + (x + size) % size]
  const bytes = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const o = (y * size + x) * 4
      bytes[o] = 128 + 1010 * (at(x + 1, y) - at(x - 1, y))
      bytes[o + 1] = 128 + 1010 * (at(x, y + 1) - at(x, y - 1))
      bytes[o + 2] = 128 + 182 * at(x, y)
      bytes[o + 3] = 128 + 154 * chop[y * size + x]
    }
  }
  return tileTexture(new Uint8Array(bytes.buffer), size)
}

/**
 * 岸的小图，覆盖整个沙盘（边长 2 × half）。G 通道是「这里是不是岸」，R 通道是假想的树线高度。
 * ground(x,z) 是地面高度，level(x,z) 是当地的水面高度。
 */
export function shoreTexture(ground, level, half, size = 256) {
  const bytes = new Uint8Array(size * size * 4)
  for (let row = 0; row < size; row++) {
    for (let column = 0; column < size; column++) {
      const x = -half + (column + 0.5) / size * 2 * half, z = -half + (row + 0.5) / size * 2 * half
      const above = ground(x, z) - level(x, z)
      const land = smooth(-0.25, 0.65, above)
      // 树线的高度沿岸起伏，不是一条直线。
      const canopy = land * (0.65 + 0.25 * Math.sin(1.3 * x - 0.63 * z) + 0.1 * Math.cos(3.7 * x + 2.3 * z))
      const o = (row * size + column) * 4
      bytes[o] = Math.min(255, 255 * (0.12 * land + 0.45 * canopy + 0.2 * smooth(1.5, 6, above)))
      bytes[o + 1] = 255 * land
      bytes[o + 3] = 255
    }
  }
  const texture = new T.DataTexture(bytes, size, size)
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

// 水面用到的十二种颜色。这里是一组示例值，每个项目照自己的参考照片改。
export const WATER_COLORS = {
  deepA: 0x2f6f7c, deepB: 0x3f8f95,     // 水体的两种深浅
  bedA: 0x8b7a55, bedB: 0xb9a878,       // 浅滩能看见的河床
  skyLo: 0xbfd8dc, skyHi: 0x7fb2d8,     // 倒影里的天：贴近水平线的和高处的
  leafA: 0x3f6b3a, leafB: 0x6f9a4a,     // 倒影里的树
  stone: 0x8d8a78,                      // 倒影里的岸石
  froth: 0xf2f6f0, glint: 0xfff6d8, sheen: 0xcfe6ea,
}

const VERTEX_HEAD = 'attribute float waterDepth;\nvarying vec3 waterAt;\nuniform float waterTime;\n'
const VERTEX_BODY = `#include <begin_vertex>
  waterAt = vec3((modelMatrix * vec4(position, 1.0)).xz, waterDepth);
  // 水深的地方水面轻轻起伏。
  transformed.y += 0.009 * sin(2.6 * position.x + 4.7 * position.z + 1.5 * waterTime) * smoothstep(0.14, 0.66, waterDepth);`

const FRAGMENT_HEAD = `varying vec3 waterAt;
uniform float waterTime, shoreSpan;
uniform sampler2D waveMap, shoreMap;
uniform vec3 deepA, deepB, bedA, bedB, skyLo, skyHi, leafA, leafB, shoreStone, frothColor, glintColor, sheenColor;
// 太阳在水面上打出高光的方向（水平分量和整个方向）。
const vec2 SUN_ACROSS = vec2(-0.53, 0.90);
const vec3 SUN_FROM = vec3(-0.53, 0.68, -0.51);
`

const FRAGMENT_BODY = `#include <color_fragment>
  {
    vec2 at = waterAt.xy;
    float depth = max(0.0, waterAt.z);

    // ---- 波纹：两层朝不同方向慢慢移动的大波，加一层快一点的细波 ----
    vec2 uvOne = at * vec2(0.12, 0.185) - waterTime * vec2(0.012, 0.03);
    vec2 skewed = vec2(at.x - 0.29 * at.y, at.y + 0.28 * at.x);
    vec2 uvTwo = skewed * vec2(0.22, 0.47) - waterTime * vec2(-0.02, 0.032);
    vec4 one = texture2D(waveMap, uvOne);
    vec4 two = texture2D(waveMap, uvTwo + 0.022 * one.rg);
    vec4 small = texture2D(waveMap, at * vec2(0.53, 0.97) + 0.04 * one.ba - waterTime * vec2(0.05, 0.07));
    vec2 slope = 0.43 * (one.rg - 0.5) + 0.264 * (two.gr - 0.5) + 0.21 * (small.rg - 0.5);
    slope.x += 0.032 * sin(3.32 * at.x - 1.1 * waterTime + 5.4 * one.b);
    slope.y += 0.064 * cos(6.2 * at.y - 1.31 * waterTime + 4.0 * one.b);
    float churn = smoothstep(0.38, 0.85, 0.57 * one.a + 0.43 * two.a);

    // ---- 倒影：顺着反射方向，在岸的小图上查一近一远两处 ----
    vec3 toEye = inverseTransformDirection(isOrthographic ? vec3(0.0, 0.0, 1.0) : normalize(vViewPosition), viewMatrix);
    vec3 waveNormal = normalize(vec3(slope.x, 1.0, slope.y));
    vec3 bounce = reflect(-toEye, waveNormal);
    float grazing = 1.0 - max(0.0, dot(toEye, waveNormal));
    vec2 reach = bounce.xz / max(0.33, bounce.y);
    vec3 shoreNear = texture2D(shoreMap, (at + 0.92 * reach + 0.17 * (one.rg - 0.5)) / shoreSpan + 0.5).rgb;
    vec3 shoreFar = texture2D(shoreMap, (at + 3.85 * reach + 0.51 * (two.rg - 0.5)) / shoreSpan + 0.5).rgb;
    float treeLine = smoothstep(0.08, 0.61, shoreFar.r + 0.48 * (two.a - 0.5) + 0.24 * (one.a - 0.5));
    float stoneLine = smoothstep(0.08, 0.93, shoreNear.g);
    vec3 mirrored = mix(skyLo, skyHi, max(0.0, bounce.y));
    mirrored = mix(mirrored, mix(leafA, leafB, smoothstep(0.23, 0.82, 0.7 * one.b + 0.3 * two.a)), 0.87 * treeLine);
    mirrored = mix(mirrored, shoreStone, 0.83 * stoneLine);

    // ---- 水体：深处是两种水色，浅处透出河床的砾石和一道道亮纹 ----
    float shallow = 1.0 - smoothstep(0.05, 1.03, depth + 0.38 * (two.b - 0.5) + 0.26 * (one.b - 0.5));
    vec4 pebbles = texture2D(waveMap, 0.257 * at + 0.061 * slope);
    float lightLines = 1.0 - smoothstep(0.006, 0.058, abs(0.59 * one.b + 0.41 * two.b - 0.55));
    vec3 bed = mix(bedA, bedB, pebbles.a) * (0.72 + 0.44 * pebbles.b + 0.39 * lightLines);
    vec3 body = mix(deepA, deepB, smoothstep(0.18, 0.83, 0.54 * one.b + 0.31 * two.b + 0.15 * small.a));
    body *= 0.98 + 0.16 * (1.0 - treeLine);
    vec3 water = mix(body, bed, 0.82 * shallow);

    // ---- 把倒影混进去：视线越贴近水面，倒影越多 ----
    float mirrorShare = 0.085 + 0.51 * pow(grazing, 2.55) + 0.091 * abs(slope.y) + 0.025 * two.a;
    water = mix(water, mirrored, mirrorShare);
    water *= 1.0 - 0.34 * stoneLine - 0.14 * treeLine;
    water += 0.16 * sheenColor * max(0.0, slope.y + 0.3 * slope.x);

    // ---- 高光：波面朝着太阳的小块闪一下 ----
    float facing = dot(slope, SUN_ACROSS) + 0.076 * (two.a - 0.5) + 0.024 * (small.a - 0.5);
    float lobe = 0.55 + 0.45 * clamp(dot(bounce, SUN_FROM), 0.0, 1.0);
    float sunHit = max(0.0, facing + 0.112 * lobe);
    float glint = 0.53 * smoothstep(0.282, 0.384, sunHit) + 1.9 * smoothstep(0.367, 0.451, sunHit);
    glint += 0.11 * smoothstep(0.22, 0.39, abs(facing));
    glint *= 0.49 + 0.58 * smoothstep(0.18, 0.64, one.b + 0.24 * (two.b - 0.5));

    // ---- 岸线：贴岸一圈压暗，水深 0.085 的地方有一条细亮线 ----
    float margin = 1.0 - smoothstep(0.024, 0.20, depth + 0.17 * (one.b - 0.44) + 0.069 * (small.a - 0.48));
    float waterline = abs(depth - 0.085 + 0.067 * (two.b - 0.54) + 0.054 * (small.a - 0.5));
    water *= 1.0 - 0.43 * margin;
    glint += 0.66 * (1.0 - smoothstep(0.004, 0.026, waterline)) * smoothstep(0.28, 0.73, small.a);
    glint += 1.54 * smoothstep(0.37, 0.49, sunHit + 0.061 * small.a) * smoothstep(0.36, 0.72, two.a);

    // ---- 泡沫：贴岸的一圈，加水面上几条细的流线 ----
    float froth = (0.08 + 0.89 * churn) * margin;
    float lanes = pow(max(0.0, 1.0 - 13.0 * abs(0.51 - one.b)), 2.0) * smoothstep(0.545, 0.771, two.a);
    froth += 0.22 * lanes;
    water = mix(water, frothColor, min(1.0, froth));

    diffuseColor.rgb = water + glintColor * glint * lobe;
  }`

/**
 * 水面要用的一组 uniform。time 是 { value: 秒数 } 的对象，每帧由主循环更新。
 * waves、shore 是上面两个函数做的贴图，span 是沙盘的边长，colors 可以只给要改的几种颜色。
 */
export function waterUniforms({ time, waves, shore, span, colors = {} }) {
  const c = { ...WATER_COLORS, ...colors }
  const color = hex => ({ value: new T.Color(hex) })
  return {
    waterTime: time, waveMap: { value: waves }, shoreMap: { value: shore }, shoreSpan: { value: span },
    deepA: color(c.deepA), deepB: color(c.deepB), bedA: color(c.bedA), bedB: color(c.bedB),
    skyLo: color(c.skyLo), skyHi: color(c.skyHi), leafA: color(c.leafA), leafB: color(c.leafB),
    shoreStone: color(c.stone), frothColor: color(c.froth), glintColor: color(c.glint), sheenColor: color(c.sheen),
  }
}

/** 静水的材质。用它的网格要有一个 waterDepth 顶点属性（每个顶点的水深），用 setWaterDepth 填。 */
export function waterMaterial(uniforms) {
  const material = new T.MeshLambertMaterial()
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', VERTEX_BODY)
    shader.fragmentShader = FRAGMENT_HEAD + shader.fragmentShader.replace('#include <color_fragment>', FRAGMENT_BODY)
  }
  return material
}

/** 给一块已经摆到世界位置的水面几何体填上每个顶点的水深：水面高度减去地面高度。 */
export function setWaterDepth(geometry, surfaceY, ground) {
  const position = geometry.attributes.position, depth = new Float32Array(position.count)
  for (let k = 0; k < position.count; k++) depth[k] = surfaceY - ground(position.getX(k), position.getZ(k))
  geometry.setAttribute('waterDepth', new T.BufferAttribute(depth, 1))
  return geometry
}

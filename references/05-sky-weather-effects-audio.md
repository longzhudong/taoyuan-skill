# 05 天空、天气、天象、特效、天空之城和程序音乐的画法报告

> **2026-12-15 改过。** 这份报告只用文字讲做法，不含 Mossmere 的代码。文中标出的文件名、函数名和行号只是出处，用来回头核对做法，不是让人去复制。写代码时用本 skill 的 `assets/kit/`（我们自己写的工具包：`tools.js`、`grain.js`、`leaves.js`、`post.js`、`water.js`），其余部分照这里的文字说明自己写。文中「照做法重写」的意思是：读懂那一段在做什么，然后自己写，不复制原文。


来源：Mossmere（Ethan Mollick，MIT 授权），three.js r180。源码在 `_ref\mossmere\src\`。本报告只描述做法和参数，供以后照着重做。引用位置写成 `文件名:函数名或行号`。

本报告读完的文件：astronomical.js、horizon.js、horizonAlmanac.js、horizonAurora.js、horizonCorona.js、horizonCurtains.js、horizonWatch.js、horizonTerrain.js、starfall.js、cloudShoal.js、spells.js、spellcraft.js、pageantry.js、riverLanterns.js、threads.js、skyCity.js、skyCityGarden.js、skyCityWater.js、skyHarbor.js、skySanctum.js、skyVoyage.js、skyRoute.js、audio.js、world.js、air.js、geometry.js。lens.js 只读了最终合成着色器里和云影有关的一段（第 29 到 128 行）。skyLife.js 只确认了它没有任何画面代码（全是文字和模拟数据），并读了 `skyStatus`。

## 0. 先要知道的四件事

### 0.1 文件名和内容不完全对应

| 文件 | 名字给人的印象 | 实际内容 |
|---|---|---|
| astronomical.js | 天文计算 | 城堡山墙上的机械天文钟“The Two Wardens”（表盘、钟、两个机械人偶）。它不算太阳月亮的位置。 |
| starfall.js | 流星雨 | 巫师塔顶的黄铜浑天仪“Starfall Orrery”（三个月亮环、一颗水晶、一批星尘广告牌）。 |
| cloudShoal.js | 云层 | 跟着天鲸飞的一群金边小蝠鲼（9 到 14 只，InstancedMesh）。 |
| horizon.js | 地平线 | 这里才是天空球：天色、太阳、月亮、星星、流星、极光、日食、云层全在一个片元着色器里。 |

真正的流星雨在 `horizon.js:nightSky` 第 85 到 101 行。真正的云层在 `horizon.js:main` 第 129 到 155 行。

### 0.2 天空有两套画法，由相机类型决定

1. 默认的俯视镜头是正交相机（`world.js:61`，左右范围 -25 到 25，上下范围 -16 到 16，近平面 0.1，远平面 120）。这时没有天空球。背景是一个纯色，等于雾的颜色（`world.js:486`，背景色每帧复制雾色）。
2. 进入“远景”模式（`vistas.js:51`，视角 40 度，近平面 0.056，远平面 650）时，`Horizon.update` 把自己的根节点设为可见（`horizon.js:215`，条件是相机为透视相机）。这时才画天空球、三圈远山和外海平面。

所以“天空怎么画”的答案是：正交镜头下是纯色加线性雾；透视镜头下是一个半径 430 的天空球，全部内容由一个片元着色器算出。

### 0.3 时间单位

- `town.time` 的单位是“天”。小时数 `hour` 等于 `town.time` 乘 24 加 8，再对 24 取余（时间 0 对应早上 8 点，`horizon.js:219`）。
- 一年 48 天，每季 12 天。年进度 `year` 等于 (`town.time` 加 1/3) 除以 48（`horizon.js:225`）。
- 速度为 1 时，现实 48 秒走完模拟的一天（`main.js:154`，每帧模拟时间增加 dt 乘游戏速度再除以 48）。
- 画面动画用另一个时钟 `visualTime`，每帧加 dt 乘 min(1.7, 速度的平方根)，暂停时不走（`world.js:494`）。
- 日出日落随季节变（`climate.js:19`）：夏季系数 `summer` 等于 cos((day 减 17)×π/24)，日出等于 6.36 减 1.95×summer，日落等于 18.76 加 1.95×summer。夏至日出约 4.41 点、日落约 20.71 点；冬至日出约 8.31 点、日落约 16.81 点。
- 天气有五种：Clear、Mist、Rain、Storm、Snow。由每天的“气压锋面”随机数决定（`climate.js:22`）：湿天（wet）的条件是 front 小于 0.466 减 0.074×summer；湿且冬季（一年里第 36 天以后）或最高温低于 3 度是 Snow；湿且 front 小于 0.226 是 Storm，否则 Rain；不湿但 front 小于 0.54 减 0.05×summer 是 Mist；其余 Clear。Storm 天的风速另加 24。

### 0.4 通用工具（geometry.js）

- `rng(seed)`：字符串种子的确定性随机数（FNV 哈希加 mulberry 式混合，第 6 到 15 行）。所有天象都用独立种子，例如 `seed+'-firmament'`、`seed+':eclipse:'+year`、`seed+':meteors:'+slot`、`seed+':aurora:'+evening`，所以打开天空不会改变存档里的随机序列。
- `smooth`（参数依次是下界 a、上界 b、值 v）：等同 GLSL 的 smoothstep，允许 a 大于 b（那时是反向）。
- `Batch`：把很多带顶点色的小几何体合并成一个带索引的网格（`box/rock/puff/dot/cyl/pole/beam/shape`）。天空之城、天空港、飞艇、仪器全靠它，每个活动部件一个 draw call。`rock` 是十二面体，`puff` 是细分一次的二十面体，`dot` 是八面体，`pole` 是上细下粗的六棱柱。
- `glowTexture()`：128 像素的径向渐变光斑贴图，透明度节点 (径向位置, 透明度) 依次是 (0, 1)、(0.07, 0.93)、(0.18, 0.5)、(0.42, 0.15)、(1, 0)。

## 1. 天空背景

### 1.1 正交俯视镜头：纯色背景加线性雾

初始值（`world.js:71` 到 `82`）：

初始值（`world.js:71` 到 `82`）如下。

1. 场景背景色 #beded7。
2. 线性雾：颜色 #e5e1ca，近端 55，远端 84。
3. 半球光：天空色 0xe7f1ff，地面色 0xf0caad，强度 1.68。
4. 太阳平行光：颜色 0xffdea8，强度 3.2，位置 (-21,27,-8)，阴影图边长 3072（性能低时用 2048）。
5. 补光平行光：颜色 0xffe7c8，强度 0.68，位置 (8,14,18)。

每帧在 `world.js:timeWeather`（第 455 到 490 行）里重算。先算两个量：

每帧先算四个量（h 是当前小时）。

1. day（白昼程度）等于两个平滑步进相乘。第一个是 smoothstep(日出前 1.65 小时，日出后 0.55 小时，h)。第二个是 1 减 smoothstep(日落前 1.05 小时，日落后 1.72 小时，h)。
2. night 取“1 减 day”和日食遮暗量（函数 `solarEclipse` 返回值里的 darkness）中较大的一个。
3. dusk 等于 day 乘以 π 的正弦。它只在昼夜交替的过渡段大于 0，过渡正中间等于 1。
4. rain：天气是 Rain 或 Storm 时为 1，否则为 0。

然后所有颜色都是“白天色，向黄昏色插值，再向夜色插值”：

| 量 | 白天值 | 黄昏目标（权重） | 夜晚目标（权重） | 其他 |
|---|---|---|---|---|
| 雾色和背景色 | 0xe6ddbc | 0xffc391（dusk×0.83） | 0x273461（night） | 背景色每帧复制雾色 |
| 雾的 near | 54（Mist 天 38） | | | 再加 far×8，far 等于 zoom 在 0.84 到 0.43 之间的反向平滑步进值，镜头拉远时雾退后 |
| 雾的 far | 84（Mist 天 74） | | | 再加 far×18 |
| 半球光天空色 | 0xc7e4ff | | 0x98aded（night） | 极光强度 north>0.03 时再向 0x66ffe0 插值 0.41×north |
| 半球光地面色 | 0xffdab4 | | 0x9c89a9（night） | |
| 半球光强度 | 1.48 减 0.61×night 加 0.26×rain 加 0.18×north | | | |
| 太阳光颜色 | 0xffe8bf | 0xff9c55（dusk×0.84 加 0.26×|angle×2|，限制在 0 到 1） | 0x8799ed（night 的三次方） | angle 见下 |
| 太阳光强度 | (3.72 减 3.01×night)×(1 减 0.53×rain) | | | 夜里剩 0.71，当作月光用 |
| 补光强度 | 0.79 减 0.47×night | | | 颜色 0xffeddd 到 0x819edc |
| 窗户和灯的自发光 | 0.36 加 0.83×night | | | 对所有带 emissive 的建筑材质 |

太阳光的方向（只影响阴影和明暗，不是天空里看到的太阳）：进度 arc 等于 (h 减日出)/(日落减日出)，限制在 0 到 1；angle 等于 0.5 减 round(arc×26)/26（软件渲染时分 9 档）；太阳光位置的 x 等于 -25×sin(angle×2.78)，y 等于 24 加 12×cos(angle×2.83)，z 等于 -8。分档是为了只在太阳跨档时重画阴影图（关闭阴影图自动更新）。

一天里各时刻的结果（正交镜头的背景和雾色）：

| 时刻 | day | dusk | night | 背景色怎么来 |
|---|---|---|---|---|
| 深夜 | 0 | 0 | 1 | 纯 0x273461（深蓝紫） |
| 日出前 0.55 小时 | 0.5 | 1 | 0.5 | 0xe6ddbc 先向 0xffc391 走 83%，再向 0x273461 走 50%（偏紫的橙粉） |
| 日出后 0.55 小时起 | 1 | 0 | 0 | 纯 0xe6ddbc（暖米色） |
| 正午 | 1 | 0 | 0 | 纯 0xe6ddbc |
| 日落后约 0.33 小时 | 0.5 | 1 | 0.5 | 同黎明的混合 |
| 日落后 1.72 小时起 | 0 | 0 | 1 | 纯 0x273461 |

正交镜头下的季节变化不体现在背景色上。季节只改材质（`materials.season`，由别的报告负责）和空气粒子。天气只改雾距（Mist）、光强（Rain、Storm 使太阳光乘 0.47、半球光加 0.26）和后期里的云影（第 4 节）。

### 1.2 透视远景镜头：天空球

几何和材质（`horizon.js:build` 第 187 到 198 行）：

创建半径 430、经向 36 段、纬向 22 段的球几何体（`SphereGeometry`）。材质是 `ShaderMaterial`，传入 uniforms，顶点着色器用 `vaultVertex`，片元着色器用 `vaultFragment`，只画球的内侧（BackSide），关闭深度写入。天空球网格关闭视锥剔除，renderOrder 设为 8002。

顶点着色器把球固定在相机上，并把深度压到远平面（`horizon.js:40`）：

顶点着色器（`horizon.js:40`）做三件事。

1. 把顶点的本地位置原样传给片元着色器，作为视线方向 `ray`。
2. 取视图矩阵的旋转部分（去掉平移），乘顶点位置，再乘投影矩阵，得到裁剪空间坐标。
3. 输出位置时，把 z 分量换成 w 分量。透视除法之后深度恒为 1。

`mat3(viewMatrix)` 去掉了平移，所以球永远以相机为中心。`xyww` 让深度等于 1，球只出现在没有别的物体的像素上。

底色是两个颜色按仰角混合（`horizon.js:main` 第 105 到 109 行）：

片元着色器里底色分四步算（`horizon.js:main` 第 105 到 109 行）。

1. d 是 `ray` 归一化后的方向。
2. height 是 d 的 y 分量，限制在 0 到 1。
3. opal 等于 1 减 exp(-height×4.35)。
4. 底色 sky 在 `rim` 和 `zenith` 之间按 opal 线性混合。

`rim` 是地平线色，`zenith` 是天顶色。仰角约 9 度时已经混入 50% 的天顶色。

两个颜色在 CPU 上算（`horizon.js:update` 第 256 到 263 行）：

每帧在 CPU 上按下面的顺序算两种颜色。每一步都是线性插值，起点是上一步的结果。

天顶色 `u.zenith`：

1. 起点是 clear。
2. 向 morning 走 0.39×cold。
3. 向 twilight 走 gold×0.9。
4. 向 silver 走 clouds。
5. 向 midnight 走 night。
6. 再向 deep 走 night×clouds×0.64。

地平线色 `u.rim`：

1. 起点是 up。
2. 向 mist 走 0.29×cold。
3. 向 warm 走 gold×0.96。
4. 向 overcast 走 clouds。
5. 向 dark 走 night。

极光强度大于 0.014 时，rim 向 auroraRim 走 0.42×强度，zenith 向 auroraZenith 走 0.44×强度。日食时，rim 向 eclipseRim 走 smoothstep(0.82,1,coverage)×0.58。

颜色常量（`horizon.js:161` 到 `166`）：

| 名字 | 色值 | 用途 |
|---|---|---|
| clear | 0x4989c2 | 晴天天顶 |
| morning | 0x6397c6 | 冷季天顶（按 cold 混入最多 39%） |
| twilight | 0x9a7c9c | 日出日落时天顶 |
| silver | 0x9ba3b5 | 阴雨天顶 |
| midnight | 0x0b173a | 夜晚天顶 |
| deep | 0x172744 | 阴雨夜的天顶 |
| up | 0xd8e8e9 | 晴天地平线 |
| mist | 0xdce4e1 | 冷季地平线（最多 29%） |
| warm | 0xffb47e | 日出日落地平线 |
| overcast | 0xb3c3c8 | 阴雨地平线 |
| dark | 0x293d68 | 夜晚地平线 |
| auroraRim | 0x247a83 | 极光时地平线 |
| auroraZenith | 0x221951 | 极光时天顶 |
| eclipseRim | 0xb2745c | 日全食时地平线 |

驱动这些插值的四个标量：

四个标量的算法如下。

1. phase 等于 (hour 减日出) 除以 (日落减日出)。
2. span 等于 π 乘以 phase（先限制在 0 到 1）的正弦。它表示太阳高度的形状，日出日落为 0，正午为 1。
3. gold 等于 1 减 smoothstep(0.002,0.54,span)。日出日落为 1，phase 在 0.18 到 0.82 之间为 0。
4. clouds 按天气取值：Rain 0.78，Storm 1，Snow 0.82，Mist 0.57，其他天气 0。
5. cold 等于 0.47 减 0.53×cos((year 减 0.34)×2π)，限制在 0 到 1。一年里最冷时约为 1，最热时为 0。
6. night 取 `world.night` 和日食遮暗量中较大者，限制在 0 到 1。

一天里各时刻天空球的颜色（晴天、cold=0 时的插值权重）：

| 时刻 | gold | night | 天顶 | 地平线 |
|---|---|---|---|---|
| 黎明（日出时刻） | 1 | 约 0.16 | 0x4989c2 向 0x9a7c9c 走 90%，再向 0x0b173a 走 16% | 0xd8e8e9 向 0xffb47e 走 96%，再向 0x293d68 走 16% |
| 上午（phase 约 0.1） | 约 0.4 | 0 | 向 0x9a7c9c 走约 36% | 向 0xffb47e 走约 38% |
| 正午 | 0 | 0 | 纯 0x4989c2 | 纯 0xd8e8e9 |
| 黄昏（日落时刻） | 1 | 约 0.35 | 同黎明，夜色权重 35% | 同黎明，夜色权重 35% |
| 夜 | 1 | 1 | 纯 0x0b173a | 纯 0x293d68 |

所有 lerp 都在 three.js 的线性工作色彩空间里做，片元末尾用 three.js 自带的 colorspace_fragment 转回 sRGB。

季节的影响：冷季天顶偏 0x6397c6、地平线偏 0xdce4e1；太阳最高点降低 0.13×cold×span；远山雪线下降（冰霜量 frost 等于 cold×0.62 加 snow×0.022，限制在 0 到 1）；云量常数 `highCloud` 等于 0.018×cos(year×2π)。天气的影响：`clouds` 让两种颜色向灰色走，并让云层变厚变暗（见第 3.4 节）；太阳光晕乘 (1 减 0.78×weather)。

## 2. 太阳和月亮

### 2.1 太阳的位置和画法

位置（`horizon.js:227` 到 `229`）：

太阳位置（`horizon.js:227` 到 `229`）的算法如下。

1. 方位角 horizontal 等于 (phase 减 0.5)×1.11，限制在 -0.58 到 0.58 弧度。正午时正对北方（-z 方向）。
2. 高度分量 height 等于 0.091 加 0.53×span 减 0.13×cold×span。
3. 太阳方向向量的三个分量依次是 sin(horizontal)、height、-cos(horizontal)，再归一化。

太阳在画面北侧的山口上方，从西北偏左移到东北偏右，最大方位角 0.58 弧度，最高约 31 度（冬季约 25 度）。日出日落时高度分量还有 0.091，太阳不会落到地平线以下，而是靠 `night` 把它淡出。

片元里的太阳由四层组成（`horizon.js:117` 到 `126`）：

片元里的太阳分四层叠加（`horizon.js:117` 到 `126`）。

1. sun 是视线方向 d 与太阳方向的点积（小于 0 时取 0）。
2. 光色 glow 在淡黄 (1, 0.913, 0.676) 和橙红 (1, 0.422, 0.126) 之间按 gold 混合。白天偏淡黄，日出日落偏橙红。
3. 大气光晕 haze 是三层相加：sun 的 9 次方×0.252，sun 的 71 次方×0.365，sun 的 351 次方×0.35。
4. 日食压暗系数 glare 等于 (1 减 coverage) 的 3 次方。
5. 把 glow×haze×(1 减 night)×(1 减 weather×0.78)×glare 加到天空色上。
6. 日面 disk 等于 smoothstep(0.999545,0.999645,sun)，角半径约 1.7 度。
7. 紧贴日面的亮核：glow×0.76×sun 的 1268 次方×(1 减 night)×glare，加到天空色上。
8. 日面本身：glow×disk×2×(1 减 night)，加到天空色上（没有日食时才完整可见）。

### 2.2 月亮的位置

（`horizon.js:230` 到 `235`）

月亮位置（`horizon.js:230` 到 `235`）的算法如下。

1. midnightArc 是夜的进度，取 0 到 1：(hour 减 sunset 加 24) 对 24 取余，再除以 (24 减 sunset 加 sunrise)。
2. rising 等于 clamp(midnightArc)×π。
3. 方位角 moonAngle 等于 0.314 减 0.75×clamp(midnightArc)，从 +0.314 走到 -0.436 弧度。
4. 高度分量 moonHeight 等于 0.086 加 0.082×(1 减 (1 减 sin(rising)) 的 2.3 次方)。
5. 月亮方向向量的三个分量依次是 sin(moonAngle)、moonHeight、-cos(moonAngle)，再归一化。

月亮走一条又长又低的弧，高度分量只有 0.086 到 0.168，始终在北面山口上方，这样在岸边镜头里看得到。

### 2.3 十二夜月相

月相角（`horizonAlmanac.js:skyAlmanac` 第 59 到 62 行）：

月相角（`horizonAlmanac.js:skyAlmanac` 第 59 到 62 行）的算法如下。

1. lunarOffset 等于 (用 `seed+'-firmament'` 的随机数发生器取第一个随机数 减 0.5)×0.65。
2. angle 等于 2π×(((time 加 shift) 除以 12) 的小数部分) 加 lunarOffset。12 天是一个朔望周期。
3. 月相名称取自八个名称的表，下标是 round(angle×8/(2π)) 加 8 后对 8 取余，表从满月开始。
4. 亮面百分比 light 等于 round(50 加 50×cos(angle))。

angle=0 是满月，angle=π 是新月。`shift` 是一个小修正，让日食那天的月相正好经过新月。

片元里的月面（`horizon.js:nightSky` 第 70 到 81 行）：

片元里画月面（`horizon.js:nightSky` 第 70 到 81 行）分以下步骤。lunation 是月相角。

1. moonlight 等于 0.5 加 0.5×cos(lunation)。
2. 月晕：把颜色 (0.24, 0.32, 0.46) 乘以 nearMoon（视线与月亮方向的点积）的 155 次方，再乘 0.58 和 moonlight，加到夜空色上。满月时最强。
3. 在月亮周围建立切平面坐标。east 是月亮方向与竖直向上方向的叉积（归一化）；xy 的两个分量是视线方向分别与 east、与 (east 叉月亮方向) 的点积，再除以 0.029。月面半径因此是 0.029 弧度。
4. 只有 nearMoon 大于 0.993 且 xy 长度的平方小于 1.2 时才画月面。
5. 把月面当作单位球：球面 z 坐标 n 等于 sqrt(1 减 xy 长度的平方)，下限为 0。
6. 光照项 phase 等于 xy.x×sin(lunation) 加 n×cos(lunation)，即球面法线与太阳方向的点积。
7. 明暗界线 terminator 等于 smoothstep(-0.053,0.05,phase)。
8. 月海纹理 grey 等于 fbm(7×xy) 加 0.12×val(42×xy)。
9. 月面颜色等于 (1.13, 1.19, 1.36)×(0.69 加 0.39×grey)×(0.037 加 terminator×(0.78 加 0.28×n))。
10. 月面与背景的混合比例等于 (1 减 smoothstep(0.955,1.024, xy 长度的平方))×smoothstep(0.002,0.084,moonlight)。

要点：把月面当成一个单位球，球面法线的三个分量是 xy.x、xy.y、n，太阳方向在月面坐标里的三个分量是 sin(lunation)、0、cos(lunation)，两者点积大于 0 的一侧是亮面。暗面保留 0.037 的地照亮度。新月时（moonlight 小于 0.002）整个月面不画。

### 2.4 日食

日程（`horizonAlmanac.js:conjunction` 第 12 到 22 行）：每年一次，发生在当年四个新月之一。

日食日程的参数（`horizonAlmanac.js:conjunction` 第 12 到 22 行）按顺序取随机数（用日食专用种子的发生器，每次取下一个）。

1. 食甚时刻 hour 等于 9.25 加 round(随机数×6)/4，范围是 9:15 到 10:45。
2. 新月日 newMoon 等于 year×48 加 floor(随机数×4)×12 加 6 减 lunarOffset×12/(2π)，即当年四个新月中的一个。
3. 食甚时间 peak 等于 round(newMoon) 加 (hour 减 8)/24。
4. 月面相对日面的半径 radius 等于 1.059 加 随机数×0.033。
5. 最近时两圆心的距离 impact 等于 (随机数 减 0.5)×0.076。
6. 月亮划过日面的方向角 inclination 等于 (随机数 减 0.5)×0.68。
7. 全程时长 duration 等于 (158 加 floor(随机数×37))/1440 天，即 158 到 194 分钟。

每帧的状态（`solarEclipse` 第 34 到 47 行）：

每帧的状态（`solarEclipse` 第 34 到 47 行）按以下步骤计算。

1. u 等于 2×(time 减 peak)/duration，范围 -1 到 1。
2. path 等于 sqrt((1 加 radius) 的平方 减 impact 的平方)×u×(0.16 加 0.84×|u|)。这样食甚附近速度放慢，全食多停留一会儿。
3. distance 等于 path 与 impact 的合成长度。
4. coverage 等于 `obscured(radius,distance)`，即两圆相交面积占日面的比例。
5. darkness 等于 0.38×coverage 加 0.62×coverage 的 8 次方。它传给 night，只有接近全食才明显变暗。
6. 把 (path, impact) 绕原点旋转 inclination，得到月面中心在日面切平面里的位置 (x, y)。

`obscured(r,d)` 是标准的两圆相交面积公式：`a=acos((d²+1-r²)/(2d))`，`b=acos((d²+r²-1)/(2dr))`，结果 `(a+r²b-d·sin a)/π`。

三个 uniform：`coverage`、`transit=(x,y,radius)`、以及被 `darkness` 抬高的 `night`。

天空球里的响应（`horizon.js:110` 到 `125`）：

天空球对日食的响应（`horizon.js:110` 到 `125`）按以下步骤。

1. totality 等于 smoothstep(0.82,1,coverage)。
2. totality 大于 0 时，算一个全食天空色：先在 (1.03, 0.39, 0.119) 和 (0.135, 0.188, 0.266) 之间按 smoothstep(0.01,0.155,height) 混合；再向 (0.003, 0.009, 0.034) 混合，比例是 1 减 exp(-8.2×max(0, height 减 0.092))。全食时四周地平线仍被太阳照亮，天顶近黑。
3. 天空色按 totality 向这个全食天空色混合。
4. starlight：coverage 大于 0 时取 totality，否则取 night。全食时会出星星，但不画月亮、极光和流星。
5. coverage 大于 0 且 sun 大于 0.974 时，调用 `eclipseLight`（日冕，见下一节）。

### 2.5 日冕（horizonCorona.js:eclipseLight）

坐标：在太阳的切平面上取正交坐标 `p`，单位是太阳视半径（0.02847 弧度）。q（p 减 transit.xy） 是相对月面中心的坐标，limb（q 的长度减 transit.z） 是到月面边缘的有符号距离。

`eclipseLight` 的第一部分画月面剪影和剩下的日面，按以下步骤。

1. penumbra 等于 smoothstep(0.79,0.999,coverage)。
2. 抗锯齿宽度 w 等于 max(0.003, fwidth(limb)×0.6)。
3. 月面边缘山谷起伏 terrain 等于 val(q×49)×0.012 加 val(q×14)×0.009 减 0.01。
4. visible 等于 smoothstep(-w,w, limb 加 terrain)，1 表示没被月亮挡住。
5. disc 等于 1 减 smoothstep(1-w,1+w,radius)，表示日面。
6. 黑色 black 取 (0.00058, 0.0011, 0.003)。
7. 前景色 foreground 等于 0.86×(rim 与 zenith 按 1 减 exp(-max(0,d.y)×4.35) 混合)。
8. 月面剪影：天空色向“前景色与 black 按 penumbra 混合的颜色”混合，比例是 (1 减 visible)×smoothstep(0.03,0.32,coverage)。
9. 剩下的月牙形日面：天空色加 glow×disc×visible×(2.66 减 0.66×min(1,radius) 的 4 次方)。这一项让日面边缘比中心暗，叫临边昏暗。

当 `radius<7` 且 `coverage>.36` 时画日冕，共五层：

当 `radius<7` 且 `coverage>.36` 时画日冕，共五层，再加钻石环。其中 `radial` 是 p 的归一化方向（只有方向，没有长度）。

1. 离日面边缘的高度 h 等于 max(0, radius 减 1)。
2. 射线弯曲量 twist 等于 0.082×log(1 加 h)×sin(radial.y×5 加 radial.x)。
3. 噪声取样方向 thread 等于 radial 加上“radial 逆时针转 90 度的向量”乘 twist，让射线随高度轻微弯曲。
4. 三个噪声：petals 等于 val(thread×3.1 加 27)，grain 等于 val(thread×21.4 加 3.4)，braid 等于 val(thread×62.9)。
5. flare 等于 (0.63×petals 加 0.27×grain 加 0.1×braid，限制在 0 到 1) 的平方。
6. 第一层，长射线 streamer 等于 (0.035 加 0.33×flare)×exp(-h/(0.31 加 1.46×flare))。
7. rays 等于 (0.53 加 0.23×grain 加 0.24×braid)×streamer×(1 减 smoothstep(3,6,h))。
8. 第二层，内冕 pearly 等于 exp(-3.6×h)×(0.28 加 0.67×flare 加 0.27×grain)。
9. 第三层，月面边缘的亮环 edge 等于 exp(-15×|limb|)。
10. 日冕主色 halo 等于 (0.49, 0.76, 1.16)×rays 加 pearly×(0.88, 0.96, 1.14)。
11. halo 再加 (1, 0.83, 0.63)×edge×(1.41 加 2.52×grain)。
12. 第四层，玫瑰红色球和日珥：loops 等于 smoothstep(0.68,0.88,val(radial×13.5))；blush 等于 loops×exp(-29×|limb 减 0.049×grain|)；halo 再加 (2.7, 0.091, 0.037)×blush。
13. 第五层，钻石环，是第二、第三接触点处的一颗亮珠。distanceToContact 等于 transit.xy 的长度 减 (transit.z 减 1)；jewel 是 transit.xy 取反后的归一化方向；contact 等于 exp(-26×|distanceToContact|)；bead 等于 p 到 jewel 的距离；halo 再加 (1.96, 1.59, 0.98)×contact×(exp(-bead×6) 加 6×exp(-bead×24))。
14. 最后天空色加 halo×visible×smoothstep(0.36,1,coverage)×(0.1 加 0.9×penumbra)。

关键是噪声只用方向向量 `radial` 取样（不用半径），所以纹理沿径向拉成射线。

界面上的日食和极光提示文字在 `horizonWatch.js`，只改 DOM，不画三维内容。

## 3. 星星、流星雨、极光、云层

这四样都画在同一个天空球片元着色器里，没有单独的几何体。它们共用一张 256×256 的单通道随机噪声贴图 `lattice`（`horizon.js:weatherMap`，`RedFormat`，RepeatWrapping，带 mipmap）和两个取样函数（`horizon.js:air`）：

两个取样函数的做法如下（都在 `horizon.js:air` 里）。

1. 值噪声 `val(p)`：取 p 的整数部分 floor 和小数部分 f；把 f 做手动的 smoothstep 插值，即 f×f×(3 减 2f)；取样位置等于 (floor(p) 加这个插值结果 加 0.5)/256；返回 `lattice` 贴图红通道的值。
2. 分形噪声 `fbm(p)`：旋转放大矩阵 turn 是 2×2 矩阵，第一列 (1.74, -1.08)，第二列 (1.08, 1.74)，每层放大约 2.05 倍。共四层，振幅依次是 0.532、0.261、0.133、0.074。第一层直接用 p。之后每层先令 p 等于 turn 乘 p 再加偏移，偏移依次是 (72, 24)、(27, 99)、(88, 39)，再取 val 乘该层振幅。四层相加。

### 3.1 星星

（`horizon.js:starfield` 和 `nightSky` 第 50 到 67 行）

把视线方向投到一个平面上：平面坐标 stars 等于 d 的 (x, z) 分量除以 (d.y 加 1.24)。把平面分成格子，每格最多一颗星：

星点函数 `starfield(position, density)` 的做法如下。

1. tile 是 position 的整数部分，uv 等于 (tile 加 0.5)/256。
2. 在 `lattice` 贴图上取三个值，位置分别是 uv、uv 加 (0.328125, 0.234375)、uv 加 (0.12890625, 0.6171875)。第一个叫 scatter，表示这一格有没有星；第二个叫 size，决定大小和星在格内的 x 位置；第三个叫 b，决定闪烁相位和星在格内的 y 位置。
3. 星在格内的偏移 offset 等于 position 的小数部分 减 (0.16 加 0.68×(size, b))。
4. scale 等于 0.011 加 0.028×size 的平方。d 等于 offset 除以 scale。
5. 返回值等于 step(density, scatter)×(0.676 加 0.283×sin(twinkle×(1 加 b) 加 size×63))×(exp(-d·d) 加 0.1×exp(-d·d×0.12))。前一部分是高斯核，后一部分是一圈弱光晕。

调用方式：星星总亮度 s 等于 starfield(stars×57, 0.843) 加 0.68×starfield(stars×93 加 9, 0.84)，是两层，各约 16% 的格子有星。夜空色加 (0.83, 0.89, 1)×s×smoothstep(0.008,0.088,d.y)×2.17，贴近地平线时淡出。

twinkle 等于 time×0.87。银河是一条带状的暗光：

银河是一条带状暗光，做法如下。

1. nebula 等于 fbm(stars×6 加 37)。
2. dust 等于 (1 减 视线与方向 (0.66, -1, -0.21)（归一化）的点积的绝对值) 的 8 次方，取下限 0。
3. 夜空色加 (0.102, 0.098, 0.163)×dust×smoothstep(0.32,0.8,nebula)。

整个夜空按 `starlight` 混入：当 starlight 大于 0.018 时，天空色按 starlight 的比例向函数 `nightSky` 算出的夜空色混合。

### 3.2 流星雨

日程（`horizonAlmanac.js:63` 到 `68`）：每 6 个夜晚里有一个夜晚有流星雨，具体哪一夜由随机数发生器决定，它的种子是 seed 加 ':meteors:' 再加时段编号 slot；只在日落后到日出前有效；八个名字之一。强度 shower：当晚有流星雨时等于 (1 减 clouds) 的平方，否则为 0，阴天基本看不到。

画法（`horizon.js:85` 到 `101`）：只在朝北（d.z 小于 -0.45）且仰角大于 0.02 的区域画，同时最多 3 颗。

流星在朝北的区域画，做法如下（`horizon.js:85` 到 `101`）。先取 point 等于 d.xy 除以 max(0.38, -d.z)，这是北面天空的平面坐标。然后对 i 等于 0、1、2 各画一颗：

1. 时间 t 等于 time×(0.38 加 i×0.12) 加 i×9.86。三颗周期约 2.6、2.0、1.6 秒。f 是 t 的小数部分。
2. 随机种子 k 等于 (t 的整数部分, i×19)，每一发换一次。
3. 起点 start 等于 (-0.65 加 1.28×val(k), 0.161 加 0.324×val(k 加 7))。
4. 方向 dir 等于 (start.x 加 0.17, -0.49 加 0.3×val(k 加 2)) 归一化。这样所有流星都从同一个辐射点向外。
5. v 等于 point 减 start。x 等于 v 与 dir 的点积，r 等于 v 与 dir 垂直方向的点积的绝对值。
6. tip 等于 f×0.553 减 x，是到流星头的距离。
7. 尾迹 tail 等于 smoothstep(-0.004,0.003,tip)×(1 减 smoothstep(0.002,0.117,tip))×exp(-r×1210)。
8. 头部亮点 fire 等于 exp(-(tip 与 r 的合成长度)×476)。
9. 可见度 burn 等于 smoothstep(0,0.053,f)×(1 减 smoothstep(0.31,0.59,f))，只在周期前 59% 可见。
10. 夜空色加 shower×burn×(1, 0.83, 0.48)×(1.9×fire 加 tail)。

### 3.3 极光

分三步：算今晚的强度，在 CPU 上把三层帘幕的下边缘写进一张数据贴图，在片元着色器里沿视线取样。

强度（`horizonAurora.js`）：

今晚极光强度的算法如下（`horizonAurora.js`）。

每晚一组随机数 `magneticNight`：

1. 磁纬 latitude 等于 49 加 19×(用 `seed+':magnetic-pole'` 的发生器取第一个随机数)。每个世界固定一个值。
2. winter 等于 0.5 加 0.5×cos((evening 减 41)×2π/48)。
3. storm 等于 smooth(0.784,0.963,wind) 的平方。只有少数夜晚是磁暴。
4. flux 等于 (0.023 加 0.1×wind 的平方 加 0.905×storm)×(0.68 加 0.016×(latitude 减 49) 加 0.32×winter)，限制在 0 到 1。
5. tilt 等于 (随机数 减 0.5)×0.34。

再由 `auroraState` 得到当前强度：

1. darkness 取两项中较大者：smooth(日落加 0.35，日落加 1.86，hour)，以及 1 减 smooth(日出减 1.6，日出减 0.14，hour)。
2. transmission 按天气取值：Mist 0.32，Rain 0.074，Storm 0.008，Snow 0.092，其他天气 1。
3. magic 取最近 0.48 天内的法术事件：aurora 为 1，rift 为 0.29，ward 为 0.185；再乘 (1 减 smooth(0.065,0.46,经过的时间))。
4. strength 等于 (flux 加 magic，限制在 0 到 1)×darkness×transmission。

uniform：curtain 等于 strength；pole 的两个分量是 tilt 和 (68 减 latitude)×0.011；violet 等于 0.18 加 0.41×winter 加 0.55×magic，限制在 0 到 1。

数据贴图（`horizonCurtains.js:Curtains`）：2048×9 的 RGBA 字节贴图，横轴是方位角（范围 3.8 弧度），每层帘幕占 3 行（帘幕折回自己时换一行，这样前后两折可以叠加）。每 1/30 秒重写一次。三层的参数：

| 层 | 高度 altitude | 折叠频率 | 漂移速度 | 权重 |
|---|---|---|---|---|
| 0（远） | 0.14 | 8.43 | 0.126 | 0.59 |
| 1（近） | 0.252 | 6.96 | -0.161 | 1 |
| 2 | 0.362 | 5.7 | 0.126 | 0.46 |

每层沿参数 `s`（-2.1 到 2.1，1320 步）走一遍：

每层帘幕沿参数 s（-2.1 到 2.1，共 1320 步）走一遍，每步算三个量。clock 是时钟，phase 是该层的相位。

1. bend 等于 freq×s 加 clock 加 0.41×sin(3.72×s 减 0.6×clock 加 phase)。
2. bearing（方位）等于 s 加 (0.16 加 layer×0.017)×sin(bend) 加 0.017×sin(2.23×bend 减 0.31×clock)。方位来回摆动，形成折叠。
3. height（高度）等于 altitude×(1 加 0.258×sin(bend 减 0.6) 加 0.259×sin(3.8×s 减 0.57×clock) 加 0.075×cos(13.23×s 加 phase 减 0.32×clock) 加 0.025×sin(27×s 加 clock))。

每个纹素写四个通道：R 和 G 合起来存下边缘高度（16 位），B 存亮度，A 存一个“颜色和高度”参数。亮度来自三个频率的一维噪声：

亮度来自三个频率的一维噪声 n(·)，每个纹素按以下步骤算（wave 是沿帘幕的位置参数）。

1. broad 等于 n(wave×5.37 加 phase×4.5)。
2. fine 等于 n(wave×145.13 加 phase 相关偏移)。
3. silk 等于 n(wave×473.7 减 phase 加 time×0.41)。
4. pulse 等于 0.6 加 0.4×n(wave×22.6 加 phase×4 加 time×0.12)。
5. fold 等于 min(1, 1.41/(0.4 加 |x 减 prev|))，x 与 prev 是相邻两步的方位。帘幕正对视线折叠处更亮。
6. sparkle 等于 (0.52 加 0.17×fine 加 0.31×silk)×(0.43 加 0.57×broad)×pulse。
7. 亮度 strength（写入 B 通道）等于 weight×(0.156 加 0.87×sparkle)×(0.71 加 0.64×fold)。
8. A 通道等于 0.25×fine 加 0.18×silk 加 0.57×broad。

写完后做一次边缘处理（第 76 到 82 行）：在每段的两端 11 个纹素内把亮度淡出，并把高度复制到相邻的空纹素，避免双线性过滤把弧线拉向地平线。

片元（`horizonCurtains.js:borealisGLSL`）：

片元里沿视线对帘幕数据贴图取样（`horizonCurtains.js:borealisGLSL`），步骤如下。direction 是视线方向，pole 是磁极偏移，folds 是帘幕数据贴图，curtain 是今晚强度，violet 是紫色比例。

1. ground 等于 direction 的 (x, z) 分量减 pole×direction.y。沿磁场方向投影，光柱略向磁天顶汇聚。
2. bearing 等于 atan(ground.x, -ground.y)。
3. 横向纹理坐标 col 等于 bearing/3.8 加 0.5。
4. high 等于 direction.y 除以 max(0.14, ground 的长度)。
5. 如果 |bearing| 大于 1.88，或 high 小于 0.035，或 high 大于 2.35，这个像素没有极光，返回黑色。
6. 对 j 从 0 到 8 共 9 行逐行取样：在 folds 贴图上取 (col, (j 加 0.5)/9) 的像素 line。line.z（亮度）小于 0.001 就跳过这一行。
7. 下边缘高度 base 等于 line.x 加 line.y/255。
8. dy 等于 (high 减 base)/max(0.07, base)，表示在下边缘之上多少。y 等于 max(0, dy)。
9. height 等于 y/(0.5 加 1.04×line.a)。
10. 绿色主体 oxygen 等于 smoothstep(-0.047,0.096,dy)×exp(-3.95×height)，向上指数衰减。
11. 下边缘亮线 fringe 等于 exp(-|dy 减 0.019|×15.4)。
12. bloom 等于 0.133×exp(-|dy|×3.15)。
13. 上部紫色 violetRay 等于 smoothstep(0.025,0.52,height)×exp(-1.94×height)。
14. cyan 等于 0.08 与 0.82 按 line.a 混合。
15. 绿色 green 等于 (0.014, 1.04, 0.26) 与 (0.019, 0.75, 0.91) 按 (cyan×0.58 加 violet×0.2) 混合。
16. 上部颜色 top 等于 (0.263, 0.095, 0.59) 与 (0.78, 0.125, 0.73) 按 violet 混合。
17. 这一行的光 ray 等于 green×(oxygen 加 0.31×fringe 加 bloom) 加 top×violetRay。
18. 下边缘下方的品红镶边：ray 再加 (0.34, 0.072, 0.31)×exp(-|dy 加 0.023|×33)×(0.36 加 violet)。
19. 累加 light 加上 line.z×ray。
20. 九行都处理完后，返回 light×curtain×(1 减 smoothstep(1.23,1.88,|bearing|))。

极光还会反过来影响别的东西：天顶和地平线色偏青紫（第 1.2 节）；云层厚度减 0.118×curtain 并加青色边光；正交镜头下半球光偏 0x66ffe0（第 1.1 节）。

### 3.4 云层

没有云的几何体。云是天空球片元里的一个“虚拟弯曲云面”（`horizon.js:129` 到 `155`）：

云层（`horizon.js:129` 到 `155`）只在 d.y 大于 -0.052 的像素里计算，步骤如下。

1. 把视线投到一个弯曲的平面：p 等于 d 的 (x, z) 分量除以 (0.18 加 height)，再乘 1.9。
2. 风 w 等于 (-0.042, 0.008)×time×drift，其中 drift 等于 0.54 加 0.025×风速。
3. 高处被风拉长的卷云 cirrus 等于 fbm(p 的 x 乘 0.41、y 乘 1.7，加 w×0.42 加 (97, 8))。
4. 把 p 加上 w，再加 (0.32, -0.17)×cirrus。
5. toward 是太阳方向在 xz 平面的分量（加 0.001 防止零向量）归一化后乘 0.123。
6. a 等于 fbm(p×0.92)。light 等于 fbm(p×0.92 加 toward)。向太阳方向偏移再取一次，用两者差值当光照。
7. small 等于 fbm(p×2.85 加 (17, 29) 加 w×0.48)。
8. detail 等于 val(p×15.19 加 small×1.31)。
9. billow 等于 a×0.745 加 small×0.19 加 detail×0.065。
10. density 等于 billow 加 weather×0.366 加 highCloud 减 0.27×coverage×sun 的 11 次方 减 0.118×curtain。
11. cover 等于 smoothstep(0.511,0.623,density)，表示有没有云。thickness 等于 smoothstep(0.512,0.793,density)，表示云有多厚。
12. 朝太阳一侧的亮边 edge 等于 0.48 加 3.3×(a 减 light) 加 0.63×(small 减 0.42)，限制在 0 到 1。
13. 暗部色 shade 在蓝灰 (0.358, 0.436, 0.552) 与日落紫褐 (0.31, 0.211, 0.257) 之间按 gold 混合。
14. 亮部色 lit 在暖白 (1, 0.976, 0.887) 与日落橙 (1.14, 0.579, 0.268) 之间按 gold 混合。
15. 云色 cloud 在 shade 与 lit 之间按 (1 减 thickness)×edge 加 0.21×edge 加 0.083（限制在 0 到 1）混合。
16. 太阳附近透光：cloud 加 glow×sun 的 9 次方×(0.75 减 0.45×thickness)。
17. 阴雨：cloud 向 (0.234, 0.282, 0.36)×(0.76 加 0.83×edge) 混合，比例 weather×0.81。统一压成灰蓝。
18. 夜：cloud 向夜色混合，比例是 night。夜色等于 (0.012, 0.021, 0.069) 与 (0.084, 0.116, 0.209) 按 edge 混合，再加 (0.15, 0.22, 0.37)×moon 的 45 次方×(0.5 加 0.5×cos(lunation))。夜里云近黑，月亮附近有银边。
19. 全食：cloud 向全食色混合，比例是 totality。全食色等于 (0.007, 0.013, 0.036) 与 (0.17, 0.237, 0.297) 按 edge 的平方混合，再加 (0.94, 0.24, 0.068)×exp(-height×17)。云近黑，地平线有一圈橙红。
20. 极光染色：cloud 加 curtain×(0.007, 0.045, 0.053)×edge。
21. 卷云细丝 wisps 等于 smoothstep(0.552,0.761,cirrus)×0.17。
22. 地平线淡出 fade 等于 smoothstep(-0.051,0.046,d.y)。
23. 天空色向 cloud 混合，比例是 (0.91×cover 加 wisps×(1 减 cover))×fade。

要点：
- 用 `fbm` 在原位置和朝太阳偏移后的位置各取一次，两者的差当作方向光照，不需要法线。
- 天气通过 weather×0.366 直接加到密度上。Storm 时 clouds=1，几乎全天有云。
- 日食时太阳周围的云被减薄（密度公式里减去 0.27×coverage×sun 的 11 次方），保证能看到日冕。

### 3.5 Starfall 浑天仪的星尘（starfall.js）

这是塔顶的一件装置，不是天空的一部分，但它的星尘做法可以单独重用。

- `starDust`（第 242 到 305 行）：一个 `InstancedBufferGeometry`，每个实例是一张 1×1 的面片，容量 256 个。实例属性 `source`（位置）、`glint`（大小、亮度、十字光芒强度）、`tint`（颜色）。材质 `transparent:true, depthWrite:false, blending:AdditiveBlending`，renderOrder 4。
- 顶点：先把中心变到视空间，再在视空间里加 顶点 xy 位置乘 glint.x，得到始终面向相机的面片。
- 片元：

星尘片元着色器的步骤如下，p 是面片内的坐标（范围 -1 到 1）。

1. r 等于 p 的长度，r 大于等于 1 就丢弃该像素。
2. u 等于 1 减 r。
3. 十字星芒 crosshair 等于 exp(-|p.x×p.y|×125)。
4. beam 等于 rays（十字光芒强度）×crosshair×u 的平方。
5. core 等于 u 的 4 次方×0.9 加 u 的 28 次方×1.3，是软光晕加亮核。
6. 输出颜色等于 rgb×(core 加 beam)，透明度为 1（用加法混合）。

- 调色板：0x46dffa、0xffbf62、0xbe96ff、0xd5fdff、0x67f9d4。
- 每帧用 函数 `put`（参数依次是 x、y、z、大小、透明度、颜色序号、星芒强度） 重新填一遍，再 `flush()`。80 颗螺旋上升的尘粒、16×2 个星座顶点、3 个月亮、若干固定光点。
- 时间表（`alignment`，第 13 到 20 行）：每晚 22 点三环对齐。h 等于 hour 减 22。gathering 是两个平滑过渡的乘积：h 从 -1.17 到 -0.13 由 0 升到 1，h 从 0.39 到 1.12 由 1 降到 0。wings 同样是两个过渡的乘积：h 从 -0.42 到 0.015 由 0 升到 1，h 从 0.46 到 0.98 由 1 降到 0。flash 在 h 等于 0 时为 1，|h| 增大到 0.26 时平滑降到 0。星座连线是 `LineSegments`，颜色 0x9ff5ff，additive，透明度 `.64*wings`。
- 水晶（`prism`）是 9 边 4 段的刻面体，自定义着色器，底色 (0.034, 0.043, 0.38) 到 (0.048, 0.86, 1.08)。
- 黄铜材质 `MeshPhongMaterial`（使用顶点色，高光指数 34，高光色 0x9c7852），在 `onBeforeCompile` 里加了一段自发光和菲涅耳冷光，夜里不靠场景灯也能亮（第 60 到 75 行）。

### 3.6 Highkeep 天文钟（astronomical.js）

同样是装置。全部用 `Plate`（Batch 的子类）拼出：`circle`（圆盘）、`band`（圆环）、`needle`（八角星浮雕）、`relief`（挤出的多边形）、`turned`（车削件）。材质 `MeshPhongMaterial`（使用顶点色，高光指数 27，高光色 0x665331）。动作全部是城镇时间的函数（`highkeepPhase`，第 62 到 71 行）：正午和日落各表演一次，`offset` 是距这两个时刻的小时数，门扇 `open`、小人出场 `step`、鞠躬 `salute`、敲钟 `strike` 都由 `smooth` 窗口算出。表盘上有一个每天转一圈的小太阳和小月亮（绕 z 轴的旋转角等于 -2π×(hour 减 12)/24）。钟声由 `main.js:158` 调 `sound.clockChime(i)`。

## 4. 云影、雾和山谷里的薄霭

### 4.1 云影：在后期合成里做（lens.js 第 81 到 95 行）

云影不是投在地面上的阴影，而是后期着色器根据深度图还原世界坐标后乘上去的一层明暗：

云影是后期着色器在条件 `outside` 为真且深度 z 小于 86 时做的（`lens.js` 第 81 到 95 行），步骤如下。

1. 用深度图和相机逆矩阵 `eyeToWorld` 还原像素的世界坐标 world。
2. 云图取样位置 position 等于 world 的 (x, z) 加 world.y×(0.48, 0.25)。高处的点沿太阳方向错开，影子会爬上屋顶。
3. 漂移 drift 等于 (-0.0041, 0.0016)×clock。
4. shade 等于 0.74×(云图在 position×0.012 加 drift 处的红通道) 加 0.26×(云图在 position×0.036 加 drift×1.68 处的红通道)。
5. cover 等于 smoothstep(0.42,0.68, shade 加 0.07×cloudiness)。
6. sun 等于 light×(1 减 cloudiness×0.79)，light 等于 1 减 night。
7. 像素颜色 c 乘以 (1.07, 1.05, 1.02) 与 (0.76, 0.82, 0.94) 之间按 cover×sun 的混合色。亮处略暖略亮，影里偏冷偏暗。
8. 画面左上角方向的一束暖光：haze 等于 (1 减 1.27×(v 到 (0.11, 1.06) 的距离)，取下限 0) 的 3 次方；beam 等于 0.74 加 0.14×sin(v.x×18 减 v.y×7) 加 0.07×sin(v.x×43 加 v.y×22)；c 加 (0.63, 0.37, 0.137)×haze×sun×beam。v 是屏幕 uv。
9. c 再加 (0.009, 0.007, 0.004)×sun。

- `sky` 这张贴图就是 `air.js:cloudMap` 生成的 128×128 可平铺噪声（5 个倍频，从 4 到 64，振幅 0.5×(4/频率) 的 0.85 次方）。同一张贴图也给烟雾和薄霭粒子用。
- 接线方式：`world.js:118` 把 `air.uniforms` 存到 `scene.userData.air`，`lens.js:119` 到 `121` 读出 `billow`、`time`，并取 cloudiness 等于 max(rain, snow, mist)。室内和地下场景没有 `userData.air`，所以 `outside=false`，不画云影。
- 夜里 `sun=0`，云影和暖光束都消失。阴雨天云影对比度降到约 21%。

### 4.2 场景雾

线性雾 `T.Fog`，参数见第 1.1 节。Mist 天气把 near 从 54 拉到 38、far 从 84 拉到 74。

### 4.3 山谷里的薄霭带（air.js，vapor 的第三种粒子）

薄霭是一批很宽很扁的面向相机的面片，放在固定位置慢慢横移（`air.js:Air` 第 264 到 267 行和 `vapor` 第 119 到 135 行）。

分布：共 37 片。前 14 片放在镇子后面，z 等于 -14 减 4×随机数，种类 3；后 23 片随机放在 x 在 -23.5 到 23.5 之间、z 在 -12 到 15 之间，种类 2。高度是 max(-0.46, 地面高度) 加 0.61，所以低洼处和河道上的薄霭贴着水面，坡上的贴着坡面。

薄霭片的顶点着色器每帧按以下步骤摆放每一片，time 是时间，seed 是该片的四个随机数，phase 是该片相位。

1. life 等于 time×0.042 加 seed.x 的小数部分，约 24 秒一个周期。
2. 位置 p.x 加 (life 减 0.5)×6.6，即横移 6.6 个单位。
3. p.z 加 0.81×sin(phase 加 life×3)。
4. 面片大小 size 等于 (3.7 加 2.48×seed.z, 0.64 加 0.81×seed.y)，宽 3.7 到 6.2，高 0.64 到 1.45。
5. pitch 等于视图矩阵第二行第三列的绝对值，表示相机俯仰。
6. 沿视线方向把面片向后倾，底边贴地：push 等于 -0.85×st.y×size.y×sqrt(1 减 pitch 的平方，取下限 0)。st 是面片内坐标。
7. size.y 再乘以 1 与 pitch 之间按 0.85 的混合值。
8. 基础透明度 haze 等于 0.18×mist 加 0.048×rain 加 0.032×snow；种类大于 2.5（镇子后面那 14 片）时再加 0.088。
9. 颜色 ink 的 rgb 是 (0.86, 0.9, 0.895) 与 (0.19, 0.26, 0.414) 按 dark 混合，alpha 等于 haze×sin(π×life)。

晴天时只有镇后那 14 片可见（透明度最高 0.088）；Mist 天所有 37 片都出现（最高 0.18 到 0.27）。

片元用噪声贴图把矩形边缘打散成云絮（`vaporShade`）：

片元着色器 `vaporShade` 用噪声贴图把矩形边缘打散成云絮，步骤如下。billow 是噪声贴图，r2 是面片内到中心距离的平方。

1. uv 等于 st×0.42 加 detail（该片的细节偏移）。
2. a 等于 billow 在 uv 加 (0.025, -0.058)×time 处的红通道。
3. b 等于 billow 在 uv×1.73 加 (-0.024, -0.011)×time 处的红通道。
4. textureMask 等于 0.66×a 加 0.34×b。
5. edge 等于 1 减 smoothstep(0.04,0.98, r2 加 0.56×(0.5 减 textureMask))。
6. 透明度乘以 edge×smoothstep(0.16,0.75,textureMask)。
7. 颜色 rgb 乘以 0.89 加 0.23×textureMask 加 st.y×0.065。

同一个图层里还有另外两种粒子：
- 烟囱烟（种类 0）：每个烟囱 19 片，life 等于 time×(0.204 加 0.046×seed.w) 加 seed.x 的小数部分（约 4 到 5 秒），上升 `2.06+.73*seed.w`，随 life 的平方向 +x 偏（风），Storm 时风加 0.83。颜色白天 `(.95,.916,.824)`，夜里 `(.255,.32,.45)`，透明度 0.27，冬天乘 1.33，雨天乘 0.75。
- 瀑布水雾（种类 1）：19 片，放在 函数 `riverX` 在 -11.7 处的值 附近 y=-0.45，周期约 2.3 秒，颜色 (0.77, 0.99, 1)，透明度 0.113。

### 4.4 远山里的雾（只在透视远景里，horizonTerrain.js:rockFragment 第 129 到 139 行）

远山不用 three.js 的雾，而是自己把岩石色向“空气色”混合：

远山雾的做法如下（`rockFragment`），cliff.z 是归一化海拔。

1. groundFog 等于 1 减 smoothstep(0.025,0.46, cliff.z 加 0.25×(grain 减 0.48))。低处雾浓。
2. veil 等于 0.194 加 0.094×belt 加 (0.52 加 0.13×belt)×groundFog 加 0.36×weather。belt 是第几圈山（0、1、2），越远越浓。
3. vapour 等于 fbm(hill.xz×0.029 加 (time×0.034, 0) 加 hill.y×0.077)，是漂移的云带。
4. depth 等于 1 减 smoothstep(0.04,0.27, |0.346 加 0.19×(vapour 减 0.5) 减 cliff.z|)。只停在海拔 0.35 附近的山腰。
5. veil 再加 depth×0.27×smoothstep(0.38,0.7,vapour)。
6. back 等于 (太阳方向与视线方向的点积，取下限 0) 的 13 次方。
7. 空气色 air 等于 rim 与 zenith 按 0.25 加 0.09×belt 混合，再乘 0.84 加 0.056×belt。
8. 逆光时雾染成金色：air 向 (1, 0.651, 0.315) 混合，比例是 back×gold×0.55×(1 减 night)。
9. 结果等于岩石色 body 与 air 按 clamp(veil, 0.02, 0.94) 混合。

因为空气色取自 `rim` 和 `zenith`，远山自动和天空球在任何时刻都接得上。

## 5. 雨、雪、风暴、闪电

### 5.1 共用的粒子框架（air.js:layer，第 13 到 65 行）

每个图层是一个 `InstancedBufferGeometry`：一个 2×2 的四边形，加两个每实例属性 `origin`（位置 x、y、z 加种类）和 `seed`（四个随机数）。位置全部在顶点着色器里由 `time` 算出，CPU 每帧只改 uniform。顶点着色器把中心变到视空间后再加旋转过的偏移，得到面向相机的面片；透明度小于 0.001 的实例被移到屏幕外（把裁剪坐标设为 (2, 2, 2, 1)）。材质开启透明、关闭深度写入，混合方式普通（灯笼图层是 additive），renderOrder 3（additive 为 4），`raycast` 置空以免挡住点击。

九个 uniform，名字依次是 `time`、`dark`、`rain`、`storm`、`snow`、`mist`、`winter`、`autumn`、`spring`。天气和季节的值不是直接跳变，而是指数趋近：每帧把 uniform 值向目标值移动：新值等于旧值加 (目标值减旧值)×(1 减 exp(-dt×1.91))（`air.js:update`），大约 1 秒内完成过渡。

### 5.2 雨和雪（showers，第 220 到 249 行）

共 3900 个实例，初始位置随机分布在 `x∈[-32,30]`、`y∈[12,13.2]`、`z∈[-24,29]`。前 2100 个是雨，后 1800 个是雪。只有 `rain+snow>.003` 时图层可见。

雨：

雨滴在顶点着色器里按以下步骤算。life 是年龄，seed 是该实例的四个随机数，p 是位置。

1. life 等于 seed.x 加 time×(0.86 加 0.34×seed.y) 的小数部分。每滴 0.83 到 1.16 秒落完。
2. 下落向量 fall 等于 (1.85 加 storm×2.8, -13, -0.7)。风暴时水平分量从 1.85 加到 4.65。
3. p 加 fall×life。
4. 把 fall 用视图矩阵变到视空间，取 xy 分量作为屏幕上的投影方向；面片旋转角等于该方向的反正切减 1.570796，让面片沿下落方向在屏幕上对齐。
5. 面片大小 size 等于 (0.017 加 seed.z×0.009, 投影长度×(0.016 加 0.015×seed.w))，是一条细长条。
6. 颜色 ink 等于 (0.63, 0.805, 1)，透明度等于 rain×(0.22 加 0.14×seed.z 加 0.085×storm)。
7. 透明度再乘 smoothstep(0,0.08,life)×(1 减 smoothstep(0.9,1,life))，出生和消失时淡入淡出。

片元：片元透明度乘 (1 减 smoothstep(0.14, 1, |st.x|))，再乘 (1 减 st.y 的平方)，两头尖中间亮的一条线。

雪：

雪花在顶点着色器里按以下步骤算。

1. life 等于 seed.x 加 time×(0.104 加 0.058×seed.y) 的小数部分。每片 6 到 10 秒落完。
2. wave 等于 phase 加 time×(0.71 加 0.54×seed.w)。
3. p.y 减 13×life。
4. p.x 加 1.66×life 加 0.48×sin(wave) 加 0.09×sin(wave×2.43)。雪随风斜飘并左右摆动。
5. p.z 加 0.54×cos(wave×0.91)。
6. 大小 size 的两个分量都等于 0.029 加 0.061×seed.w。
7. 颜色 ink 等于 (0.91, 0.976, 1)，透明度等于 snow×(0.64 加 0.32×seed.z)。

片元：片元透明度乘 (1 减 smoothstep(0.15, 1, r2))，r2 是到中心距离的平方，一个软圆点。

雨雪共同的夜间变暗：颜色 rgb 乘 (1 减 0.49×dark)。

### 5.3 风暴

风暴没有单独的效果，它是下面这些量同时变化的结果：
- 雨线更斜、更亮（上面的 storm×2.8 和 0.085×storm）。
- 烟囱烟被吹歪（`breeze` 加 0.83×storm）。
- 天空球的云量 clouds=1，云色压成 (0.234, 0.282, 0.36)。
- 太阳光强度乘 0.47，半球光加 0.26。
- 风速加 24，云的漂移速度 drift 等于 0.54 加 0.025×wind 随之加快，节日彩旗摆动加快。
- 节日花瓣和傍晚闪光被关掉（`pageantry.js:328`、`359`）。
- 环境声里风声和雨声的系数 `wet=1.5`（第 9 节）。
- 音乐的弦乐垫音加重（`tense`）。

### 5.4 闪电

源码里没有随天气自动出现的闪电，也没有雷声。我全文搜索了 lightning、thunder、bolt，只有一个结果是画面效果：巫师施放的“闪电”法术（`spells.js:lightning`），见第 6.1 节。模拟层只在事件文字里提到雷声（`sim.js:602`、`1113`）。如果新项目需要风暴闪电，要自己加；可以直接复用法术里的做法（一条主干加五条分叉的带状光带，加两个 additive 光斑，亮度曲线是两个高斯脉冲）。

### 5.5 同一框架里的其他空气粒子（顺带记录）

`meadow`（“Pollen, fireflies and petals”图层，共 269 个实例，普通混合）：
- 阳光里的浮尘 160 个：颜色 (1, 0.87, 0.45)，大小 0.038 到 0.087，只在白天，透明度等于 air×a×0.78，其中 air 等于 1 减 0.91×max(rain, snow, mist)，冬天再乘 0.36。
- 萤火虫 61 个（其中 23 个沿河）：颜色 (1, 0.965, 0.29)，只在夜里（乘 `dark`），脉冲等于对 sin(wave 加 0.4×sin(2×wave)) 做平滑步进，下界 -0.52，上界 0.9，冬天乘 0.28。
- 果树花瓣和秋叶 48 个（8 棵树各 6 个）：春天是粉到米白，在 (1, 0.49, 0.63) 与 (1, 0.92, 0.81) 之间按 seed.y 混合；秋天变成 (1, 0.19 加 0.29×seed.w, 0.018)；透明度等于 air×(0.89×spring 加 0.98×autumn)×sin(π×life)，夏冬不出现；周期约 6.5 到 9.6 秒，下落 2.4 到 3.3。

`lantern`（街灯光晕，additive，夜里 night 大于 0.055 才可见）：每盏灯两个实例。一个是灯芯光晕，大小 1.27，颜色 (1, 0.406, 0.071)，片元亮度是三项相加：0.44×exp(-5.36×r2)，0.73×exp(-27×r2)，exp(-167×r2)，r2 是到中心距离的平方。另一个是地面光池，放在灯下 1.23 处，按相机俯仰压扁并沿深度倾斜，颜色 (1, 0.36, 0.055)，透明度乘 0.206。亮度等于 (0.96 加 0.026×sin(time×5.4 加 phase) 加 0.014×sin(time×12.3 加 phase)) 乘 smoothstep(0.05, 0.91, dark)。

## 6. 魔法特效和节日特效

源码里有两套“魔法”，做法完全不同：
- `spells.js`：八种一次性的大型法术（事件触发），由带状光带、面向相机的粒子、地面符文圈和少量自定义着色器网格组成，持续 2.5 到 5.9 秒。
- `spellcraft.js`：四个学派的“手艺”演示（Hearthsong、Tidecalling、Greenweaving、Starlore），由真实的小模型加实体小粒子组成，在街上停留 27 秒，在教学剧场里循环。

### 6.1 spells.js：八种法术

触发（`world.js:event` 第 280 到 289 行）：`harvest` 和 `bloom` 放在农场 `(12,.1,3.5)`，`ward` 放在城堡，其余放在事件对应的建筑。同时最多 8 个，超出时删最早的（`Spells.cast`）。

每个法术有三色调色板和时长（`spells.js:7` 到 `13`）：

| 法术 | 主色 | 次色 | 高光色 | 时长（秒） |
|---|---|---|---|---|
| harvest | 0xffa11c | 0xffef84 | 0xfffbe2 | 5.2 |
| ward | 0x61acff | 0x4bf4ff | 0xfffbd4 | 5.4 |
| bloom | 0xf658ab | 0xff9ed4 | 0xffeba5 | 5.3 |
| aurora | 0xa25cff | 0x44fbd5 | 0xffb7fa | 5.9 |
| rift | 0x2c59fe | 0x39deff | 0xe1faff | 5.4 |
| comet | 0xff891c | 0xffd556 | 0xfffaf0 | 4.9 |
| lightning | 0x696afa | 0x98deff | 0xf1fcff | 4.05 |
| growth | 0xecaf57 | 0xffe486 | 0xfffbca | 2.5 |

公共材质设置（第 20 行）：开启透明，关闭深度写入，关闭色调映射，双面渲染，强制单通道渲染（forceSinglePass），renderOrder 为 6 加一个偏移，`frustumCulled=false`。混合方式是普通 alpha 混合；只有 `glow` 类粒子改成 `AdditiveBlending`。

每一步动画函数收到两个参数：`t`（归一化年龄 0 到 1）和 `s`（秒）。淡入淡出统一用 函数 `windowed`（参数是年龄 t、开始 a、结束 b、过渡宽度 w）的值，等于 rise(a, a 加 w, t) 乘 (1 减 rise(b 减 w, b, t))。

五个基础构件：

1. `motes`（参数依次是特效对象、数量、取值函数、种类）（第 34 到 99 行）：面向相机的实例化面片。每实例属性 `centerSize`（位置 x、y、z 加半径）、`paint`（颜色 rgba）、`spin`（角度和宽高比），每帧在 CPU 上重写。大小是世界单位。四种片元形状：

四种片元形状如下。st 是面片内坐标，r 是到中心的距离。

1. star（默认）：十字星芒加软核，中心发白。
   - k 等于 |st.x|×|st.y|。
   - cores 等于 (1 减 smoothstep(0,0.036,k))×(1 减 smoothstep(0.03,1,r))。
   - 透明度 a 等于 1.5×cores 加 0.62×(1 减 r，取下限 0) 的平方，限制在 0 到 1。
   - 颜色向白色混合，比例是 (1 减 smoothstep(0.025,0.22,r))×0.91。
2. cloud：软圆。透明度 a 等于 (1 减 smoothstep(0.4,1,r))×0.69；颜色乘 0.94 加 0.145×st.y。
3. petal：叶片形。blade 等于 |st.x| 加 0.65×st.y 的平方；透明度 a 等于 1 减 smoothstep(0.4,0.67,blade)；颜色乘 1.15 减 0.44×st.x。
4. glow：additive 光斑。透明度 a 等于 (1 减 r，取下限 0) 的 2.7 次方；颜色乘 1.45。

2. `ribbons`（参数依次是特效对象、路径、步数）（第 102 到 158 行）：带状光带。每条路径有 `steps+1` 个点，每点两个顶点，顶点带切线方向；顶点着色器在视空间里沿垂直于切线的方向把带子撑开，所以任何角度都看得到宽度。片元：u 是到带子中线的归一化距离；core 等于 1 减 smoothstep(0.025, 0.22, u)；透明度等于 (1 减 smoothstep(0, 1, u))×0.68 加 0.52×core；颜色向白色混合，比例是 0.73×core。路径函数每帧用 函数 `plot`（参数依次是输出数组、x、y、z、宽度、透明度、色号） 输出。

3. `inscription`（参数依次是特效对象、半径、高度、起始、结束）（第 164 到 212 行）：地面符文圈。在 640×640 的画布上用白色画四个同心圆、32 个从 7 种笔画里选的字符、6 组三角形和小菱形，`shadowBlur=8`。做成 `CanvasTexture` 贴在水平平面上，`MeshBasicMaterial` 颜色取调色板次色。动画：绕 z 轴旋转角等于 s×0.159，缩放等于 0.56 加 0.44×rise(0, 0.22, u) 加 0.054×u，上下浮动 0.09×sin(1.81×s)，透明度等于 0.85×windowed(u, 0, 1, 0.22)。

4. `spiral`、`burst`、`rising`：对上面构件的三种常用组合。`spiral` 是几条盘旋上升的光带（54 段）。`burst` 是从一点向外抛出再下落的粒子：水平半径 r 等于 (0.13 加 0.87×b)×radius×(1 减 (1 减 u) 的 3 次方)，高度 y 等于 base 加 u×(0.46 加 0.72×c)×height 减 u 的平方×height×0.677（b、c 是每颗粒子的随机数），每颗寿命占总时长的 0.43 到 0.755。`rising` 是绕圈上升的粒子，每颗寿命占总时长的 0.32 到 0.47，出生时间错开 0 到 0.537。

5. 少量自定义网格：护盾穹顶和传送门。

各法术的组成和粒子数：

| 法术 | 符文圈半径 | 光带 | 粒子 | 特殊网格 |
|---|---|---|---|---|
| ward | 5.68 | 5 条沿穹顶的经线弧（40 段） | rising 136 颗 star，半径 6.13，高 9.4 | 半球穹顶（半径 1 的球，经向 48 段、纬向 25 段，只取上半球），缩放到 6.04×10.8×5.62 |
| harvest | 4.49 | spiral 2 条；11 条斜向光柱（15 段，宽 0.286 到 0.47） | rising 115 颗 star；burst 42 颗 petal | 无 |
| bloom | 3.63 | spiral 3 条 | rising 140 颗 petal；burst 57 颗 star | 无 |
| aurora | 3.15 | 3 条横跨 15.57 单位的主带（82 段，宽约 0.44 到 0.93，高度 6.5 到 9.3）；52 条竖直的帘幕细带（5 段，宽 0.246，高约 2.9）；spiral 2 条 | 97 颗 star 沿主带上升 | 无 |
| rift | 2.74 | 3 条绕传送门的缠绕带（49 段） | 94 颗 star 向门内螺旋吸入 | 传送门平面 2.23×3.22 |
| comet | 2.884（从 t=0.303 起） | 4 条尾迹（50 段，主尾宽 0.43，副尾 0.127） | 2 颗 glow（半径 0.83 和 1.82，撞击时各加 2.2）；1 颗 star；60 颗沿途掉落的 star；burst 105 颗 | 无 |
| lightning | 2.811（从 t=0.192 起） | 1 条主干加 5 条分叉（23 段）；spiral 2 条 | 2 颗 glow（半径 1.32 和 3.05）；burst 78 颗 | 无 |
| growth | 无 | 无 | 26 颗 cloud（尘土）；rising 33 颗 star | 无 |

护盾穹顶的片元（`spells.js:ward` 第 245 到 266 行）：

护盾穹顶的片元着色器按以下步骤算。normalV 是视空间法线，localP 是穹顶本地坐标，uClock 是时钟，uFade 是整体淡入淡出系数。

1. l 等于 1 减 |归一化法线的 z 分量|，限制在 0 到 1。
2. rim 等于 l 的 2.35 次方，轮廓发亮。
3. w 等于 localP.y 加 0.035×sin(8×localP.x 加 7×localP.z 加 2×uClock)。
4. ray 等于 (cos(12×w 减 3.2×uClock)，取下限 0) 的 25 次方，是向上扫的水平光环。
5. gleam 等于 (cos(9×localP.x 加 6×localP.z 减 2.4×uClock)，取下限 0) 的 7 次方。
6. 颜色 c 先在 (0.04, 0.29, 1) 与 (0.18, 1, 0.98) 之间按 0.48 加 0.43×sin(6×w 加 uClock) 混合。
7. c 再向 (0.84, 0.99, 1) 混合，比例是 rim×0.78 加 ray×0.23。
8. 透明度等于 uFade×min(1, 0.038 加 0.82×rim 加 (0.044 加 0.11×l)×ray 加 0.07×gleam×l)。

传送门的片元（`spells.js:rift` 第 337 到 351 行）：

传送门的片元着色器按以下步骤算。st 是面片内 uv，uClock 是时钟，uFade 是整体淡入淡出系数。

1. p 等于 (st 减 0.5)×2。r 是 p 的长度，a 是 p 的极角（反正切 y 除 x）。
2. swirl 等于 sin(17×r 加 3×a 减 4×uClock 加 1.3×sin(4×a 加 uClock))。
3. ripple 等于 sin(31×r 加 7×a 减 5.55×uClock)。
4. rim 等于 (1 减 |r 减 0.88|×6，取下限 0) 的平方。
5. stripe 等于 (0.5 加 0.5×swirl) 的 3 次方。
6. 颜色 c 先在 (0.018, 0.024, 0.19) 与 (0.034, 0.234, 0.86) 之间按 0.17 加 0.65×stripe 加 0.119×ripple 混合。
7. c 再加 (0.109, 0.973, 1)×rim，再加 (0.08, 0.29, 0.57)×(1 减 min(r,1)) 的 4 次方。
8. 透明度等于 (1 减 smoothstep(0.855,1,r))×uFade×0.9。

彗星轨迹由 q 决定，q 等于 t 除以 0.347，限制在 0 到 1。位置的 x 等于 12.91×(1 减 q)；y 等于 6.099 加 9.458×(1 减 q) 加 0.852×sin(π×q)；z 等于 -5.97×(1 减 q) 加 0.893×sin(2π×q)。即在总时长的前 34.7% 里从右上后方落到塔顶上方 6.1 处。撞击闪光是高斯脉冲，等于 exp(-((t 减 0.347)/0.049) 的平方)。

闪电（第 402 到 437 行）：主干从 `y=6.106` 向上伸到约 19.4；每个节点有一个固定的随机横向抖动（幅度 1.39，分叉 0.57）；五条分叉从主干第 4、7、10、13、16 个节点分出，向外散开 3.57 或 4.72。亮度是两个高斯脉冲相加：exp(-((t 减 0.195)/0.071) 的平方)，加 0.61×exp(-((t 减 0.455)/0.093) 的平方)，主干再乘 1.45。主干宽 0.337，分叉宽 0.174，向末端收窄 38%。

### 6.2 spellcraft.js：四个学派

入口 函数 `makeCraft`（参数依次是学派、种子、是否循环）（第 413 到 446 行）。两个共用材质：
- `metal`：`MeshStandardMaterial`（使用顶点色，金属度 0.184，粗糙度 0.53，自发光 0x311505，自发光强度 0.096），用于实体部件。
- `shine`：`MeshBasicMaterial`（使用顶点色），用于所有发光部件（火焰、星点、花蕊）。不透明，不用混合，发光感全靠后期的泛光。

时间：街上的一次施法持续 27 秒，整体缩放是两个平滑过渡的乘积：u 从 -0.16 秒到 0.58 秒由 0 升到 1，u 从 23 秒到 27 秒由 1 降到 0。教学剧场里循环，周期 10.1 秒。高潮系数 crest：u 在 6.74 秒之前为 1，到 9.17 秒平滑降到 0：前 6.74 秒完整展示，之后灵体部分收回，器物和低矮植物留在原地直到 27 秒。

粒子做法（`drift`，第 22 到 35 行）：`InstancedMesh`，几何体是八面体（`round=true` 时是二十面体），材质 `MeshBasicMaterial`，每实例一个颜色。每帧在 CPU 上给每个实例算位置、旋转和三轴缩放。粒子是有体积的小晶体，不是面片，所以不透明、不混合、从任何角度看都正确。

| 学派 | 主体模型 | 粒子名 | 数量 | 颜色 | 单颗周期 | 大小 |
|---|---|---|---|---|---|---|
| Hearthsong（炉火） | 五盏黄铜灯依次点亮（每盏延迟 0.285 秒）；一只火鸟从灯上升起，翅膀 4 弧度每秒拍动 | Drifting embers | 116 | 0xff7427、0xffd06b、0xffeac2 | 1.6 到 3 秒，上升 1.1 到 1.9 | 0.01 到 0.026，拉长成 0.6×1.64×0.5 |
| Greenweaving（绿植） | 93 片地被叶和小花；9 根藤蔓依次长出（每根延迟 0.108），顶端各开一朵 14 瓣白花 | Floating petals | 87 | 0xffefcb、0xf4ffbe、0xffdf98、0xcce972 | 3 到 6 秒，绕圈上升 2.18 | 0.016 到 0.047 |
| Tidecalling（潮汐） | 一只带把手的杯子；一道卷曲的水浪（56 段×20 边的管状网格，每帧重算顶点）；两条飞鲤；124 个浪花实例 | Falling spray | 91（二十面体） | 0xbfecff、0x4dc4f1、0xf1ffff | 1.3 到 2.2 秒，抛物线 | 0.011 到 0.03 |
| Starlore（星学） | 一面三足银镜，镜面上 38 颗星缓慢旋转；一头由星座连线勾出的银鹿；一个 6 组星座的小天球 | Stardust | 123 | 0xf8f0ff、0x88c6ff、0xcc80ff、0xffd194 | 约 8 秒，螺旋上升 1.79 | 0.009 到 0.022，闪烁 `.648+.352*sin(t*4+d*57)` |

其他有用的细节：
- 星点的造型 `lightSeed`（第 39 到 43 行）：三个八面体叠在一起，一个正的，一个竖直拉长 2.95 倍，一个水平拉长 1.92 倍，形成十字星。
- 水浪材质：`MeshPhongMaterial`（使用顶点色，高光指数 87，高光色 0xabe8ee，自发光 0x043345，关闭深度写入，开启透明，不透明度 0.82，双面）。顶点色从 0x095b87 到 0x49e2ed，每隔 4 条边混入 36% 的 0xd8ffff。
- 银鹿的材质：`MeshStandardMaterial`（使用顶点色，自发光 0x492d92，自发光强度 0.67，粗糙度 0.38，金属度 0.22）。

`threads.js:Enchantment` 负责摆放：同时最多 5 个；新法术落在旧法术 0.9 单位以内时替换旧的。

### 6.3 节日特效（pageantry.js）

`Pageantry.setDress` 在节日开始或规模变化时重建全部装饰；`update` 每帧更新动态部分。节日对象 `a` 的字段：`season`、`kind`、`splendour`（1 到 4）、`quiet`、`show`、`venue`、`colour`。

配色（第 6 到 14 行），每组六色：

| 键 | 六个色值 |
|---|---|
| Spring | 0xea4c50、0xfed061、0x31aa9f、0xffe9ba、0xd74652、0x83af72 |
| Summer | 0x218698、0xeaba65、0x3f6b9c、0xf6d28d、0xab474b、0xc87930 |
| Autumn | 0xad3820、0xe5a033、0x6c743b、0xefc975、0x984032、0xcb7924 |
| Winter | 0x2a5c75、0xd0e4d9、0x356657、0xe4b15d、0xac3131、0xe6c886 |
| wedding | 0xf4e2b7、0xcc7c78、0xb57453、0xe9b1a9、0xffe7c5、0x7e9c66 |
| birth | 0xe99c80、0x85b49c、0xc4d68b、0xffdeab、0xd6a2ab、0x5f9a8d |
| peace | 0x356884、0xeed7a6、0x458682、0xf0cf85、0x565a92、0xffddb4 |

#### 彩旗和彩带

- 立柱（`post`）：橡木杆加三道蜂蜜色箍、顶端金色尖饰、两个绸花环。
- 绳（`span`）：两根立柱之间的悬链线 高度减 4×q×(1 减 q)×sag（q 是沿绳 0 到 1 的位置，sag 是下垂量），下垂 0.33 到 0.49。每 0.615 单位挂一件：三角旗（`tail`），或每第 6 个位置挂一盏小灯；“lamps”模式全挂灯。
- 三角旗（`tail`）：4 或 6 条窄折，每条一个三角形，颜色是节日色按系数 0.961 加 0.109×sin(1.59×j 加 k) 调明暗（函数 `tint`，j 是折的序号，k 是另一个序号参数）；两侧加金边，中间加一个金色菱形。每个顶点带一个 `sway` 属性，等于 `y²`（绳上为 0，旗尖为 1）。
- 飘动在顶点着色器里做（`silk`，第 36 到 52 行），`MeshLambertMaterial`（使用顶点色，双面） 加 `onBeforeCompile`：

彩旗在顶点着色器里这样飘动，sway 是每个顶点的摆动权重，position 是顶点位置，ribbonTime 是飘动时钟。

1. bend 等于 sin(position.x×3.03 加 position.z×2.17 加 ribbonTime×2.2)。
2. gust 等于 0.5 加 0.5×sin(position.z×0.72 加 position.x×1.18 加 ribbonTime×0.93)。
3. 顶点 x 方向加 sway×(0.03 加 0.044×bend)×gust。
4. 顶点 z 方向加 sway×(0.048 加 0.064×bend)×gust。
5. 顶点 y 方向加 sway×0.014×gust×(1 加 bend)。

ribbonTime 等于 time×(0.81 加 min(0.74, wind/49))。

#### 灯和光晕

- 灯体的发光部分合并成一个网格，`MeshLambertMaterial`（使用顶点色，自发光 0xff9d38），自发光强度等于 0.051 加 1.49×light；light 等于 night 与 0.7×evening 中较大者；evening 在 16.9 点到 19.8 点之间由 0 平滑升到 1。
- 光晕用 `glowingPoints`（第 154 到 187 行）：`T.Points`，additive，`depthWrite:false`，renderOrder 7。顶点着色器里按世界直径算点大小，对正交和透视相机都成立：

光晕点精灵的大小在顶点着色器里按世界直径换算：点大小等于 diameter×scale×projectionMatrix 的第二行第二列元素，除以 max(裁剪坐标 w, 1)，再限制在 1 到 112 像素之间。scale 每帧设为画布高度的一半。这样正交和透视相机下都能得到正确的大小。

片元：d 是到点中心的归一化距离，透明度等于 (0.69×exp(-5.4×d) 加 0.65×exp(-140×d 的平方))×(1 减 smoothstep(0.71, 1, d))，一个软光晕加一个亮核。每帧用 `put(x,y,z,直径,颜色,亮度)` 重填，`flush()` 设置 drawRange。

#### 天灯（孔明灯）

- 模型（`silkLantern`）：一个六棱柱灯身 0xffb447，上下铜箍 0xb9612b，两道亮圈 0xffcb78，底座 0x86331a。材质 `MeshLambertMaterial`（使用顶点色，自发光 0xf8901d，自发光强度 0.8）。`InstancedMesh` 容量 26。
- 数量 `count=min(26,5+splendour*5)`。条件：节日不是“quiet”，天气不是 Storm、Rain、Snow，时间 17 点以后。
- 每盏的轨迹：进度 q 等于 time×(0.019 加 0.013×k) 加 u 的小数部分（周期 31 到 53 秒）；x 等于 -9.7 加 16×v 加 3×q 加 0.274×sin(time×0.52 加 j)；y 等于 1.06 加 11×q 加 0.9×w；z 等于 -6 加 9×v 减 4×q。其中 j 是灯的序号，k、u、v、w 是每盏灯的固定随机数。大小等于 (0.6 加 0.73×w)，再乘三个平滑量：q 从 0 到 0.1 由 0 升到 1，q 从 0.76 到 1 由 1 降到 0，hour 从 17 点到 18.55 点由 0 升到 1。每盏再配一个直径 `1.27*size` 的光晕点，颜色 0xffbd66。
- 没有河灯船队时，每第 4 盏改成漂在河面上（y=-0.432），并在水面下加 5 个递减的光点当倒影。

#### 河灯船队（riverLanterns.js）

- 230 只（5 列×46 行），6 种造型（花形或小船形，灯罩 4、6 或 8 面）。材质 `MeshBasicMaterial`（使用顶点色），光影直接烘进顶点色：纸面顶点乘 1.52 加 0.63×cos(12×px 加 5×pz)，框架顶点乘 0.418 加 0.108×ny 加 0.075×nx（px、pz 是顶点位置，nx、ny 是法线分量）。
- 路线是一条 `CatmullRomCurve3`，从堰下沿河到南岸散开。每只的进度 (offset 加 time×(0.192 加 0.021×lane)/length) 的小数部分。
- 水面倒影（`lightOnWater`）：每只船一张 additive 面片，顶点着色器让面片沿“朝向相机”的方向拉长；片元用三个正弦让光带左右抖动：光带强度 ray 等于 exp(-11×|bend|)×(0.21 加 1.32×scatter)×exp(-3.8×max(0, t))，bend 是左右抖动量，scatter 是散射噪声，t 是沿面片长度方向的位置。
- 条件（`lanternNight`）：节日种类在指定的九种里，不 quiet，天气不是 Storm、Rain、Snow，河面结冰小于 0.74，没有洪水；18 点后出现，整体大小由两个平滑量相乘控制：hour 从 18 点到 18.8 点由 0 升到 1，hour 从 23.57 点到 24 点由 1 降到 0。

#### 飘落的花瓣

- `driftingPetals`（第 200 到 208 行）：半径 0.05、5 边的圆形几何体（`CircleGeometry`） 在 y 方向压到 0.55，`InstancedMesh` 容量 168，`MeshLambertMaterial`（双面），每实例一个颜色。不透明，不混合。
- 颜色：春天 0xffd5d0、0xffb6a9、0xf2bfde；冬天 0xe6f8ff、0xb4d7eb（当雪片）；秋天 0xbd542a、0xf7b349、0xd77f37；夏天 0xe9ca72、0xbed485。
- 数量：春 154，夏 54，其余 98。Storm 天不显示。
- 轨迹：进度 q 等于 time×(0.077 加 0.067×d) 加 k 的小数部分（周期 7 到 13 秒）；x 等于 -14 加 24×u 加 2×q 加 0.613×sin(time×1.37 加 2π×v)；y 等于 6.62×(1 减 q) 加 0.22 加 0.169×一个随时间变化的正弦摆动；z 等于 -7 加 14×v 加 0.57×一个随时间变化的余弦摆动（d、k、u、v 是每片花瓣的固定随机数）；三轴都在转；大小等于 (0.59 加 0.68×r)，再乘两个平滑量：q 从 0 到 0.19 由 0 升到 1，q 从 0.82 到 1 由 1 降到 0。

#### 烟花

（`pageantry.js:341` 到 `358`）条件：`a.show` 为真，户外条件成立，19 点以后。

- 容器：`glowingPoints`，容量 1450，additive 点精灵。
- 火花方向 `sparkData`：85 个，用斐波那契球面分布（第 j 个方向的角度等于 j×2.39996，y 分量 ny 等于 2×(j 加 0.5)/85 减 1），每个带一个速度系数 0.68 加 0.46×随机数 和一个随机数 `w`。
- 三个发射位，各自循环：

烟花的主循环对 j 等于 0、1、2 三个发射位各做一次，步骤如下。

1. when 等于 time×0.201 加 j×0.357。phase 是 when 的小数部分。每个发射位约 4.98 秒一发，三个发射位错开。
2. phase 大于 0.664 时，这个发射位本轮不画，所以每发可见约 3.3 秒。
3. 这一发的编号 k 等于 floor(when) 加 a.id×7 加 j×13，决定位置和颜色。
4. 爆点位置：x 等于一个基准值加 3.39×sin(k×8.21)，基准值 j 为 0 时是 -9，j 为 1 时是 5，j 为 2 时是 11。y 等于 7.678 加 1.491×sin(k×23.71)。z 等于 -5.89 加 cos(k×1.53)×3.2。
5. 爆开半径 power 等于 3.46 加 0.588×sin(k×1.99)。
6. 颜色 tone 取 display 表中第 (k 对 5 取余) 个。
7. 对 85 个火花方向（dx, dy, dz, s, w）中的每一个，画 5 个点当拖尾，l 从 0 到 4：
   - p 等于 phase 减 l×0.0141，p 小于 0 就跳过。
   - 亮度衰减 fade 等于 (1 减 smooth(0.252 加 0.132×w, 0.537 加 0.117×w, p))×(1 减 l×0.184)。
   - 向外距离 len 等于 (1 减 exp(-5.16×p))×power×s，先快后慢。
   - 点的位置是 (x 加 len×dx, y 加 len×dy 减 p×p×8.34, z 加 len×dz)，其中 p×p×8.34 是重力项。
   - 点的直径：l 为 0 时是 0.394，其他是 0.27。
   - 颜色：w 大于 0.88 时用 flare 色，否则用 tone。
   - 亮度参数是 fade×2.14。

- 每发 85×5=425 个点，三发同时最多 1275 个点。
- 颜色 `display`：0xffad49、0xf6edb8、0x56e1d6、0xf6899b、0xcda9ff；约 12% 的火花（`w>.88`）用 0xffbd66。
- 没有升空的弹道，没有声音。烟花直接在空中爆开。

没有烟花的傍晚（`evening>.01` 且不是 Storm）：76 个闪烁的小光点悬在广场上空 0.5 到 3.9 的高度，亮度等于 f 的平方乘 evening，f 等于 0.54 加 0.46×sin(time×(1.926 加 w) 加 42×d)。

冬季和和平节另有六组蜡烛（`altarWinter`），每组 4 根，带光晕点。

## 7. 天空之城

### 7.1 整体布局和运动（skyVoyage.js、skyRoute.js）

天空里有四个可选中的对象：天鲸（背上驮着城）、幼鲸、高空锚地（一座浮岛码头）、飞艇渡船。它们都挂在主场景里，正交和透视镜头都看得到。

位置（`skyRoute.js:positions`）：
- 天鲸：位置的 x 等于 left 加 2.61×sin(a)，y 等于 12.07 加 1.31×sin(a 减 1.28) 加 0.223×sin(1.066×clock)，z 等于 z 基准值加 1.75×sin(2a 减 0.12)，`left` 约 -13.5 到 -11.1，`z` 约 -4.8 到 -3。也就是在镇子西北上空约 12 的高度慢慢绕一个 8 字。到达和离开时加上离场系数 high 乘向量 (-31, 5, -20)，从画面外飞进飞出。逗留 3.5 天（`skyStatus` 里的 进度等于 (time 减 arrived) 除以 3.5）。
- 朝向的偏航角 yaw 等于 -1.055 加 0.319×sin(day×0.491 加 wind) 加 0.11×cos(a) 减 0.45×leaving，另有很小的俯仰和侧倾摆动（0.029 和 0.038 弧度）。
- 锚地：y 等于 11.64 加 0.31×cos(day×0.53 加 wind) 加 0.12×sin(clock×0.54)，z 等于 shelter，`x` 约 20.9 到 22.4，在镇子东边上空，全年都在。
- 渡船：在锚地的码头和鲸背的栈桥之间往返，航线向 +z 方向鼓出 6.95 加 2.53×curl，中途抬高 2.08。
- 幼鲸：在母鲸侧面 4.71、下方 1.58 处，缩放 0.39 到 0.63。

城挂在天鲸的子节点上，根节点 y 位置为 1.22（`skyCity.js:542`），随鲸一起动。

鲸周围的环境：
- 一群蝠鲼（`cloudShoal.js`）：9 到 14 只，`InstancedMesh`，网格 21×11 个顶点，顶点色深青 0x007e94、0x084964，边缘金色 0xf5cf76；`MeshLambertMaterial` 双面，自发光 0xd59a36，强度等于 0.075 加 0.38×night。拍翅在顶点着色器里：相位 t 等于 4.6×current 加 1.41×顶点 z 坐标 减 2.7×f 加该实例矩阵里的 z 平移量；顶点 y 再加 f 的平方×sin(t)×0.499（f 是到身体中线的距离）。
- 256 颗漂浮的光点（`skyVoyage.js:drifters`）：`T.Points`，additive，颜色 60% 是 0xffd381，40% 是 0xa4ffe8；从鲸前方向后流过 11.4 单位，周期约 8.8 秒；透明度等于 f 的平方×(0.25 加 0.71×night)，夜里明显。点大小公式同时处理正交和透视：相机是正交相机（投影矩阵第三行第四列为 0）时，点大小等于 48 乘投影矩阵第二行第二列；相机是透视相机时，点大小等于 52 除以视空间深度的相反数 (-mv.z)。

### 7.2 城的造型（skyCity.js）

城分四级（`level` 1 到 4，来自模拟数据 `town.sky.city`），每升一级重建一次。

四个 Batch 和三种材质：
- `b` 用 `wall`：`MeshLambertMaterial`（使用顶点色），再套一层程序化灰泥纹理（调用 `surfaces`，种子是 seed 加 ':plaster'，应用到 'walls' 类别）。所有石材、木材、植物。
- `f` 用 `metal`：`MeshPhongMaterial`（使用顶点色，高光指数 56，高光色 0xffc45e）。所有黄铜和镀金件。
- `g` 用 `light`：`MeshBasicMaterial`（使用顶点色，关闭色调映射）。所有发光的窗、灯、水晶。它的 `color` 每帧设成灰度 k 等于 0.766 加 0.892×darkness 加 0.045×sin(3.13×t)，夜里超过 1，交给后期泛光。

底盘（`planking`）：轮廓是一个超椭圆，x 等于 (1.346 减 inset)×sin a 的符号×|sin a| 的 0.65 次方，z 等于 (2.225 减 inset)×cos a 的符号×|cos a| 的 0.65 次方，即宽约 2.7、长约 4.45 的圆角矩形，贴合鲸背。从下到上 9 圈环带（墨蓝、黄铜、青铜、铜青、墨蓝、镀金、黄铜、墨蓝、灰石），56 段。边缘一圈矮栏杆，隔一根有金帽和小灯。裙边挂 24 颗金色凸饰、24 段黄铜垂链和 24 盏小吊灯（青色和橙色交替）。

主要建筑：

| 建筑 | 位置 | 做法 |
|---|---|---|
| 宫殿（`palace`） | 中心偏后 `(0,-.55)` | 圆形基座（`plinth`，半径 0.575）；一圈 12 开间的发光柱廊（`gallery`，半径 0.435）；2 级起加一层穹顶裙和飞扶壁；3 级起加第二层柱廊（半径 0.362）和 8 座小尖塔；顶上一个大穹顶；4 级时穹顶上方有一个旋转的三环浑仪和一颗水晶 |
| 穹顶（`dome`） | | 自己生成顶点的分瓣穹顶。剖面半径函数 curve(t) 等于 0.051 加 sqrt(1 减 t)×(0.806 加 0.326×sin(1.77×π×t))（洋葱形）。10 到 16 瓣，每瓣整体一个明度，颜色乘 0.87 加 0.18×cos(3×j) 加 0.15×cos(1.17×j)（j 是瓣序号），瓣与瓣之间一条镀金棱线；底部黄铜箍，顶部金尖加一颗发光小珠 |
| 柱廊（`gallery`） | | n 个开间。每个开间：一根雪花石细柱加三道金属箍；一块发光的窗（每第 4 块是青色 0xa7ffee，其余橙色 0xffb54a）；窗上一块转 45 度的发光菱形；一条青铜窗棂；一道由 6 段短杆拼出的尖拱 |
| 尖塔（`steeple`） | 3 级起在两侧 `(±1.027,-.923)`，后部 `(±.466,-1.674)` | 圆锥台塔身（上小下大）加 8 条竖向色带；顶部一圈敞开的小柱廊；一个 8 瓣穹顶；可选旗杆和燕尾旗 |
| 渡槽（`bridge`） | 2 级起在两侧 `x=±1.091` | 3 跨圆拱，每个拱由 12 块单独摆放的拱石组成；顶上一条青色水槽 0x38bcbb |
| 水盆和瀑布（`bowl`、`Cascade`） | 渡槽两端 | 水盆是四层圆盘（墨蓝、镀金、海绿、浅青）加 16 条发光波纹；瀑布从盆沿向鲸身两侧落下 |
| 码头（`dock`） | 右舷 `x=1.2` 到 `1.96`，`z=.4` | 10 块木板、4 根带灯的雪花石柱、黄铜栏杆 |
| 铺地（`inlay`） | 全甲板 | 0.145 见方的马赛克，每第 3 块用主题色并嵌一个金色小菱形；避开宫殿、莲池和中央走道 |
| 莲池（`gardens`） | 前部 `(0,1.232)` | 半径 0.369 的水盆，12 片花瓣围一颗上下浮动并旋转的青色水晶 |

瀑布（`skyCityWater.js:Cascade`）：所有瀑布合成一个网格。每条 24×7 个顶点，沿抛物线下落（水平位移等于 reach 乘 t 的 0.721 次方，垂直位移等于 drop 乘 s 的平方），向下变宽。材质透明、双面、`depthWrite:false`。片元：

瀑布的片元着色器按以下步骤算。coords 是面片坐标（x 是横向，y 是沿瀑布向下 0 到 1），time 是时间，darkness 是夜暗程度。

1. d 等于 coords.y，表示沿瀑布向下的位置。
2. v 等于 coords.x 加 0.028×cos(d×24 减 time×9)。
3. a 等于 d×39 减 time×13。
4. b 等于 v×37 加 0.25×sin(d×15 减 time×6)。
5. 水纹 w 等于 0.61×sin(b 加 sin(a)) 加 0.27×cos(a×0.97 加 b×2.1) 加 0.18×sin(v×98)，形成向下流动的白水纹。
6. white 等于 smoothstep(0.27,0.74,w)。
7. edge 等于 smoothstep(0.01,0.157,min(v, 1 减 v))，让两侧边缘变透明。
8. fade 等于 1 减 smoothstep(0.31,1,d)，下半段散成水雾。
9. 水色 water 在 (0.035, 0.521, 0.69) 与 (0.824, 1.4, 1.47) 之间按 white 混合。
10. 透明度 alpha 等于 max(0.02, 0.7 加 w×0.47)×edge×fade。
11. 输出颜色是 water×(1 加 darkness×0.19)，透明度为 alpha。

燕尾旗（`pennon`）：13×7 个顶点的双叉旗，金边 0xffd072；每帧在 CPU 上改顶点，顶点 x 等于 0.093×v×sin(4.8×t 减 6.8×v 加 2×x0) 加 0.06×v（v 是沿旗长的位置，x0 是原始 x，t 是时间），并重算法线。

行人（`travelers`）：4 加 2×level 个，一个 `InstancedMesh` 画身体，另一个画四肢（每人 4 个盒子）。身高约 0.11 到 0.14 个单位（模型按毫米建，缩放 0.0011 到 0.0014）。大部分绕莲池走圈，最后两个在码头上来回。

光晕（`skyCityGarden.js:spill`）：所有灯的光晕合成一个 additive 网格，每盏一张面向相机的面片（在视空间里加偏移，并向相机方向推 size×0.29，让光晕不被灯体本身挡住）。片元透明度等于 brightness 乘 (1 减 smoothstep(0, 1, p 的长度)) 的 3.67 次方；brightness 等于 (0.126 加 0.361×night)×(0.95 加 0.034×cos(4.92×t))。颜色两种：橙 `(1,.607,.217)` 和青 `(.22,1,.98)`。

### 7.3 花园（skyCity.js:gardens、tree、ivy；skyCityGarden.js）

- 树（`tree`）：一根六棱柱树干，6 或 8 根斜枝，每根枝头一个压扁的二十面体当树冠底色，上面再盖一丛带透明贴图的叶片（`m.leaves.leaf`）和 6 个小二十面体。开花的树用花瓣色，不开花的用三种绿 0x6e9142、0x487e48、0x96ad56。
- 灌木（`ivy`）：7 个小二十面体围一圈，每个顶上一个小花球。
- 叶片贴图（`orchard`）：一张 256×256 的 RGBA 数据贴图，分四格，每格画一丛由椭圆小斑点组成的花枝（39 根小枝，每根 33 个斑点）。交给 `botany.js` 的 `Foliage` 用（`Foliage` 属于别的报告）。
- 3 级起两舷外侧各挂 7 串垂藤，每串 5 段。4 级时多一棵大花树和一道挂灯的门楣。
- 纪念花坛（`dedications`）：最多 12 个固定位置；每个是一个青色花盆、两根立杆、杆顶各一只金色翠鸟、中间吊一盏彩灯（0xfe88ab、0x58feef、0xadfa63、0xe5adff）、22 片叶子和小花或梨。
- 花色主题三选一（`petals`）：粉 0xf16798、0xffb4c2、0xdf5589；紫 0xd470ed、0xf1b6fc、0xa27add；橙 0xffa277、0xffd7c5、0xfc6753。

### 7.4 高空锚地和飞艇（skyHarbor.js）

两者共用基类 `Yard`：三个 Batch（`b` 漆面、`g` 金属饰件、`l` 发光件），一个把灯芯画成 additive 点精灵的 `lights`，以及一组可旋转部件 `axle`。
- 漆面材质来自 `underStone.js:stoneMaterial`（别的报告），这里改成用模型局部坐标取纹理，避免船转向时纹理在表面滑动。
- 金属：`MeshPhongMaterial`（使用顶点色，高光指数 35，高光色 0xffe5a6，双面）。
- 发光件：`MeshBasicMaterial`，颜色标量等于 1.26 加 2.02×night 加 0.04×sin(6.75×time)。
- 灯芯点精灵片元：a 等于 1 减 q（取下限 0），透明度等于 a 的平方乘 power 再除以 (1 加 17×q)，q 是到点中心的归一化距离。注意第 85 行写的是 `material.uniforms.power=数值`，把 uniform 对象换成了数字，我没有验证这在运行时是否生效。

锚地（`SkyHarbor`）：
- 浮岛（`escarpment`）：椭圆 2.411×1.98，27 段。侧壁是 7 层倒锥形的岩层（半径比例 0.01 到 1，高度 -2.377 到 -0.018），每个面随机取五种页岩色 0x3f3d53、0x514953、0x352f44、0x675d63、0x327075 并逐层提亮。边缘一圈十二面体岩块和苔藓 0x567839。底下吊着玄武岩柱和发光的青色水晶 0x4cdeee；最底部一颗大水晶 0x7af7ff，带一个直径 550 的光晕。三圈黄铜箍和 12 根铜肋把岛箍住。
- 岛面：5 棵花树、约 30 棵分层的小松树、草丛和野花、3 处泉水（每处 13 条每帧摆动的水带和 69 个水雾小点）。
- 码头（`anchorage`）：19 块木板、栏杆、带吊货滑轮的双立柱、一个来回走的搬运工。
- 灯塔（`crown`）：圆形中庭（12 开间的发光窗），上面一圈步廊；2 级起加一层和一个面向镇子的镀金指示盘；4 级再加一层；顶上是敞开的八角灯室，里面一团旋转的信号火和两个反向旋转的金环；最上面一个 16 瓣穹顶和旗帜。
- 2 级起加车站和彩旗灯串，4 级加两座瞭望小屋。

飞艇（`CloudFerry`）：
- 吊舱（`gondola`）：船壳按站位曲线生成，每侧 26×6 块板，六列板的颜色从龙骨到舷缘是墨蓝、紫檀、橡木、松木、主题漆色、蓝；铜和黄铜的腰线；一排舷灯；船尾两个三叶螺旋桨（转速 14 弧度每秒）；船首金色鸟形像和灯；甲板上 4 个船员，其中一个瞭望员来回走。
- 气囊（`envelope`）：16 瓣带凹槽的纺锤体，长 2.58，半径约 0.54 到 0.6；瓣色从三种奶油色 0xffdf9a、0xffefc5、0xffe8b2 里选，每第 4 瓣是 0xffc778；两端是主题漆色和蓝色；每瓣之间一条铜缝线，6 道环箍；两侧各一个罗盘玫瑰徽章，中心一颗青色发光点；尾部四片带撑条的尾翼；两条红色信号飘带。
- 主题漆色五选一：0x188d93、0x187678、0x0b6385、0x9a2842、0x584484。

### 7.5 圣所内景（skySanctum.js）

这是一个室内场景（`Interior` 的子类，`Interior` 本身属于室内报告），从外面看不到。要点：
- 椭圆形的阶梯基座，z 方向压到 0.8（半径 4.28 到 4.65）；9 圈放射状马赛克地面，蓝 0x275071、0x1c3859，配玉色 0x116568 和黄铜。
- 中央一个圆形水池，水面是自定义着色器（`pool`）：同心波纹等于 sin(37×d 减 2.6×clock 加若干偏移)，底色 (0.012, 0.14, 0.19) 到 (0.037, 0.57, 0.66)，加闪光和池边白沫。
- 四周是敞开的拱廊（`arch`、`post`），1 到 3 个开间；2 级起后墙有一扇半圆形彩色玻璃扇窗，侧面有 16 瓣玫瑰窗；玻璃色四组之一，例如 0x50edd3、0x207ba0、0xffad5b、0x4271dc。
- 背景是一张大平面，片元换成云海着色器（`clouds`，第 75 到 94 行）：5 层哈希值噪声，每层强度 a 等于 (f×1.42 减 0.39，取下限 0) 的 1.92 次方，f 是该层的噪声值；夜色 `vec3(.012,.023,.081)`，日色 `vec3(.017,.084,.13)`；云的颜色夜 `vec3(.089,.147,.24)`、日 `vec3(.19,.31,.389)`；白天云顶加一点粉色 `vec3(.25,.126,.154)`；中心暗四周亮（暗角系数等于 0.33 加 0.67×smoothstep(2.5, 6.7, 到中心的距离)）。漂移量等于 clock 乘 (0.033, 0.007)。
- 展品：中央悬挂的浑天仪（一个带大陆的地球仪加 2 到 5 个不同速度的黄铜环）、潮汐竖琴（4 加 2×stage 对音管）、承诺地图桌、歌本讲台，各有一个看守人。
- 灯光：主光 0xffe4c5，轮廓光 0x85dfff 强度 1.29，一盏点光用玻璃主色，强度等于 3.76 加 0.81×sin(1.22×time)；鲸鸣响起时点光和发光材质会按音频时钟闪动（`update` 第 54 到 62 行）。

### 7.6 和地面小镇在造型、配色上的区别

我没有读地面建筑的源码（village.js、landmarks.js 属于别的报告），下面只能说天空之城这一侧的特征：
- 平面全是圆形和放射状：圆基座、圆柱廊、圆水盆、分瓣穹顶、圆锥台塔身。没有方盒子房屋，也没有坡屋顶。
- 配色是三组：冷白石材（雪花石 0xf5e4bf、白 0xfff4dd、灰 0xab977b）；深蓝（墨蓝 0x162d46、青金石 0x1c4066）；黄铜和镀金（0xd59a43、0xffda83、青铜 0x8e4e20）。再加一种青绿主题色（铜青 0x156674、0x248d89、0x3b6896、0x247880、0x4b5489 之一）和一种织物色（0xc33648、0x117e91、0x435da6、0x994974 之一）。
- 金属用带暖色高光的 Phong 材质，地面普通建筑走的是 `pack` 合并后的 Lambert 材质（`geometry.js:pack`）。
- 发光件数量很多，颜色只有橙 0xffb54a 和青 0xa7ffee 两种，夜里靠 `toneMapped:false` 的 Basic 材质超过 1 的亮度出泛光。
- 水是装饰主角：渡槽、水盆、从鲸背两侧落下的瀑布。
- 植物是开花的树和垂藤，花色偏粉紫橙。

### 7.7 专用镜头

正交镜头下的聚焦（`world.js:focus` 第 353 到 375 行），格式是 `[目标高度偏移, 放大倍数]`，后面是 `orbit.face(偏航, 俯仰)`：

| 对象 | 偏移和倍数 | 朝向 |
|---|---|---|
| 天鲸 whale | [0.82, 2.37] | face(.31, .39) |
| 幼鲸 calf | [0.27, 3.76] | face(.31, .39) |
| 飞艇 airship | [0.73, 5.33] | face(.42, .34) |
| 天空之城 skycity | [2.15, 4.46] | face(-.33, .39) |
| 锚地 skyport | [0.55, 2.69] | face(.42, .34) |

圣所内的四件展品：sphere `(0, 7.4)`、atlas `(.77, 9.1)`、voices `(.67, 9.2)`、organ `(1.25, 7.7)`，朝向的偏航在展品是 organ 时取 0.31、否则取 0.16；俯仰在展品是 sphere 时取 0.29、否则取 0.39。

透视远景下的六个飞行镜头（`skyRoute.js:flightViews` 和 `skyVoyage.js:look`）。相机位置等于目标点加半径乘一个方向向量，向量三个分量依次是 cos(e)×sin(a)、sin(e)、cos(e)×cos(a)；a 等于 angle 加玩家拖动的偏航，e 等于 elevation 加玩家拖动的俯仰，限制在 -0.49 到 1.34；竖屏时半径乘 max(1, 0.703/aspect)（cloudwatch 用 1.55）。

| id | 名称 | fov | 目标 | 半径 | 方位角 | 仰角 |
|---|---|---|---|---|---|---|
| whalesong | The wandering city | 45 | 鲸，y+0.64 | 14.09 | yaw-1.148+.238·sin(.133t) | .245+.121·cos(.17t) |
| skygarden | Gardens above the clouds | 42 | 鲸，y+2.18 | 5.19 | yaw-.86+.34·sin(.121t) | .364 |
| firstflight | A calf on the wing | 47 | 幼鲸到母鲸连线的 31% 处 | 12.95 | yaw+1.265+.151·sin(.209t) | .256 |
| cloudwake | The parcel run | 45 | 飞艇，y+0.61 | 5.69 | .73+.23·cos(.14t) | .32+.11·cos(.19t) |
| mooring | The high mooring | 42 | 锚地，y+0.65 | 11.59 | .46+.31·sin(.14t) | .318 |
| cloudwatch | The crossing | 43 | 固定点 (1,10,-3) | 42 | -.064 | .381 |

每个镜头都带一个很慢的自动摆动（周期 37 到 52 秒），玩家可以在此基础上拖动。鲸不在时，前三个镜头自动改成 mooring。

另外两个和天象有关的固定远景镜头（`vistas.js:32`、`33`）：
- borealis “The northern lights”：从 `(-11.8,7.3,24.6)` 看向 `(-4.85,11.3,-7.95)`，fov 48。
- eclipse “The crown of Highkeep”：从 `(4.93,4.72,24.5)` 看向 `(-1.35,13.1,-7.95)`，fov 44。

两者都从南岸低处向北仰视，因为太阳、月亮、极光和流星都固定在北面天空。

## 8. 透视远景模式下天空和地平线怎么接

`Horizon.build` 一共加四样东西到 `root`，按 renderOrder 从小到大：

| 对象 | renderOrder | 几何 |
|---|---|---|
| 外海 The outer bay | 7996 | `PlaneGeometry(620,280)`，放平，中心 `(0,-.65,180)`，即 z 从 40 到 320 |
| 绿丘 The green hills | 7997 | 环形山带，内半径 62、外半径 94，底高 3.4、起伏 14，960 段×11 圈 |
| 峭壁 The crags | 7998 | 内 91、外 159，底高 6、起伏 34，1432 段×19 圈 |
| 高冰 The high ice | 7999 | 内 155、外 278，底高 14、起伏 48，1672 段×18 圈 |
| 天穹 The firmament | 8002 | 半径 430 的内表面球 |

接法的要点：

1. 所有四个材质共用同一个 `uniforms` 对象（`horizon.js:177` 到 `184`），所以远山、外海和天空球用的是同一组 `rim`、`zenith`、`solar`、`lunar`、`gold`、`night`、`weather`、`time`、`frost`。任何时刻它们的颜色都一起变。
2. 远山的雾色直接取 rim 与 zenith 按 0.25 加 0.09×belt 的比例混合出的颜色（第 4.4 节），越远的一圈越接近天空色，最远一圈的 `veil` 基础值已经约 0.38，加上低处的地面雾可达 0.94，山脚基本融进地平线色。
3. 外海的颜色（`horizonTerrain.js:seaFragment`）：近处是 (0.022, 0.114, 0.151)（夜里 (0.009, 0.018, 0.046)），按距离混向“rim 与 zenith 以 0.41 比例混出的颜色”，混合比例等于 dist 的 smoothstep(8, 166)×0.68；太阳或月亮在水面上的反光是 (0.47, 0.38, 0.226) 乘“反射方向与光源方向的点积”的 88 次方，雨天关掉。透明度等于 point.z 的 smoothstep(40, 66)：在 z=40 到 66 之间从透明渐变到不透明，这一段和本地水面网格（到 z=70 为止）重叠，实现交叉淡入。外海平面放在 y=-0.65，比本地水面略低，避免两层打架。
4. 山的南侧被压低并打散成群岛（`rangeGeometry` 里的 `coast` 和 `sound`），给船留出航道，也让岸边镜头向南能看到海平线而不是山墙。
5. 远山的光照自己算：光照项 light 等于法线 n 与光向量的点积，光向量三个分量是 solar.x×1.39 减 0.43、max(0.24, solar.y)、0.22，归一化后使用，白天 岩石底色 raw 乘 (cool 加 direct×light 的平方) 再乘 cut（cool、direct、cut 是该着色器里的环境色项、直射色项和裁剪项），夜里 raw×(0.052, 0.089, 0.211)×(0.57 加 0.75×light)。雪线 雪线高度 snowHeight 等于 0.625 加 0.31×(1 减 steep) 减 0.28×frost，steep 是坡度，冬天下降。
6. 天空球的云层在 `d.y>-.052` 时就开始画，并用 fade 等于 d.y 的 smoothstep(-0.051, 0.046) 在地平线处淡出，所以云不会在地平线上留硬边。
7. 透视模式下主场景的线性雾换一组参数（`world.js:480` 到 `485`）：颜色 0x869b9f，黄昏向 0xac8778，夜里向 0x223552；near 是 max(10, focus×1.15)（Mist 天 max(3, focus×0.46)），far 是 near 加 63（Mist 天加 28）再加 focus×0.23。`focus` 是相机到注视点的距离。镇子本身的远处因此融进一种灰蓝色，和远山下部的雾色接近。
8. `scene.background` 仍然等于雾色，但被天空球完全盖住。
9. 相机远平面是 650，大于天空球半径 430 和最远山圈 278。
10. 后期镜头在透视模式下对 `z>72` 的像素把景深模糊乘 0.28（`lens.js:69`），远山和天空基本保持清晰。云影只对 `z<86` 的像素生效，不会画到远山和天空上。

## 9. 音乐和环境声（audio.js）

全部用 WebAudio 实时合成，没有任何音频文件。类名 `Soundscape`。

### 9.1 节点图

音频节点的连接方式如下。

1. 每个音符：音符自己的增益节点（Gain）接到立体声声像节点（StereoPanner）。
2. 声像节点的输出分成两路。第一路直接进入总线 `bus`，它是一个动态压缩器（DynamicsCompressor）。第二路经过一个增益为 0.33 的发送节点（send），进入卷积混响节点（Convolver，即 room），混响的输出也进入 `bus`。
3. `bus` 接到总输出增益节点（output Gain），再接到 destination。
4. 四条环境噪声各自独立：循环播放的缓冲区音源（BufferSource），接带通滤波器（BiquadFilter，bandpass），接增益节点，接声像节点，最后接入 `bus`。

- 创建 `AudioContext`，延迟提示设为 playback。
- 总音量 `output.gain`：开 0.83，关 0，用 `setTargetAtTime`（时间常数开 0.12、关 0.028）。关掉 190 毫秒后 `suspend()`。
- 压缩器：threshold -14，ratio 3，knee 9，attack 0.004，release 0.27。
- 混响：1.9 秒的立体声脉冲响应，代码生成。白噪声先过一个一阶低通（滤波值每步向噪声值移动 48%），前 23 毫秒留空，包络等于 (1 减 i/len) 的 4 次方，i 是采样序号，len 是总长。
- 同时生成一段 4 秒的立体声白噪声 `this.noise`，环境声、气息声、脚步声、柴火声全部从它取样。
- 五种音色都是 `createPeriodicWave`，只给正弦分量的幅度（`init` 第 109 到 118 行）：

| 名称 | 各次谐波幅度 | 用在 |
|---|---|---|
| harp | 1, .42, .23, .12, .07, .055, .025, .038, .025, .018, .016, .01 | 拨弦的起音闪光 |
| silk | 1, .32, .07, .02, .018 | 拨弦的琴体 |
| flute | 1, .22, .083, .034, .019, .021, .013 | 木管旋律 |
| bow | 1, .47, .29, .26, .12, .11, .08, .06, .035, .038, .02, .025 | 弦乐垫音 |
| chime | 1, .09, .14, .016, .04 | 玻璃钟音 |

### 9.2 四种发声方法

函数 `pluck`（拨弦或钟音），参数依次是音符、起始时间、音量、声像、是否玻璃钟音：两个振荡器。
- 琴体：`silk`（钟音用 `chime`），起音 9 毫秒线性升到 amp，在 tail×0.17 处指数降到 amp×0.25，在 `tail` 处降到 0.00001。tail（总衰减时间）等于 (钟音 1.85 秒，否则 2.6 秒)×min(1.22, (360/频率) 的 0.25 次方)，高音衰减更快。
- 闪光：`harp`，频率乘 1.004（轻微失谐），幅度 amp×0.44，0.43 秒衰减完。钟音时改用纯正弦，频率乘 2.008，幅度 amp×0.22，1.2 秒。

函数 `sustain`（长音），参数依次是音符、起始时间、时长、音量、声像、是否木管：
- 弦乐（flute=false）：两个 `bow` 振荡器，第二个频率乘 1.0038，并且 detune 从 -2 音分滑到 1.7。起音最长 0.75 秒，释音 0.86 秒。
- 木管（flute=true）：一个 `flute` 振荡器。起音最长 0.088 秒，释音 0.23 秒。音高从 -21 音分滑入；0.12 秒后加颤音，频率 4.7 Hz，深度随时间从 0 增到 8 音分。另加一股气息声：噪声过带通（中心 `音高频率*2.1`，Q 1.8），增益从 0.91 衰减到 0.24，接到同一个音符的增益节点上。

函数 `pipe`（管风琴），参数依次是音符、起始时间、长度、音量、声像：四个正弦，(频率比, 幅度) 四对依次是 (1, 1)、(2.002, 0.34)、(3, 0.105)、(4.008, 0.07)；每个起音时 detune 从 15 音分在 34 毫秒内回到 0，模拟音管的起音杂音。

函数 `crossingCall`（鲸鸣），参数依次是音符、起始时间、是否幼鲸：4 个正弦分音，幅度等于 0.024（幼鲸 0.018）除以 i 的 1.6 次方，i 是第几个分音；频率从 root×i×0.76 滑到 root×i，再到 root×i×(1.14 加 0.032×(key 对 6 取余))，最后落到 root×i×0.65（幼鲸 0.98）；`key` 由鲸的名字哈希得到，所以每个世界的鲸叫声音程不同；成年 2.43 秒，幼鲸 1.19 秒并高一个八度；detune 上叠一条由两个正弦合成的慢抖动。

### 9.3 乐谱的组织

一首原创的 6/8 拍曲子，16 小节，G 大调（`music` 数组，第 3 到 20 行）。每小节一行，两部分：
- 竖琴和弦：5 个 MIDI 音高，从低到高。例如第 1 小节 43、50、59、62、67 是 G 和弦。
- 木管旋律：若干 `[八分音符偏移, MIDI 音高, 八分音符长度]`。例如 三个音 (2.5, 67, 0.5)、(3, 71, 2)、(5, 69, 1)。

和弦进行（按根音）：G、D/F♯、Em、C、Am、D、G、D、G、Bm、C、G/B、Am、D、G、G(sus)。

竖琴分解和弦的四种型（`harpPatterns`），每个数是和弦里的第几个音，-1 是休止：

四种型依次如下，每个数是和弦里的第几个音（从 0 开始），-1 是休止，每种型有六个位置，对应一小节的六个八分音符。

1. 第 0 型：0，1，2，4，3，2。
2. 第 1 型：0，1，3，2，休止，1。
3. 第 2 型：0，2，3，4，休止，3。
4. 第 3 型：0，1，2，3，1，休止。

`phrase(at)` 每次排一小节（第 267 到 342 行）：
- index 等于 bar 对 16 取余，verse 等于 bar 除以 16 取整后再对 4 取余（四遍为一大轮）。
- 一个八分音符的时长 `beat`：白天 0.382 秒，夜里 0.414 秒；第 16 小节再加 0.035（渐慢）。一小节 6 拍，约 2.3 到 2.5 秒。
- 竖琴：用 `harpPatterns` 数组里第 (index 加 verse 对 4 取余) 个型，六个音依次拨。重音：第 1 拍乘 1.38，第 4 拍乘 1，其余乘 0.7。基础音量白天 0.044，安静时 0.034。每个音的时间加 0 到 14 毫秒的随机偏移。声像从 -0.3 逐音移到 -0.025。
- 弦乐垫音：和弦最低的三个音各一个长音，长 beat×5.85，音量 0.009（紧张时 0.015），后两个乘 0.73，声像 -0.48、0、0.48。
- 旋律：默认用木管，音量 0.044（安静时 0.032），声像 0.19。按遍数改配器：第 2 遍前 8 小节改成竖琴拨奏；第 3 遍前 8 小节旋律休息；第 4 遍后 8 小节改成竖琴拨奏，前 8 小节木管低一个八度；冬天每遍前 4 小节改成玻璃钟音。

调度：`pump()` 由 `setInterval` 每 240 毫秒调一次；只要 nextBar 小于 now 加 0.65 就排下一小节。所有音符都用 `AudioContext` 的时间戳预排，JS 定时器不决定音符时刻。

### 9.4 随时间、天气、季节和事件的变化

`update(world)` 接收的状态（`main.js:172` 到 `180`）：`hour, weather, season, monster, war, room, below, sea, whale, calf, voice, organ, pilgrims, vista, play, hearth, busy, celebrating`。

环境噪声四条（`layer(freq,pan,q)`），都是带通滤过的循环白噪声，目标音量在状态变化时用 `setTargetAtTime` 平滑过渡：

| 名称 | 中心频率 | 声像 | Q | 音量 |
|---|---|---|---|---|
| brook 溪水 | 980 Hz | -0.47 | 1.1 | 冬天 0.018，夜里 0.035，白天 0.044；乘室外系数和镜头系数（瀑布 3.27，渡口 2.81，码头 1.87，玻璃园 1.48，岸边 1.23） |
| sky 雨声 | 4500 Hz | 0.19 | 0.7 | 0.0025 加 0.023×wet，wet：Storm 1.5，Rain 1，其余 0 |
| wind 风声 | 275 Hz | 0.33 | 1.6 | (冬天 0.046，否则 0.025) 加 0.068×wet；飞行镜头乘 3.6，塔顶和龙巢镜头乘 1.94 |
| fire 炉火 | 163 Hz | -0.08 | 1.65 | 有炉火的室内 0.079，否则 0 |

室外系数 `outside`：海上 0.68，地下 0.045，室内 0.21，室外 1。雪天按冬天处理。

点状自然声（`nature`）：
- 鸟叫：3 个短正弦滑音，基频 1530 到 2380 Hz，每个 0.094 到 0.16 秒，先升到 1.38 倍再落到 0.9 倍。只在 5 到 18 点、晴天、非冬季。间隔 6 到 13 秒。
- 水滴：2 个短正弦，基频 450 到 920 Hz，升到约 2 倍。非冬季。间隔 1.2 到 4.2 秒。

音乐上的变化：

| 条件 | 变化 |
|---|---|
| 夜（20 点到 6 点） | 速度放慢（beat 0.414）；竖琴和木管变轻；每小节第 5 个竖琴音省略 |
| Mist 天或在地下 | 同“安静”处理 |
| 战争、怪物或 Storm | 弦乐垫音从 0.009 加到 0.015 |
| 冬季 | 每遍前 4 小节旋律改成玻璃钟音 |
| 节日有烟花表演（celebrating）且在室外 | 每小节第 1、4 拍加一个高八度的钟音，声像 0.6 |
| 看天鲸或在圣所（whale） | 每 4 小节一声鲸鸣，用和弦根音；有幼鲸时 1.77 秒后应一声 |
| 酒馆里有人弹管风琴（organ） | 整小节改由管风琴演奏：根音长音、两组内声部、旋律 |
| 在地下海上（sea） | 加一个低五度的弦乐长音；每小节 2 个（朝圣日 4 个）钟音，并在 0.278 秒后从另一侧回声 |
| 剧团在演出（play） | 改成 8 拍、每拍 0.229 秒的小调子，音高由剧名的字符编码决定，同一出戏每次听到的都一样 |
| 玻璃园镜头 | 每小节加三个高八度的钟音 |

事件提示音（`cues`，第 24 到 29 行，`cue(type)`）：每种是一串 MIDI 音高，依次拨奏。

| 类型 | 音高 | 间隔 | 说明 |
|---|---|---|---|
| select | 67, 74 | 0.045 秒 | 点击，0.1 秒内不重复 |
| close | 67, 62 | 0.045 | |
| harvest | 55, 62, 67, 71, 74, 79, 83 | 0.096 | 音量 0.081，可打断冷却 |
| ward | 47, 54, 62, 66, 71, 78, 83 | 0.096 | 同上 |
| growth | 60, 64, 67, 72 | 0.096 | |
| heroes | 55, 62, 67, 71, 69, 74 | 0.096 | |
| magic | 64, 71, 78, 83, 86 | 0.096 | |
| trade | 74, 79 | 0.096 | |
| society | 67, 71 | 0.096 | |
| weather | 62, 57 | 0.096 | |
| war | 35, 42, 47 | 0.17 | 用普通拨弦，并加低八度的弦乐长音 |
| monster | 40, 47, 54, 52 | 0.17 | 同上 |

除点击外，事件提示音 3.5 秒内只响一次（harvest 和 ward 例外）。每个音的音量按 `0.93^i` 递减，声像从左到右。

其他：
- `clockChime(strike)`：天文钟报时，音高 62、57、55 之一，叠加高八度和高十二度的钟音。
- `footsteps(seconds)`：每 0.34 秒一个噪声短脉冲，低通 470 到 780 Hz，左右交替。
- `indoorSound`：室内每 2.4 到 5.3 秒一次。柴火噼啪（两个 3 毫秒起音的噪声脉冲）、织机（三个 `silk` 短音，224 和 331 Hz）、铁匠铺（MIDI 76 和 89 的钟音敲三下）、巫师塔和教堂（和弦里的钟音）、地下（水滴加高音钟）。

## 10. 调色板汇总

### 10.1 天空和光

| 用途 | 色值 |
|---|---|
| 正交镜头背景和雾：白天、黄昏、夜 | 0xe6ddbc、0xffc391、0x273461 |
| 透视镜头场景雾：白天、黄昏、夜 | 0x869b9f、0xac8778、0x223552 |
| 天顶：晴、冷季、霞、阴、夜、阴夜 | 0x4989c2、0x6397c6、0x9a7c9c、0x9ba3b5、0x0b173a、0x172744 |
| 地平线：晴、冷季、霞、阴、夜 | 0xd8e8e9、0xdce4e1、0xffb47e、0xb3c3c8、0x293d68 |
| 极光时地平线和天顶 | 0x247a83、0x221951 |
| 日全食时地平线 | 0xb2745c |
| 太阳光晕：白天、日出日落 | vec3(1.,.913,.676)、vec3(1.,.422,.126) |
| 太阳方向光：白天、黄昏、夜 | 0xffe8bf、0xff9c55、0x8799ed |
| 半球光天空色：白天、夜、极光 | 0xc7e4ff、0x98aded、0x66ffe0 |
| 半球光地面色：白天、夜 | 0xffdab4、0x9c89a9 |
| 补光：白天、夜 | 0xffeddd、0x819edc |

### 10.2 云

| 用途 | 色值（线性 RGB 向量） |
|---|---|
| 云暗部：白天、日落 | (.358,.436,.552)、(.31,.211,.257) |
| 云亮部：白天、日落 | (1.,.976,.887)、(1.14,.579,.268) |
| 阴雨云 | (.234,.282,.36) |
| 夜云：暗、亮边 | (.012,.021,.069)、(.084,.116,.209) |
| 夜云的月光银边 | (.15,.22,.37) |
| 全食时云的地平线橙红 | (.94,.24,.068) |
| 云影后期：亮处、影里 | (1.07,1.05,1.02)、(.76,.82,.94) |
| 山谷薄霭：白天、夜 | (.86,.9,.895)、(.19,.26,.414) |
| 烟囱烟：白天、夜 | (.95,.916,.824)、(.255,.32,.45) |
| 圣所窗外云海：夜、日 | (.089,.147,.24)、(.19,.31,.389) |

### 10.3 星、月、流星、日冕

| 用途 | 色值 |
|---|---|
| 星光 | (.83,.89,1.) 乘 2.17 |
| 银河尘带 | (.102,.098,.163) |
| 月面 | (1.13,1.19,1.36) |
| 月晕 | (.24,.32,.46) |
| 流星 | (1.,.83,.48) |
| 日冕射线、内冕 | (.49,.76,1.16)、(.88,.96,1.14) |
| 月面边缘亮环 | (1.,.83,.63) |
| 色球和日珥 | (2.7,.091,.037) |
| 钻石环 | (1.96,1.59,.98) |
| 月面剪影 | (.00058,.0011,.003) |

### 10.4 极光

| 用途 | 色值 |
|---|---|
| 绿色主体（两端） | (.014,1.04,.26) 到 (.019,.75,.91) |
| 上部紫色（两端） | (.263,.095,.59) 到 (.78,.125,.73) |
| 下缘品红 | (.34,.072,.31) |
| 给云的染色 | (.007,.045,.053) |

### 10.5 雨雪和空气粒子

| 用途 | 色值 |
|---|---|
| 雨线 | (.63,.805,1.) |
| 雪片 | (.91,.976,1.) |
| 阳光浮尘 | (1.,.87,.45) |
| 萤火虫 | (1.,.965,.29) |
| 春天花瓣 | (1.,.49,.63) 到 (1.,.92,.81) |
| 秋叶 | (1.,.19 到 .48,.018) |
| 街灯光晕、地面光池 | (1.,.406,.071)、(1.,.36,.055) |

### 10.6 魔法

八种法术的三色见第 6.1 节的表。其他：

| 用途 | 色值 |
|---|---|
| 护盾穹顶 | (.04,.29,1.) 到 (.18,1.,.98)，轮廓 (.84,.99,1.) |
| 传送门 | (.018,.024,.19) 到 (.034,.234,.86)，边缘 (.109,.973,1.) |
| 炉火余烬 | 0xff7427、0xffd06b、0xffeac2 |
| 绿植花瓣 | 0xffefcb、0xf4ffbe、0xffdf98、0xcce972 |
| 潮汐水花 | 0xbfecff、0x4dc4f1、0xf1ffff |
| 潮汐水浪 | 0x095b87 到 0x49e2ed，高光 0xd8ffff |
| 星尘（Starlore） | 0xf8f0ff、0x88c6ff、0xcc80ff、0xffd194 |
| 浑天仪星尘（Starfall） | 0x46dffa、0xffbf62、0xbe96ff、0xd5fdff、0x67f9d4 |
| 浑天仪星座连线 | 0x9ff5ff |

### 10.7 节日

| 用途 | 色值 |
|---|---|
| 烟花 | 0xffad49、0xf6edb8、0x56e1d6、0xf6899b、0xcda9ff，杂色 0xffbd66 |
| 灯和光晕 | 0xffbd66，灯体自发光 0xff9d38 |
| 天灯 | 灯身 0xffb447，自发光 0xf8901d |
| 河灯灯罩 | 0xffb248、0xffcf6d、0xff7846、0xffc67b、0xff9f2c、0xfcde8c |
| 彩旗金边 | 0xffdf93 |
| 六组节日彩旗色 | 见第 6.3 节的表 |

### 10.8 天空之城和锚地

| 用途 | 色值 |
|---|---|
| 城：石材 | 0xf5e4bf、0xfff4dd、0xab977b |
| 城：深蓝 | 0x162d46、0x1c4066 |
| 城：金属 | 0xd59a43、0xffda83、0x8e4e20 |
| 城：发光 | 橙 0xffb54a、青 0xa7ffee |
| 城：水 | 0x33988d、0x4ccac4、0x38bcbb；瀑布 (.035,.521,.69) 到 (.824,1.4,1.47) |
| 城：主题色候选 | 0x156674、0x248d89、0x3b6896、0x247880、0x4b5489 |
| 城：织物色候选 | 0xc33648、0x117e91、0x435da6、0x994974 |
| 锚地：页岩 | 0x3f3d53、0x514953、0x352f44、0x675d63、0x327075 |
| 锚地：苔藓、水晶 | 0x567839；0x4cdeee、0x7af7ff、0x3ccfd2 |
| 锚地和飞艇：木材 | 0x8b4730、0xb8774c、0x452430 |
| 锚地和飞艇：金属 | 0xb66432、0xe7a549、0xffda7c |
| 锚地和飞艇：灯 | 0xffb951 |
| 飞艇气囊 | 0xffdf9a、0xffefc5、0xffe8b2、0xffc778 |
| 蝠鲼 | 0x007e94、0x084964，金边 0xf5cf76 |
| 漂浮光点 | 0xffd381、0xa4ffe8 |

## 11. 照着做的最短步骤：昼夜天空加一场夜晚烟花

假设新项目是 three.js，已经有一个场景和一个透视相机。

1. 准备时间和三个标量。照做法重写 `horizon.js:update` 第 219 到 224 行和 `world.js:timeWeather` 第 458 行。得到 `hour`、`phase`、`span`、`gold`、`night`。如果不需要季节和天气，把 `cold` 和 `clouds` 设为 0，`sunrise=6`、`sunset=18`。
2. 做噪声贴图。原样照做法重写 `horizon.js:weatherMap`（第 11 到 20 行）和 `geometry.js:rng`。
3. 做天空球。照做法重写 `horizon.js:build` 的前 8 行（半径 430、36 段×22 段的球几何体、只画内侧（BackSide）、关闭深度写入、`renderOrder` 设成比所有东西都大），顶点着色器原样照做法重写 `vaultVertex`。相机远平面要大于 430。
4. 写片元着色器的底色、太阳和云。照做法重写 `air`（`val` 和 `fbm`）加 `vaultFragment` 的 `main`。不要日食时，删掉 `coronaGLSL`、`totality` 那一段和 `eclipseLight` 那一行，把 `coverage` 当 0，`glare` 当 1。不要极光时，删掉 `borealisGLSL`、`curtain` 相关的两处，并把 `nightSky` 里 判断 curtain 大于 0.014 的那一行删掉。
5. 写夜空。原样照做法重写 `starfield` 和 `nightSky`。不要流星时删第 85 到 101 行。月相只需要一个 uniform lunation 等于 2π×((time 除以 12) 的小数部分)。
6. 每帧更新 uniform。照做法重写 `horizon.js:update` 第 227 到 258 行里对 `solar`、`lunar`、`zenith`、`rim`、`gold`、`night`、`time`、`twinkle`、`drift` 的赋值，以及第 161 到 164 行的 11 个颜色常量。
7. 让场景灯光跟着变。照做法重写 `world.js:timeWeather` 第 466 到 475 行（半球光、太阳光、补光的颜色和强度）。如果场景用雾，把雾色设成 rim 与 zenith 以 0.3 比例混合出的颜色 左右，这样地面远处和天空球接得上（源码在远山着色器里就是这么做的，见 `horizonTerrain.js` 第 136 行）。
8. 做烟花的点精灵容器。原样照做法重写 `pageantry.js:glowingPoints`（第 154 到 187 行），容量 1450。注意它的 `gl_PointSize` 需要 `onBeforeRender` 里把 `scale` 设为画布高度的一半。
9. 生成火花方向。照做法重写 `pageantry.js` 第 280 到 283 行的 `sparkData`（85 个斐波那契球面方向）。
10. 每帧发射。照做法重写 `pageantry.js` 第 341 到 358 行的三重循环，把 `a.id` 换成任意整数，把三个发射位的 x、y、z 换成新场景里的位置，然后调 `stars.flush()`。只在 `night` 足够大时运行。
11. 需要泛光。源码的烟花和发光件都依赖后期里的泛光通道才显得亮（`lens.js`，属于渲染核心报告）。没有后期时，至少把点的亮度系数从 2.14 再调高，或者加 three.js 自带的 `UnrealBloomPass`。
12. 可选：加傍晚的闪光点（第 359 到 364 行，76 个点）、天灯（`silkLantern` 加第 307 到 323 行）、飘落花瓣（`driftingPetals` 加第 326 到 340 行）。这三样都只依赖 `time` 和几个随机数表。

最省事的照做法重写法是把 horizon.js 整个文件连同 horizonCurtains.js、horizonCorona.js、horizonAlmanac.js、horizonAurora.js、horizonTerrain.js 一起搬走，只要给 `Horizon.update(time,town,camera,night)` 提供一个有 `seed`、`time`、`weather`、`climate.today.{sunrise,sunset,wind}`、`events` 字段的 `town` 对象即可。这六个文件除了 three.js 和 geometry.js 没有别的依赖。

## 12. 没读完或没弄懂的地方

1. 地面建筑的造型和配色（village.js、landmarks.js）没读，所以第 7.6 节只写了天空之城一侧的特征，没有做逐项对比。
2. lens.js 只读了第 24 到 128 行。泛光、景深和色调映射的完整流程由渲染核心报告负责。本报告里“发光件靠后期泛光”的说法来自这一段里对 `scatter` 和 `halo` 两张贴图的取样，没有读它们是怎么生成的。
3. `skyHarbor.js:lights` 第 85 行把 `material.uniforms.power` 直接赋成了数字（不是 `.value`）。我没有运行程序，不能确定锚地和飞艇的灯芯光晕亮度是否真的随夜晚变化。照做时应写成 `material.uniforms.power.value=...`。
4. 天空之城的树叶用了 `botany.js:Foliage`，灰泥纹理用了 `surfaces.js`，锚地漆面用了 `underStone.js:stoneMaterial`，圣所继承了 `inside.js:Interior` 和 `insideKit.js` 的一批造型函数（`Mason`、`candle`、`table`、`book` 等）。这些文件没读，只记录了调用方式。
5. 圣所背景云海着色器用到一个 varying `pos`，它来自 `Interior` 基类里那张背景平面的顶点着色器，我没有看到它的定义和平面的尺寸。
6. skyWhale.js（天鲸身体）按分工没读。skyLife.js、skyLifePanel.js、skySanctumPanel.js 是模拟数据和界面面板，没有画面代码，只读了 `skyStatus`。
7. 正交镜头下看不到天空球，所以日食、极光、流星在默认俯视镜头里只表现为光照变化（变暗、半球光偏青）。这是从 `horizon.js:215` 的可见性判断推出来的，没有运行验证。
8. 表 1.2 里“黎明 night 约 0.16、黄昏约 0.35”是我按 `smooth` 公式手算的近似值，没有运行验证。各时刻的最终颜色只给了插值权重，没有给出算好的十六进制值，因为插值在线性色彩空间里进行。
9. 月亮的方位和高度公式会让月亮整夜都停在北面低空，白天月亮的 `lunar` 向量仍然有值（`midnightArc` 被 clamp），但白天 `night` 为 0，所以不显示。我没有核对黄昏过渡时月亮是否会出现位置跳变。
10. `pageantry.js` 里节日对象 `a` 的字段（`show`、`splendour`、`quiet`、`kind`、`venue`）由 sim.js 的节日系统产生，那部分没读，只按使用方式记录。

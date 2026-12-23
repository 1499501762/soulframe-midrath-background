# 密德拉动态背景 · Midrath Dynamic Background

《Soulframe》（祖灵战甲）密德拉岛天空的浏览器动态背景。画面由 Canvas 2D 实时绘制，不依赖视频：纠缠双日与绿色月亮、环状月晕、动态云层与云隙光、雨雪、雷电、季节切换，以及太阳光晕和镜头反光都在前端生成。

| 冬季晴天 | 冬季多云 |
| --- | --- |
| ![纠缠双日、光晕与镜头光斑](docs/preview-winter.webp) | ![云隙光、云银边与云透光](docs/preview-clouds.webp) |

![冬季薄云中的纠缠双日：光晕和横向炫光一起被云层染色](docs/preview-thin.webp)

![绿色月亮 Iridis 与环状光晕](docs/preview-moon.webp)

> 非官方粉丝项目。游戏内画面与素材版权归 Digital Extremes 所有，详见 [NOTICE.md](NOTICE.md)。

## 在线预览

<https://1499501762.github.io/soulframe-midrath-background/>

## 本地运行

需要 Node.js 22 或更新版本。在仓库根目录运行：

```powershell
node scripts/preview-midrath.mjs
# 浏览器打开 http://127.0.0.1:41249/
```

- 初始为冬季薄云、14:41，方便观察纠缠双日；切换天气可看晴空、烈风、阵雨、雷暴以及冬季的降雪。
- 云团的漂移与内部翻涌都由当前风速驱动；切到烈风即可对比响应。
- “阅读预览”用示例正文模拟页面；“跟随游戏”使用 `Gadget-MidrathSky.js` 的时钟与天气预报算法，离线时以本机时间计时。
- 点右上角的四角图标或按 `H` 隐藏界面，点画面或按 `Esc` 恢复。
- “阅读预览”的文章栏沿用 Citizen 的 1080px 面板、3% 左右内边距，正文宽 1015px，与线上文章页一致。

导出包含两季贴图的单文件离线预览：

```powershell
node scripts/pack-midrath-preview.mjs Midrath.html
```

预览页和单文件导出加载由源文件生成的 `Gadget-MidrathSky.min.js` 与 `Gadget-MidrathScene.min.js`。修改脚本或贴图后重新生成对应产物：

```powershell
npm ci
npm run minify:midrath
npm run variants:midrath
```

`variants:midrath` 从现有 WebP 生成 AVIF 版本，以及宽度小于 600px 时使用的 `.small` WebP/AVIF 版本。支持 AVIF 的浏览器优先加载 AVIF，否则回退 WebP；`Moon`、`Suns`、`Motion` 不分小档。`assets/midrath/index.html` 中的 AVIF 预加载对应 `SITE_WINTER=true` 的冬季首屏核心层；切换站点默认季节时要同步更新这组预加载。单文件导出会移除预加载，并把 AVIF/小档 URL 映射回内嵌的 WebP。

运行测试（20 项离线契约测试）：

```powershell
node scripts/test/midrath-scene.test.mjs
```

可选的绘制性能测试：

```powershell
node scripts/benchmark-midrath.mjs
# 浏览器打开 http://127.0.0.1:41244/
```

## 实现概览

- **纠缠双日与月亮**：Saphene（冷蓝）是贴在 Mora（暖橙）右下缘的伴星，两者作为一对沿同一条天空轨迹起落；日月光照会改变人物、岩石、草叶和风车的受光方向与颜色。双日使用玩家提供的合体素材；双日整体比放大前的原版放大 20%，红色太阳从主星热核与火焰纹理取出的额外日冕染为金黄色，其额外日冕和外层辉光分别比放大前的原版缩小 10%，宽幅光晕和柔化后的横向光带随太阳绘制在云层之下，薄云会和日冕一起染色、遮蔽它们。Iridis 使用从游戏截图裁切的月面贴图，尺寸较旧版略大；叠加与光环同色的绿色光幕；外圈是按实机效果绘制的缺口、径向纤维和环状光晕。
- **太阳光效**：双日素材自带日冕和伴星辉光；渲染时再从主星热核与火焰纹理放大、染为金黄色，以滤色叠在素材上作为额外日冕；宽幅光晕和根部加宽的柔化横向光带随太阳本体绘制在云层之下，薄云会一起染色、遮蔽它们；镜头层只保留沿光轴排列的内部反射光斑，由主星触发一次，避免双层重影。
- **动态云与散射**：冬季使用离线烘焙的三维体积云图集（积云/低云、两种受光方向、光学厚度），并为四个时间相位各烘一张；常态卷云也有四个相位。每帧在相邻相位间交叉淡化，循环速度由当前风速驱动；轻风较慢、烈风更快，同时各层以不同速度和风向漂移、缓慢起伏，所以云形会持续翻涌，不再只是整张图平移。每帧把云层与厚度绘制到缩小遮罩，计算云体染色、透射光、云隙光和朝光源的银边；双日的主星和伴星各自独立驱散云层对光线的遮挡。八种原生天气预设来自游戏数据。
- **冬季**：单独的贴图、降雪、白气、小鸟、风车叶片和霜冻细节；季节可以随活动切换。小鸟动作图集是 96px 格子的 4K 重制版：生成时以旧 48px alpha 作粗轮廓先验，在 4K 原片上重新求连续 alpha，羽缘前景颜色从相邻不透明鸟身向内延伸，再按预乘透明度缩小并逐格做一层很轻的羽化；运行时不再读取像素、模糊或补色，只按当前天光、云量和夜色叠加环境雾色，并在相邻 10fps 动作帧之间做线性交叉淡化，平滑逐帧步进。
- **阅读模式构图**：文章栏采用 Citizen 1080px 面板与 3% 左右内边距（正文 1015px）；人物+雪岩以左下角为锚点缩到 86%，依附雪岩的中景草层随之缩放并向右补足，保证缩放后仍覆盖右缘，其下的雪岩土层也延伸到同一宽度；树林+风车以右下角为锚点缩到 88%（缩放作用于树林绘制几何而非裁切后的画布，窄屏下不会露出左边界），最近的前景白草与天空、日月云不缩放。
- **稳健性**：支持高 DPI、窄屏、`prefers-reduced-motion`、节省流量模式、纯黑主题、打印和强制颜色模式；页面隐藏时停止绘制。
- **加载与渲染**：首屏只等待当前季节核心层与共用的 Moon/Suns 贴图（并行请求）；额外云相位在首帧后加载并合入轮换。支持 AVIF 时优先 AVIF、否则回退 WebP，宽度小于 600px 时使用 `.small` 分辨层；预览页用 AVIF 预加载首屏核心贴图，不支持 AVIF 的浏览器会自动跳过。本地预览服务器对 JS/CSS/HTML 启用 gzip。场景按约 18 fps 的定时器渲染（窄屏约 12 fps），画布像素上限约 144 万；减少动态效果或节省流量模式下改为每 15 秒静态刷新。
- **贴图缓存**：贴图经 Cache Storage 持久化缓存，重复访问不再下载；替换 WebP 时递增 `TEXTURE_CACHE_VERSION`，不可用时自动回退。
- **依赖**：运行时无第三方库，无需读取图片像素或向服务器轮询天气。压缩构建使用 Terser、贴图变体生成使用 Sharp（仅开发期依赖）；Node 脚本只用于本地预览、测试和离线重建素材。

## 仓库结构

| 路径 | 内容 |
| --- | --- |
| `assets/midrath/` | 独立预览页、样式、常态贴图 |
| `assets/midrath/winter/` | 冬季贴图与小动画 |
| `wiki/mediawiki/Gadget-MidrathScene.js` | 场景绘制、光照、云遮罩、光效（维护源码） |
| `wiki/mediawiki/Gadget-MidrathScene.min.js` | 预览与静态站使用的压缩场景脚本（生成物） |
| `wiki/mediawiki/Gadget-MidrathScene.css` | 场景层与阅读层的 CSS |
| `wiki/mediawiki/Gadget-MidrathScene.txt` | 小工具说明 |
| `wiki/mediawiki/Gadget-MidrathSky.js` | 游戏时钟与天气预报算法（维护源码） |
| `wiki/mediawiki/Gadget-MidrathSky.min.js` | 预览与静态站使用的压缩预测脚本（生成物） |
| `wiki/modules/Data_Weather.lua` | 八种天气的原生参数（测试核对用） |
| `scripts/` | 本地预览、打包、基准、测试与贴图重建脚本 |
| `docs/密德拉动态背景.md` | 画面实现、站点接入与素材重建说明 |

每个 WebP 贴图另有同名 `.avif` 版本；除 `Moon`、`Suns`、`Motion` 外还有 `.small.webp` 与 `.small.avif` 响应式版本。

## 接入 MediaWiki

把 `wiki/mediawiki/` 下的 `Gadget-MidrathScene.js`、`Gadget-MidrathScene.css`、`Gadget-MidrathScene.txt` 和 `Gadget-MidrathSky.js` 发布到站点的 `MediaWiki:` 命名空间，并在 `MediaWiki:Gadgets-definition` 中加入下面的两行。MediaWiki 的 ResourceLoader 默认会压缩这些小工具脚本；`.min.js` 仅供本地预览与静态 Pages 使用。

```text
* MidrathForecast[ResourceLoader|hidden|rights=read|skins=citizen|dependencies=mediawiki.api]|MidrathSky.js
* MidrathScene[ResourceLoader|default|rights=read|skins=citizen|actions=view|dependencies=mediawiki.util,mediawiki.storage]|MidrathScene.js|MidrathScene.css
```

场景通过 `Special:Redirect/file/<文件名>` 加载贴图。MediaWiki 当前禁用 AVIF：部署前把 `Gadget-MidrathScene.js` 顶部的 `SITE_AVIF` 设为 `false`，只上传 WebP 与 `.small.webp`，不要上传 `.avif` / `.small.avif`；这些变体仅供支持 AVIF 的静态 Pages 预览。缺少小档 WebP 时会回退到完整 WebP，但会多一次失败请求；正式部署前请确认所需 WebP 变体都已上传。冬季开关是 `Gadget-MidrathScene.js` 顶部的 `SITE_WINTER`。详细说明和重建命令见 [docs/密德拉动态背景.md](docs/密德拉动态背景.md)。

## 重建贴图

原始录屏不随仓库发布。重建需要 FFmpeg、libwebp 和对应的固定机位录屏，脚本中的坐标只适用于这些录屏。月面贴图 `Midrath-Moon.webp` 由玩家提供的游戏月面截图裁切去背景后缩放得到；双日合体图 `Midrath-Suns.webp` 由玩家提供的透明双日素材缩放得到；两者都不由录屏脚本生成。命令与素材说明见 [docs/密德拉动态背景.md](docs/密德拉动态背景.md#重建冬季素材)。云层生成器在 `scripts/midrath-clouds/`，使用 `simplex-noise` 离线烘焙，并支持按时间相位生成多张云图；当前冬季使用 `Midrath-Winter-Clouds.webp` 至 `Clouds4.webp` 四个相位，常态使用 `Midrath-Clouds.webp` 至 `Clouds4.webp`。

## 授权与致谢

- 代码、脚本、测试和文档：[CC BY-SA 4.0](LICENSE)，版权归 **祖灵战甲中文维基 contributors**。
- 天气与时钟预测算法来自 [The Soulframe Wiki](https://wiki.avakot.org/)，经原作者授权转载，以 CC BY-SA 4.0 发布。
- 游戏内画面与素材版权归 **Digital Extremes** 所有，本仓库仅在非商业的粉丝展示与说明用途下使用。
- 完整来源说明见 [NOTICE.md](NOTICE.md)。

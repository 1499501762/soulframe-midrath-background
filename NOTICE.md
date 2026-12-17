# 来源与授权

本仓库是《Soulframe》（祖灵战甲）的非官方粉丝项目，与 Digital Extremes 没有隶属或合作关系。

## 游戏素材

`assets/midrath/` 中的贴图取自玩家提供的游戏录屏，经裁切、合成、清理和重绘后用于网页预览和场景渲染；其中月面贴图 `Midrath-Moon.webp` 来自玩家提供的游戏月面截图，裁切并去除背景后缩放得到，双日合体图 `Midrath-Suns.webp` 来自玩家提供的透明双日素材并缩放得到。游戏画面、图标、音乐等版权归 **Digital Extremes** 所有，相关文件的版权不因本仓库公开而转移。本仓库按粉丝维基和粉丝作品的通行做法，在非商业、展示与说明用途下使用这些素材；如权利人提出要求，将移除相关内容。

原始录屏不随仓库发布，重建命令见 [docs/密德拉动态背景.md](docs/密德拉动态背景.md)。

## 第三方内容

- `wiki/mediawiki/Gadget-MidrathSky.js` 的天气与时钟预测算法及相关天气数据来自
  [The Soulframe Wiki](https://wiki.avakot.org/)，经原作者授权转载，以 CC BY-SA 4.0 发布。
- [scripts/midrath-clouds/bake.mjs](scripts/midrath-clouds/bake.mjs) 使用
  [simplex-noise](https://github.com/jwagner/simplex-noise.js)（MIT）离线烘焙云层，依赖记录见同目录的 `package-lock.json`。

## 本项目内容

除上述游戏素材和第三方内容外，本仓库的代码、脚本、测试和文档以
[CC BY-SA 4.0](LICENSE) 发布，版权归 **祖灵战甲中文维基 contributors** 所有。

《Soulframe》和祖灵战甲是 Digital Extremes 的商标。本仓库为爱好者制作的场景示例，不代表官方观点或立场。

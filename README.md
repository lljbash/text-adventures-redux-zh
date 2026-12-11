# 文字冒险 · 中文新装版

用中文重玩经典文字冒险：点选行动，绘出地图，随时回退。英文原文可展开。

**在线版**：[lljbash.github.io/text-adventures-redux-zh](https://lljbash.github.io/text-adventures-redux-zh/)，点开即玩，无需下载或安装。

**离线版**：下载并解压 `text-adventures-redux-zh`，双击根目录的 [index.html](index.html) 选择游戏。可自己留一份，无需网络、安装或启动服务。

| 游戏 | 玩法 |
| --- | --- |
| [大洞穴探险](adventure/web/index.html) | 从井房出发，在地下洞穴寻找宝物。遇到难题时，可按已见过的线索查探险手册。[游戏说明](adventure/web/README.md) |
| [Zork I：地下帝国](zork/web/index.html) | 从白房子门前的信箱开始探索。可以点选物品组合动作，也可以直接输入英文指令。[游戏说明](zork/web/README.md) |

两款游戏分别存档。换地址继续玩（在线版与离线版之间也算）：先在旧页面导出 JSON，再在新页面打开对应的游戏并导入。单款只需复制整个 `web/` 目录。

## 开发与验证

从仓库根目录运行（Node.js 18+、Python 3，无第三方包）：

```sh
python3 adventure/tools/build-web-data.py --check
node --test tests/adventure-web.cjs tests/zork-web.cjs
```

修改 Adventure 的 `glorkz` 或 `zh-*.h` 后，运行 `python3 adventure/tools/build-web-data.py` 更新随游戏分发的 `data.js`。Zork 则直接运行内置的原版故事文件，两者不共用游戏引擎。`tests/*-win.commands` 是含完整剧透的通关回归用例。

## 来源与许可

- Adventure 的世界数据来自 [BSDGames](https://github.com/vattam/BSDGames/tree/56b8944332186891cd5c0094bd3991e3c5f5a799/adventure)，随附 [BSD 许可和作者署名](adventure/web/LICENSE.txt)。
- Zork I 使用 [原版故事](https://github.com/historicalsource/zork1)（[MIT 许可](zork/web/LICENSE-ZORK.txt)）和 [ifvms.js 解释器](zork/web/runtime/README.md)（[MIT 许可](zork/web/runtime/LICENSE.ifvms)）。

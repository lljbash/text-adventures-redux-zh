# 维护约定

- 两款游戏的 `web/` 目录都要能单独复制、双击 `index.html` 离线游玩。脚本和资源用目录内的相对路径；根目录首页只负责选游戏。
- Adventure：世界数据改 `adventure/glorkz`，中文场景与物品描述改 `adventure/zh-*.h`，再运行 `python3 adventure/tools/build-web-data.py`。`adventure/web/data.js` 是生成物。手册文案在 `handbook.js`，解锁条件在 `hints.js`；旧存档引用条目 ID，改标题时保留 ID。
- Zork I：`zork/web/story.js` 和 `zork/web/runtime/zvm.min.js` 是固定版本的上游文件。点选操作交给原版解析器；`zork/web/zh.js` 的键对应解释器实际输出的片段，有时只是半句话。版本与存档约定见 [runtime/README.md](zork/web/runtime/README.md)。
- 两款游戏都靠重放行动来读档。改随机数调用顺序或回合边界时，用已有存档验证；对应回归测试是 `node --test tests/adventure-web.cjs` 或 `node --test tests/zork-web.cjs`。`tests/*-win.commands` 含完整解法，仅用于测试。
- 游戏内中文保留自然的否定句，尤其是规则、风险和操作反馈。删的是事实已经说清之后，为反驳假想误解而追加的解释。

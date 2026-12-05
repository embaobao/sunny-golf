# 晴空高尔夫 3D

移动端可玩的 3D 高尔夫游戏，风格参考任天堂的马力欧高尔夫。Three.js 驱动，所有模型、材质、贴图与音效均由代码生成，不依赖任何外部素材文件。

## 玩法

- 触控击球：上半屏拖动转视角，下半屏按住向后拉蓄力，松手击球；方向是拖动方向的反方向，长度决定力度。
- 三种球杆：木杆（远距）、铁杆（高抛）、推杆（贴地）。
- 完整物理：抛物线飞行、落地弹跳、草地摩擦滚动、沙坑减速、落水与出界罚杆。
- 十二洞巡回赛（标准杆 3–5），每洞最多 10 杆；进洞后显示成绩名（小鸟球、老鹰球、柏忌等）。
- 风：每洞有自己的风向与风速（0–9 m/s），飞行中的球会被吹偏；风标与旗帜指示风向，落点预览可选择是否计入风。
- 奖励与存档：每洞按杆数评 1–3 星并发放金币，连续不高于标准杆有连击加成；档案存在浏览器本地。
- 小动物：鸭、兔、松鼠、鸟、蝴蝶在球道与水面上活动，被球惊扰会躲开并给出金币。
- 场景主题：晨露草地、沙漠峡谷、樱花庭院与雪峰各有一套配色、植被与光照，全部程序化生成，不引入外部模型与贴图。
- 能量槽与道具：上果岭、靠近洞杯与好成绩都会攒能量（最多 5 格），攒满可超级击球；重打、磁力进洞、瞄准镜用金币兑换，也可以用能量充能。
- 桌面端：鼠标操作相同；键盘 1 / 2 / 3 选杆、方向键转视角、v 切换俯视、m 静音、p 暂停。
- 暂停面板里可以单独关掉音效、振动、镜头震动与落点预览含风，设置会被记住。

## 快速开始

```bash
bun install
bun run build      # 产出 apps/game/dist/index.html（单文件，可直接双击打开）
bun run dev        # Vite 开发服务器（热更新），默认 http://127.0.0.1:5173/
```

## 脚本

| 命令 | 作用 |
| --- | --- |
| `bun run build` | 用 Vite 打包并内联成单文件 `apps/game/dist/index.html` |
| `bun run dev` | Vite 开发服务器（热更新），默认 `http://127.0.0.1:5173` |
| `bun run preview` | 用 Vite 预览构建产物，默认 `http://127.0.0.1:4173` |
| `bun run check` | 类型检查（core / levels / ui / game 四个包）+ Biome lint |
| `bun run format` | Biome 自动格式化与安全修复 |
| `bun run check:levels` | 用物理核心自动求解，确认每一洞可通关 |
| `bun test` | 单元测试 |
| `bun run test:smoke` | 无头浏览器冒烟测试（先执行 `bun x playwright install chromium`） |
| `bun run test:ui` | 四种视口 × 六个界面的布局检查，并输出截图到 `apps/game/tests/screenshots/` |
| `bun run test:parity` | 新旧版本行为对照（只在本地跑，旧版需要联网） |
| `bun run test:render` | 渲染基线：新构建与 1.0 黄金画面逐像素比对（只在软件渲染下比对） |
| `bun run test:feedback` | 动态效果的确定性检查：冻结主循环后按固定步长推进，断言拖尾、速度线、落地粒子、慢动作与彩带，并输出截图到 `scratch/out/feedback/` |
| `bun run test:hot` | 热路径零分配检查：先构建未压缩产物到 `apps/game/dist-hot/`，再检查主循环与物理步进有没有临时对象分配 |
| `bun run ci` | 类型检查、lint、构建、关卡校验、单元测试、冒烟、界面布局、对照、渲染基线、反馈检查与热路径检查依次执行 |

## 性能与画质

- 设备像素比锁在 `min(devicePixelRatio, 2)`，自动降档时再乘 0.75 / 0.5。
- 物理用 1/120 秒固定步长加累加器，渲染按帧插值；主循环与物理步进不创建临时对象，由 `bun run test:hot` 把关。
- 云朵与远山各自合成一个 `InstancedMesh`，远景的绘制调用从几十次降到两次。
- 画质档位：泛光 → 调色 → 直出 → 分辨率 75% → 分辨率 50%。起始档位按设备能力选；连续 90 帧慢于 22 ms 降一档，降了没变快就退回上一档并锁定。
- 特效预算随画质档位缩放：档位越低，粒子、速度线、风粒子与彩带越少。
- 地址栏参数：`?post=off|grade|bloom`、`?scale=0.5..1`（指定后关闭自动降档）、`?auto=0`、`?fps=1`（帧率浮层）。
- 画面与 1.0 的黄金画面逐像素比对（`bun run test:render`），容差：单通道差 > 8 的像素不超过 0.1%，最大差不超过 64。

## 目录

| 路径 | 内容 |
| --- | --- |
| `apps/game/` | 客户端：渲染、输入、界面、音效与主流程，产物是单文件 HTML |
| `packages/core/` | 纯逻辑：物理、球场模型、参数与工具，不依赖 DOM 与 three.js |
| `packages/levels/` | 关卡数据（JSON）与关卡校验 |
| `packages/ui/` | 原生组件库与 Tailwind 设计令牌：不依赖 React / Vue，也不依赖 core 与 levels |
| `legacy/golf.html` | 1.0 单文件版本（Three.js 走 CDN），保留作对照 |
| `docs/` | 架构说明、关卡制作指南、架构决策记录、设计提案与实施计划 |

依赖方向：`apps/game` → `@sunny-golf/ui`（组件库），`apps/game` → `@sunny-golf/levels` → `@sunny-golf/core`。

## 开发工具

```bash
bun run check     # 提交前必跑：类型检查 + lint
bun run format    # 统一格式
bun run ci        # 完整流水线：类型检查、lint、构建、关卡校验、单测、冒烟、界面布局、对照、渲染基线、反馈检查、热路径检查
bun run preview   # 预览构建产物（http://127.0.0.1:4173）
```

## 文档

- [架构说明](docs/architecture.md)
- [关卡制作指南](docs/level-guide.md)
- [贡献指南](CONTRIBUTING.md)
- [架构决策记录](docs/adr/)

## 许可证

[MIT](LICENSE)

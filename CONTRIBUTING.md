# 贡献指南

## 环境

需要 Bun 1.4 或更高版本。

```bash
bun install
bun x playwright install chromium
```

## 提交前检查

```bash
bun run check   # 类型检查 + lint
bun run ci      # 完整流水线
```

两项全部通过后再提交：`bun run check` 与 `bun run ci` 必须都是零退出码（类型检查、lint、构建、关卡校验、单元测试、冒烟测试、行为对照）。

## 提交规范

提交信息用中文，带类型前缀：feat、fix、refactor、docs、test、chore。

功能改动用 `bun x changeset` 记录变更条目（生成 `.changeset/*.md`），版本号由 Changesets 统一提升。

## 新增或修改关卡

只改 `packages/levels/src/*.json`，然后运行 `bun run check:levels`。校验器会先做 schema 校验，再用物理核心自动求解每一洞，不能通关的关卡不会被接受。字段说明见 [关卡制作指南](docs/level-guide.md)。

## 界面

- 通用组件放 `packages/ui/src`，游戏界面放 `apps/game/src/ui/components`；两者都是原生 TypeScript，不引入 React、Vue、Radix 与图标库。
- 颜色、圆角、阴影、文字阴影、动效与字体一律用 `packages/ui/src/styles.css` 里的令牌，不在组件里写零散的十六进制颜色；间距与尺寸可以用 Tailwind 任意值。
- 低频状态（面板、球杆、提示、成绩）写进 store 并用 `store.watch` 订阅；高频数值（距离、力度、蓄力橡皮筋、杆数）走 hot 通道直接写节点，不进 store。
- 改完界面跑 `bun run test:ui`：它在五种视口（含 568×320 极矮横屏）下检查八个界面的布局，并把截图写到 `apps/game/tests/screenshots/`，要自己看一遍截图确认观感没跑偏。
- `UIManager` 的对外接口是给 `game.ts` 用的稳定契约，不要为了组件方便去改它。

## 代码风格

- 保持模块边界：`packages/core` 不得引用 DOM 或 three.js；`apps/game` 不得反向依赖 `packages/levels` 以外的工作区包。
- 所有可调参数放 `Config` 或 `packages/core/src/config.ts`，不要在逻辑里写魔法数字。
- 类型标注只写类型，不改运行时行为；物理与渲染逻辑的改动必须让 `bun run test:parity` 继续逐位通过。
- 关键逻辑写中文注释，说明为什么这样做。

## 性能

- 主循环（`requestAnimationFrame` 回调）与物理步进里不要 `new`、不要闭包、对象与数组字面量、模板字符串、展开与数组方法；临时对象放在模块顶层或闭包变量里预分配并复用。
- `bun run test:hot` 判定「稳态窗口里执行过的函数」里有没有分配写法：菜单、瞄准、蓄力三个窗口判定全部扫描目录，飞行窗口不判定界面目录，`audio.ts` 整个文件豁免。确实要分配的事件驱动位置，在该行加 `// alloc-ok: 原因`。
- 窗口边界：每个窗口的清零、执行、采样三个命令在同一个 CDP 会话上连续发出，窗口只包含同步执行的稳态帧；定时器与 rAF 回调落在窗口之外。慢机器上窗口里的同步代码要跑十几秒，到期的定时器若落进命令之间的空隙就会被算进窗口（曾让远端 CI 误报）。
- 界面高频数值的文本走 `apps/game/src/ui/text.ts` 的文本表，不要每次拼字符串。
- 重复物体用 `InstancedMesh`，实例矩阵的临时对象在初始化时预分配。
- 地标与环境粒子只做外观、不参与物理，但必须严格落在界外（用 core 的 `surfaceAt(x, z) === "ob"` 判定，与灌木、枯树同一条红线）；位置由种子确定性推导，模拟过程一律不用 `Math.random`。
- 画质档位分「自动 / 高 / 中 / 低」：实时阴影只影响树与地标（球仍用假阴影）且只在对局中开，开关靠 `shadow.intensity` 切换而不是改 `shadowMap.enabled`，这样不会重编译着色器；地址栏的 `?post=` `?scale=` 优先于设置里的档位。
- 渲染改动后跑 `bun run test:render`：与 1.0 黄金画面的差异必须在容差内。1.0 的黄金基线只能由 `apps/game/tests/render-golden.ts` 从 `legacy/golf.html` 重新生成，不要用 `render-baseline.ts --update` 覆盖。
- 产物大小上限 900,000 字节（`apps/game/dist/index.html`；M2b 手感与动态反馈之后从 740,000 上调到 780,000，M3 玩法机制（风、奖励与存档、小动物、能量槽与道具、成就）再上调到 820,000，P1 场景开发（主题系统、程序化建模库、三个新地区九洞、画质档位与环境粒子）开工时再上调到 900,000，见 ADR 0004、M3 计划与 `docs/superpowers/plans/2026-12-06-p1-scenes.md` 第 7 节），超过先查是不是引入了不该进浏览器包的依赖。

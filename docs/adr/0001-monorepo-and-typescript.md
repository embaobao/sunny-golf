# ADR 0001：采用 monorepo 与 TypeScript 严格模式

- 状态：已采纳
- 日期：2026-12-04

## 背景

M1 交付的是单包仓库：源码、物理、关卡、构建脚本与测试混在一个目录里，关卡数据靠 `Config.HOLES` 传递，构建与校验脚本各自维护依赖。团队只有一人，但代码量已接近单文件游戏的规模，继续堆在单包里会让依赖方向失守，也难以判断哪一部分能在 Node 侧复用。

## 决定

1. 改为 Bun workspaces monorepo：`apps/game`（客户端）、`packages/core`（纯逻辑）、`packages/levels`（关卡数据），依赖方向固定为 game → levels → core。
2. 全部源码迁移到严格模式 TypeScript，类型检查纳入 CI。
3. 统一用 Biome 做 lint 与格式化。
4. 用 Changesets 管理版本与变更条目。

## 理由

核心物理与地形模型不依赖 DOM 与 three.js，本来就能在 Node 侧跑；拆包后，关卡校验器与将来的服务端成绩校验可以直接复用同一份代码。类型标注在编译期被擦除，运行时行为不变——迁移前后 `test:parity` 逐位一致，浏览器产物体积不变。Biome 与 Changesets 分别替代零散的脚本约定与手工改版本号。

## 后果

- `packages/core` 不得引用 DOM 或 three.js，成为硬约束。
- zod 只在 Node 侧做关卡 schema 校验，不进浏览器产物。
- 新增功能需要先判断归属包，跨包改动要留意依赖方向。
- 三个包统一发版，Changesets 的 fixed 组保证版本同步。

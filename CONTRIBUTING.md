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

## 代码风格

- 保持模块边界：`packages/core` 不得引用 DOM 或 three.js；`apps/game` 不得反向依赖 `packages/levels` 以外的工作区包。
- 所有可调参数放 `Config` 或 `packages/core/src/config.ts`，不要在逻辑里写魔法数字。
- 类型标注只写类型，不改运行时行为；物理与渲染逻辑的改动必须让 `bun run test:parity` 继续逐位通过。
- 关键逻辑写中文注释，说明为什么这样做。

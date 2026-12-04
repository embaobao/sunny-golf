# 贡献指南

## 环境

需要 Bun 1.4 或更高版本。

```bash
bun install
bunx playwright install chromium
```

## 提交前检查

```bash
bun run ci
```

四项全部通过后再提交：构建、关卡校验、单元测试、冒烟测试。

## 提交规范

提交信息用中文，带类型前缀：feat、fix、refactor、docs、test、chore。

## 新增或修改关卡

只改 `src/levels/*.json`，然后运行 `bun run check:levels`。校验器会用物理核心自动求解每一洞，不能通关的关卡不会被接受。字段说明见 [关卡制作指南](docs/level-guide.md)。

## 代码风格

- 保持模块边界：物理与地形（`src/physics/`、`src/course/model.js`）不得引用 DOM 或 three.js。
- 所有可调参数放 `Config`，不要在逻辑里写魔法数字。
- 关键逻辑写中文注释，说明为什么这样做。

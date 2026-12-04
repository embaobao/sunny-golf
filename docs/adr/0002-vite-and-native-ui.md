# ADR 0002：构建迁到 Vite，界面改成原生组件

- 状态：已采纳
- 日期：2026-12-04

## 背景

1.0 交付的是单文件产物：`Bun.build` 打包、样式与脚本手工内联，产物零外部请求。界面全靠一份手写 CSS 与静态标记，HUD 与五个面板的 DOM 结构、事件绑定、状态分散在 `ui.ts` 一个文件里，继续加界面会让改动越来越难写。仓库又要求 60 fps 主循环，界面状态更新必须便宜。

## 决定

1. 构建换成 Vite 8，用 `vite-plugin-singlefile` 把 JS 与 CSS 内联，仍产出单个 `dist/index.html`。
2. 新建 `packages/ui`：原生 TypeScript 组件工厂 + Tailwind CSS 4 设计令牌，状态用 zustand 的 vanilla store。
3. 不引入 React、Vue、Radix 与图标库。

## 理由

主循环不需要框架的代价，组件只做「创建节点 + 订阅切片」两件事；Tailwind 的令牌让颜色与圆角有唯一出处，改版不用翻遍 CSS；Vite 带来热更新与成熟的插件生态，同时保持单文件产物。

## 后果

- 界面状态必须显式订阅，没有虚拟 DOM，重渲染要自己省。
- DOM 结构变化靠布局测试兜底：`bun run test:ui` 在四种视口下检查六个界面。
- 产物体积变大（组件库与 Tailwind 样式进包），换来可维护的界面层。

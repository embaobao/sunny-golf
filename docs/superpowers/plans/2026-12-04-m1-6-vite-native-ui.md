# M1.6 构建迁到 Vite、UI 组件库与界面重建

**Goal:** 把客户端构建从 `Bun.build` 换成 Vite 8（产物仍是零外部请求的单文件 `apps/game/dist/index.html`），新建 `packages/ui` 原生组件库（Tailwind CSS 4 设计令牌加工厂函数，不依赖 React/Vue），把 HUD 与五个面板重建成组件；`UIManager` 对外接口与游戏流程（`game.ts`）保持不变；加入界面布局自动化测试。

**Architecture:**

```
sunny-golf/
  apps/game/
    index.html              # 页面入口：<canvas id="scene">、<div id="ui-root">、启动画面、样式与模块脚本
    vite.config.ts          # tailwindcss() + viteSingleFile()
    package.json  tsconfig.json
    src/
      main.ts …             # 游戏模块（Task 2 只改 main.ts 的 boot 与 ui 导入）
      styles.css            # Tailwind 入口：@import "tailwindcss" source(none) + @source + 基础层 + 启动画面
      ui/
        index.ts            # UIManager 外观（接口与 1.0 完全一致）
        store.ts            # 低频界面状态（zustand vanilla）
        hot.ts              # 高频通道：距离、杆数、力度、蓄力橡皮筋
        boot.ts  dom.ts  app.ts  types.ts
        components/         # hud、hole-card、hud-actions、toast、hint-pill、power-card、club-bar、
                             # aim-overlay、flash-fade、start-screen、pause-screen、help-screen、hole-screen、summary-screen
    tests/                  # smoke.ts  ui-layout.ts  parity.ts
  packages/ui/              # @sunny-golf/ui —— 原生组件库与设计令牌
    package.json  tsconfig.json
    src/                    # styles.css cn.ts dom.ts icons.ts store.ts button.ts icon-button.ts glass-card.ts
                             # panel.ts screen.ts badge.ts kbd.ts progress.ts switch.ts slider.ts tabs.ts dialog.ts index.ts
    tests/                  # setup.ts cn.test.ts dom.test.ts store.test.ts components.test.ts
```

数据流：

- **低频状态**（面板开关、球杆、提示、视角、音量、成绩面板数据）→ `UIManager` 写进 `store` → 组件用 `store.watch(选择器, 回调)` 订阅自己关心的切片，只改自己的 DOM 节点。没有虚拟 DOM，没有重渲染。
- **高频数值**（距洞距离每帧更新、力度与蓄力橡皮筋每次拖动更新、本洞与总计杆数）→ `UIManager` 走 `hot` 通道 → 组件注册接收器，直接写节点文本、样式或属性；值没变就不碰 DOM。
- **启动画面**保持静态 DOM（脚本加载前就要显示），由 `ui/boot.ts` 直接操作，不进组件。
- **样式**全部来自 Tailwind 工具类与 `@sunny-golf/ui/styles.css` 里的设计令牌。

**Tech Stack:** Vite 8.4.1、vite-plugin-singlefile 2.3.4、tailwindcss 4.3.5、@tailwindcss/vite 4.3.5、zustand 5.1.0（vanilla）、clsx 2.1.1、tailwind-merge 3.7.3、happy-dom 21.0.4 与 @happy-dom/global-registrator 21.0.4（组件库单元测试）、Playwright 1.65.2。

已在本机实测：Vite 8.4.1 在 Bun 下可构建；`vite-plugin-singlefile` 把 JS 与 CSS 内联成单个 HTML；内联脚本里的 `</script` 被正确转义；Tailwind 4 的 `source(none)`、`@source`、`@theme`、`@utility`、`@custom-variant` 都能生成。

2026-12-04 又用真实工具链（Vite 8.4.1 + `@tailwindcss/vite` 4.3.5 + `vite-plugin-singlefile` 2.3.4，工作区包 `@sunny-golf/ui`）逐项实测通过，不需要再验证：

- `@theme` 里的 `--text-shadow-*` 会生成 `text-shadow-<名字>`；多层阴影的每个颜色都保留成 `var(--tw-text-shadow-color, <原色>)`，默认渲染与原值一致。
- `backdrop:` 是 Tailwind 4 内置变体，生成 `::backdrop` 规则，不需要 `@custom-variant`。
- `group-data-[open=true]/screen:` 生成 `:is(:where(.group/screen)[data-open=true] …)`。
- `landscape:[grid-template-areas:'club_hint_power']` 里的下划线会转成空格，生成 `grid-template-areas:"club hint power"`，正好对应 `landscape:grid-cols-[auto_1fr_auto]` 的三列。
- `max-[350px]:` 生成 `@media not all and (min-width:350px)`；`data-[on=true]:`、`text-[clamp(40px,13vw,68px)]`、`backdrop-saturate-[1.7]`、`bg-linear-to-b`、`shadow-[0_0_0_2px_var(--color-accent)]`、`min-h-[max(52px,calc(44px+var(--safe-b)))]`、`[grid-area:club]` 都按预期生成。
- `extendTailwindMerge({ extend: { classGroups: { shadow: [{ shadow: ["glass", "panel", "cta", "cta-down", "ink"] }] } } })` 有效：`cn("shadow-cta", "shadow-none")` → `shadow-none`，`cn("shadow-lg", "shadow-panel")` → `shadow-panel`；`text-shadow-*` 本身已经会互斥。
- `@import "@sunny-golf/ui/styles.css";` 通过工作区包的 `exports` 解析成功，不需要相对路径退路。

**Bun 调用方式:** 本机 `bun` 不在 PATH 上，且没有 `bunx`（用 `bun x`）。每条命令前执行：

```powershell
$env:Path = "C:\Users\zm\AppData\Local\Microsoft\WinGet\Packages\Oven-sh.Bun_Microsoft.Winget.Source_8wekyb3d8bbwe\bun-windows-x64;" + $env:Path
```

## 全局约束

1. 不改变游戏行为：物理、渲染、交互、文案都不变。`bun run test:parity` 必须逐位通过，`bun run test:smoke` 必须输出 `smoke ok`。
2. `UIManager` 的方法名、参数与语义保持不变；`game.ts` 只允许改 `./ui` 的导入路径，不改逻辑。
3. 不修改 `legacy/`、`golf-deploy/`、`public/`、`docs/superpowers/` 下的任何文件，也不要 `git add` 它们。
4. 不创建远端、不 push、不调用 `gh`、不部署。
5. 每个任务一个提交，中文 Conventional Commits；提交时显式 `git add` 涉及的文件，不用 `git add -A`（除明确限定的目录）。
6. 计划与实际不符时按实际修正，并在最终报告里列出偏差，不要停下来等确认。
7. 不使用 `Remove-Item` 或裸 `mavis-trash`；需要删除文件时只用一条顶层 `rm "<目标>"` 命令（不能与其他命令串联），再 `git add` 该路径记录删除。
8. 每个任务结束时 `bun run ci` 必须退出码 0（Task 0 起）。
9. 组件里不写零散的十六进制颜色；颜色、圆角、阴影、文字阴影、动效、字体一律用 `packages/ui/src/styles.css` 里的令牌。间距与尺寸可以用 Tailwind 的任意值（如 `px-[14px]`、`text-[12.5px]`）。
10. 界面代码里不引入 React、Vue、Radix、图标库或任何运行时 UI 框架。

---

### Task 0：构建迁移到 Vite

**Files**

- Rename: `apps/game/scripts/build.ts` → `apps/game/vite.config.ts`
- Rename: `apps/game/src/index.html` → `apps/game/index.html`
- Delete: `apps/game/scripts/serve.ts`
- Modify: `apps/game/package.json`、`apps/game/tsconfig.json`

**Step 1：移动文件**

```powershell
New-Item -ItemType Directory -Force -Path apps/game/src/ui/components | Out-Null
git mv apps/game/scripts/build.ts apps/game/vite.config.ts
git mv apps/game/src/index.html apps/game/index.html
```

（`src/ui/components` 在 Task 2 使用；git 不跟踪空目录，不影响本次提交。）

**Step 2：写 `apps/game/vite.config.ts`**（git mv 后整体重写）

```ts
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

/**
 * 客户端构建：产物是单个 dist/index.html（JS 与 CSS 全部内联，零外部请求）。
 *   · vite          开发服务器（热更新）
 *   · vite build    生产构建
 *   · vite preview  预览构建产物
 */
export default defineConfig({
  plugins: [tailwindcss(), viteSingleFile()],
  build: {
    target: "es2022",
    outDir: "dist",
    emptyOutDir: true,
    cssCodeSplit: false,
    assetsInlineLimit: 100_000_000,
    chunkSizeWarningLimit: 4096,
    modulePreload: { polyfill: false },
  },
  server: { host: "127.0.0.1", port: 5173 },
  preview: { host: "127.0.0.1", port: 4173 },
});
```

**Step 3：改 `apps/game/index.html`**

只改三处，body 里的 HUD 与面板标记原样保留（Task 2 整体替换）：

1. 删掉 `<style>` 与 `/*__INLINE_CSS__*/` 占位，在 `</head>` 前加 `<link rel="stylesheet" href="/src/styles.css" />`。
2. 把 `<script>/*__INLINE_JS__*/</script>` 换成 `<script type="module" src="/src/main.ts"></script>`。
3. 顶部注释里「构建产物是单个 public/index.html」改成「Vite 构建产物是单个 dist/index.html」。

**Step 4：改 `apps/game/package.json`**

scripts 改成（若 M1.5 之后测试文件仍是 `.mjs`，按实际扩展名写）：

```json
"scripts": {
  "dev": "vite",
  "build": "vite build",
  "preview": "vite preview",
  "test:smoke": "bun run tests/smoke.ts",
  "test:parity": "bun run tests/parity.ts"
}
```

devDependencies 增加（保留原有的 `@types/three`）：

```json
"@tailwindcss/vite": "4.3.5",
"tailwindcss": "4.3.5",
"vite": "8.4.1",
"vite-plugin-singlefile": "2.3.4"
```

**Step 5：改 `apps/game/tsconfig.json`**：把 `include` 改成 `["src", "tests", "vite.config.ts"]`（`scripts` 目录已不存在）。

**Step 6：删除 `apps/game/scripts/serve.ts`**

```powershell
rm "apps/game/scripts/serve.ts"
```

**Step 7：安装并验证**

```powershell
bun install
bun x vite --version
bun run ci
```

预期：`vite/8.4.1`；`bun run ci` 退出码 0。产物核对：

```powershell
$f = Get-Item apps/game/dist/index.html
"bytes=" + $f.Length
$h = Get-Content $f.FullName -Raw -Encoding UTF8
"script_src=" + ([regex]::Matches($h, '<script[^>]+src=')).Count
"link_href=" + ([regex]::Matches($h, '<link[^>]+href=')).Count
"script_open=" + ([regex]::Matches($h, '<script')).Count
"script_close=" + ([regex]::Matches($h, '</script>')).Count
"style=" + ([regex]::Matches($h, '<style')).Count
```

预期：`script_src=0`、`link_href=0`、`script_open=1`、`script_close=1`、`style=1`；`bytes` 在 572,466 ±8,000（M1.5 的 Bun 构建是 572,466 字节，Vite 的压缩器不同）。

若 `biome check` 报 `vite.config.ts` 的格式问题，执行 `bun x biome check --write apps/game` 后重跑 `bun run ci`。

**Step 8：提交**

```powershell
git add -A apps/game bun.lock
git commit -m "build: 客户端构建迁移到 Vite，产物仍是单文件"
```

---

### Task 1：`packages/ui` 原生组件库

**Files**

- Create: `packages/ui/package.json`、`packages/ui/tsconfig.json`、`packages/ui/src/*`、`packages/ui/tests/*`、`.changeset/m1-6-vite-native-ui.md`
- Modify: `tsconfig.base.json`（paths）、根 `package.json`（typecheck）、`.changeset/config.json`（fixed 组）

**Step 1：包描述与 tsconfig**

`packages/ui/package.json`：

```json
{
  "name": "@sunny-golf/ui",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "exports": {
    ".": "./src/index.ts",
    "./styles.css": "./src/styles.css"
  },
  "dependencies": {
    "clsx": "2.1.1",
    "tailwind-merge": "3.7.3",
    "zustand": "5.1.0"
  },
  "devDependencies": {
    "@happy-dom/global-registrator": "21.0.4",
    "happy-dom": "21.0.4"
  }
}
```

`packages/ui/tsconfig.json`：

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": { "lib": ["ES2022", "DOM", "DOM.Iterable"] },
  "include": ["src", "tests"]
}
```

`tsconfig.base.json` 的 `paths` 增加一行（保持原有的相对路径写法）：

```json
"@sunny-golf/ui": ["./packages/ui/src/index.ts"]
```

根 `package.json` 的 `typecheck` 改成：

```json
"typecheck": "tsc -p packages/core && tsc -p packages/levels && tsc -p packages/ui && tsc -p apps/game"
```

`.changeset/config.json` 的 `fixed` 数组加入 `"@sunny-golf/ui"`。新建 `.changeset/m1-6-vite-native-ui.md`：

```md
---
"@sunny-golf/ui": minor
"@sunny-golf/game": minor
---

构建迁移到 Vite，新增 @sunny-golf/ui 原生组件库与设计令牌，游戏界面组件化重建
```

**Step 2：`packages/ui/src/styles.css`（设计令牌与基础原语）**

```css
/* =========================================================
 * 设计令牌与基础原语
 *   颜色、圆角、阴影、文字阴影、动效与字体都从这里取。
 *   组件只写语义化的工具类（bg-ink、rounded-3xl、shadow-panel、text-shadow-title……），
 *   不允许在组件里写零散的十六进制颜色。
 * ========================================================= */

@theme {
  /* 颜色 */
  --color-ink: #10382b;                 /* 深绿墨色（不用纯黑） */
  --color-ink-soft: rgba(16, 56, 43, .7);
  --color-cream: #f3ffe9;               /* 深色底上的文字 */
  --color-glass: rgba(255, 255, 255, .28);
  --color-glass-strong: rgba(255, 255, 255, .52);
  --color-glass-line: rgba(255, 255, 255, .62);
  --color-scrim: rgba(12, 46, 36, .3);            /* 面板背后的压暗 */
  --color-scrim-soft: rgba(12, 46, 36, .22);
  --color-accent: #ff7a3d;              /* 活力橙：主操作 */
  --color-accent-light: #ff9a52;
  --color-accent-deep: #d9541a;
  --color-sun: #ffd23f;
  --color-flag: #ff4b4b;
  --color-flag-deep: #a8231b;
  --color-sky: #7cc7ff;
  --color-fade: #dff3ff;                /* 切洞转场 */
  --color-heat-1: #ffe45c;              /* 力度条：低 → 高 */
  --color-heat-2: #ffb23f;
  --color-heat-3: #ff6a3d;
  --color-toast-good: #fff7c2;
  --color-toast-bad: #ffd9d2;

  /* 圆角（覆盖 Tailwind 默认值，全仓统一） */
  --radius-xs: 6px;                     /* 按键 */
  --radius-sm: 11px;                    /* 小色块 */
  --radius-md: 14px;                    /* 数据块 */
  --radius-lg: 16px;                    /* 卡片内控件 */
  --radius-xl: 18px;                    /* 按钮 */
  --radius-2xl: 22px;                   /* 球杆栏 */
  --radius-3xl: 28px;                   /* 面板 */

  /* 阴影 */
  --shadow-glass: 0 10px 28px rgba(18, 74, 54, .18), inset 0 1px 0 rgba(255, 255, 255, .55);
  --shadow-panel: 0 24px 60px rgba(12, 46, 36, .28), inset 0 1px 0 rgba(255, 255, 255, .7);
  --shadow-cta: 0 5px 0 var(--color-accent-deep), 0 14px 24px rgba(217, 84, 26, .32);
  --shadow-cta-down: 0 1px 0 var(--color-accent-deep), 0 6px 12px rgba(217, 84, 26, .3);
  --shadow-ink: 0 6px 14px rgba(16, 56, 43, .3);

  /* 文字阴影 */
  --text-shadow-cta: 0 1px 0 rgba(120, 40, 0, .35);
  --text-shadow-soft: 0 2px 8px rgba(16, 56, 43, .46);
  --text-shadow-title: 0 2px 0 #c9ecff, 0 4px 0 #9ad6ff, 0 6px 0 #62b6f7, 0 16px 30px rgba(18, 84, 140, .38);
  --text-shadow-toast: 0 3px 0 rgba(16, 56, 43, .38), 0 12px 26px rgba(16, 56, 43, .38);

  /* 动效 */
  --ease-out: cubic-bezier(.22, 1, .36, 1);
  --animate-bump: bump .4s var(--ease-out);
  --animate-nudge: nudge 1.6s ease-in-out infinite;
  --animate-flash: flash .55s ease-out;

  /* 字体：圆润字体栈，优先各平台自带的圆体，不加载外部字体。
   * 故意不放 Windows 幼圆（YouYuan）：它没有粗体且字形覆盖不全，
   * 同一行文字会混用不同粗细的字体。 */
  --font-sans: ui-rounded, "SF Pro Rounded", "Yuanti SC", "HarmonyOS Sans SC", "MiSans",
               "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui,
               -apple-system, "Segoe UI", sans-serif;
}

@utility glass {
  background: var(--color-glass);
  -webkit-backdrop-filter: blur(14px) saturate(160%);
  backdrop-filter: blur(14px) saturate(160%);
  border: 1px solid var(--color-glass-line);
  box-shadow: var(--shadow-glass);
}

@keyframes bump { 0% { transform: scale(1); } 35% { transform: scale(1.45); color: var(--color-accent-deep); } 100% { transform: scale(1); } }
@keyframes nudge { 0%, 100% { transform: translateY(-2px); } 50% { transform: translateY(3px); } }
@keyframes flash { 0% { opacity: 1; } 100% { opacity: 0; } }
```

**Step 3：`packages/ui/src/cn.ts`**

```ts
import { type ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/**
 * 合并类名：clsx 处理条件与假值，tailwind-merge 去掉同一属性组里互相冲突的类。
 * 自定义阴影名（shadow-glass / shadow-panel / shadow-cta / shadow-cta-down / shadow-ink）
 * 登记到 shadow 组，这样 cn("shadow-cta", "shadow-none") 能正确互斥。
 */
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      shadow: [{ shadow: ["glass", "panel", "cta", "cta-down", "ink"] }],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
```

**Step 4：`packages/ui/src/dom.ts`**

```ts
/** DOM 小工具：组件库与游戏界面共用。全部是同步、无依赖的原生操作。 */

export type Child = Node | string | number | null | undefined | false;
export type AttrValue = string | number | boolean | null | undefined;

/** 事件监听：键是标准事件名（click、input、keydown……），值是回调 */
export type Events = {
  [K in keyof HTMLElementEventMap]?: (event: HTMLElementEventMap[K]) => void;
};

export interface Attrs {
  /** 类名 */
  class?: string;
  /** 内联样式 */
  style?: Partial<CSSStyleDeclaration>;
  /** data-* 属性；值为 null / undefined / false 时不写 */
  dataset?: Record<string, AttrValue>;
  /** 事件监听 */
  on?: Events;
  /** 其余属性（id、type、role、aria-label……）；true 写成空属性，false / null / undefined 不写 */
  [key: string]: AttrValue | Partial<CSSStyleDeclaration> | Record<string, AttrValue> | Events | undefined;
}

function applyAttrs(el: Element, attrs: Attrs | null | undefined): void {
  if (!attrs) return;
  for (const key of Object.keys(attrs)) {
    const value = attrs[key];
    if (value === null || value === undefined || value === false) continue;
    if (key === "class") {
      el.setAttribute("class", String(value));
    } else if (key === "style" && typeof value === "object") {
      Object.assign((el as HTMLElement).style, value);
    } else if (key === "dataset" && typeof value === "object") {
      const data = (el as HTMLElement).dataset;
      for (const name of Object.keys(value as Record<string, AttrValue>)) {
        const item = (value as Record<string, AttrValue>)[name];
        if (item !== null && item !== undefined && item !== false) data[name] = String(item);
      }
    } else if (key === "on" && typeof value === "object") {
      for (const name of Object.keys(value as Events)) {
        const handler = (value as Events)[name as keyof HTMLElementEventMap];
        if (handler) el.addEventListener(name, handler as EventListener);
      }
    } else if (value === true) {
      el.setAttribute(key, "");
    } else {
      el.setAttribute(key, String(value));
    }
  }
}

function append(el: Element, children: Child[]): void {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    el.appendChild(typeof child === "object" ? child : document.createTextNode(String(child)));
  }
}

/** 创建 HTML 元素 */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  applyAttrs(el, attrs);
  append(el, children);
  return el;
}

/** 创建 SVG 元素 */
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs?: Attrs | null,
  ...children: Child[]
): SVGElementTagNameMap[K] {
  const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
  applyAttrs(el, attrs);
  append(el, children);
  return el;
}

/** 清空子节点，保留元素本身 */
export function clear(el: Element): void {
  while (el.firstChild) el.removeChild(el.firstChild);
}

/** 写入文本 */
export function setText(el: Element, text: string): void {
  el.textContent = text;
}
```

**Step 5：`packages/ui/src/icons.ts`**

```ts
import { svg } from "./dom";

/** 图标路径（24×24 视框，线性风格）。全部内联，不引入图标库。 */
const PATHS = {
  eye: ["M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z", "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z"],
  volumeOn: ["M4 9.5v5h3.5L12 18V6L7.5 9.5H4z", "M15.5 9a4 4 0 0 1 0 6", "M18 6.5a7.5 7.5 0 0 1 0 11"],
  volumeOff: ["M4 9.5v5h3.5L12 18V6L7.5 9.5H4z", "M16 9.5l5 5M21 9.5l-5 5"],
  pause: ["M8.5 5.5v13M15.5 5.5v13"],
  play: ["M8 5.5v13l10-6.5z"],
  arrowDown: ["M12 5v14M6 13l6 6 6-6"],
  close: ["M6 6l12 12M18 6L6 18"],
  check: ["M5 12.5l4.5 4.5L19 7.5"],
  star: ["M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"],
} as const;

export type IconName = keyof typeof PATHS;

/** 生成内联 SVG 图标。默认尺寸与描边和 1.0 的图标按钮一致。 */
export function icon(name: IconName, className = "size-5 stroke-[2.2]"): SVGSVGElement {
  const el = svg("svg", {
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    "stroke-linecap": "round",
    "stroke-linejoin": "round",
    class: className,
    "aria-hidden": "true",
  });
  for (const d of PATHS[name]) el.appendChild(svg("path", { d }));
  return el;
}
```

**Step 6：`packages/ui/src/store.ts`**

```ts
import { subscribeWithSelector } from "zustand/middleware";
import { createStore, type StoreApi } from "zustand/vanilla";

export interface Store<T extends object> extends StoreApi<T> {
  /**
   * 订阅某个切片：只有切片值变化（Object.is 比较）时才回调。
   * 注册时立即用当前值调用一次，这样组件构建完就显示正确状态。
   */
  watch<S>(selector: (state: T) => S, listener: (value: S, previous: S) => void): () => void;
}

/** 极简状态容器：zustand 的 vanilla store 加一个按切片订阅的 watch。 */
export function createStore<T extends object>(initialState: T): Store<T> {
  const store = createStore(subscribeWithSelector(() => initialState));

  function watch<S>(selector: (state: T) => S, listener: (value: S, previous: S) => void): () => void {
    const unsubscribe = store.subscribe(selector, listener, { equalityFn: Object.is });
    const current = selector(store.getState());
    listener(current, current);
    return unsubscribe;
  }

  return Object.assign(store, { watch });
}
```

**Step 7：`packages/ui/src/button.ts`**

```ts
import { cn } from "./cn";
import { h } from "./dom";

export type ButtonVariant = "primary" | "ghost" | "ink";
export type ButtonSize = "lg" | "md" | "sm";

export interface ButtonStyle {
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
}

const base =
  "inline-flex cursor-pointer items-center justify-center gap-2 border font-black tracking-[.08em] " +
  "touch-manipulation select-none outline-none transition-[transform,box-shadow,background-color,filter] duration-100 " +
  "focus-visible:ring-3 focus-visible:ring-white/80 disabled:pointer-events-none disabled:opacity-45";

const variants: Record<ButtonVariant, string> = {
  primary:
    "border-transparent bg-linear-to-b from-accent-light to-accent text-white shadow-cta " +
    "text-shadow-cta hover:brightness-105 active:translate-y-1 active:shadow-cta-down",
  ghost: "border-glass-line bg-white/42 text-ink hover:bg-white/55 active:scale-[.98] active:bg-white/62",
  ink: "border-transparent bg-ink text-cream shadow-ink hover:brightness-110 active:scale-[.97]",
};

const sizes: Record<ButtonSize, string> = {
  lg: "min-h-[52px] rounded-xl px-5 py-3 text-[17px] short-landscape:min-h-[46px] short-landscape:px-4 short-landscape:py-2",
  md: "min-h-[44px] rounded-lg px-4 py-2 text-[15px]",
  sm: "min-h-[36px] rounded-md px-3 py-1.5 text-[13px]",
};

/** 按钮的类名 */
export function buttonClass({ variant = "primary", size = "lg", className }: ButtonStyle = {}): string {
  return cn(base, variants[variant], sizes[size], className);
}

export interface ButtonOptions extends ButtonStyle {
  label: string;
  onClick?: () => void;
  ariaLabel?: string;
  disabled?: boolean;
  type?: "button" | "submit" | "reset";
}

/** 按钮 */
export function createButton({ label, onClick, ariaLabel, disabled, type = "button", ...style }: ButtonOptions): HTMLButtonElement {
  return h(
    "button",
    {
      type,
      class: buttonClass(style),
      dataset: { slot: "button", variant: style.variant ?? "primary", size: style.size ?? "lg" },
      "aria-label": ariaLabel,
      disabled,
      on: onClick ? { click: onClick } : undefined,
    },
    label,
  );
}
```

**Step 8：`packages/ui/src/icon-button.ts`**

```ts
import { cn } from "./cn";
import { h, type Child } from "./dom";

export interface IconButtonOptions {
  /** 图标：用 icon() 生成 */
  icon: Child;
  /** 图标下方的小字 */
  label: string;
  onClick?: () => void;
  /** 无障碍名称；默认用 label */
  ariaLabel?: string;
  /** 开关型按钮的按下状态 */
  ariaPressed?: boolean;
  className?: string;
  disabled?: boolean;
}

/** 毛玻璃图标按钮（HUD 右上角） */
export function createIconButton({ icon, label, onClick, ariaLabel, ariaPressed, className, disabled }: IconButtonOptions): HTMLButtonElement {
  return h(
    "button",
    {
      type: "button",
      class: cn(
        "glass pointer-events-auto flex size-12 shrink-0 cursor-pointer flex-col items-center justify-center gap-px rounded-lg p-0",
        "transition-[transform,background-color] duration-150 outline-none hover:bg-glass-strong active:scale-90 active:bg-glass-strong",
        "focus-visible:ring-3 focus-visible:ring-white/80 disabled:pointer-events-none disabled:opacity-45 short-landscape:size-11",
        className,
      ),
      dataset: { slot: "icon-button" },
      "aria-label": ariaLabel ?? label,
      "aria-pressed": ariaPressed,
      disabled,
      on: onClick ? { click: onClick } : undefined,
    },
    icon,
    h("span", { class: "text-[9.5px] leading-none font-extrabold" }, label),
  );
}
```

**Step 9：`packages/ui/src/glass-card.ts`、`panel.ts`、`screen.ts`**

`packages/ui/src/glass-card.ts`：

```ts
import { cn } from "./cn";
import { h, type Child } from "./dom";

export interface GlassCardOptions {
  className?: string;
  children?: Child[];
}

/** 毛玻璃卡片：HUD 信息块、开始界面的说明卡 */
export function createGlassCard({ className, children = [] }: GlassCardOptions = {}): HTMLDivElement {
  return h("div", { class: cn("glass rounded-md", className), dataset: { slot: "glass-card" } }, ...children);
}
```

`packages/ui/src/panel.ts`：

```ts
import { cn } from "./cn";
import { h, type Child } from "./dom";

export interface PanelOptions {
  className?: string;
  children?: Child[];
}

/** 面板：全屏界面里的居中卡片。入场动画由外层 Screen 的 data-open 驱动。 */
export function createPanel({ className, children = [] }: PanelOptions = {}): HTMLDivElement {
  return h(
    "div",
    {
      class: cn(
        "w-full max-w-[420px] max-h-full overflow-auto overscroll-contain touch-pan-y rounded-3xl border border-glass-line bg-glass-strong",
        "px-[22px] pt-6 pb-[22px] shadow-panel backdrop-blur-[18px] backdrop-saturate-[1.7]",
        "translate-y-4 scale-[.97] transition-transform duration-500 ease-out",
        "group-data-[open=true]/screen:translate-y-0 group-data-[open=true]/screen:scale-100",
        "landscape:max-w-[520px] short-landscape:px-[18px] short-landscape:py-4",
        className,
      ),
      dataset: { slot: "panel" },
    },
    ...children,
  );
}

/** 面板顶部的小标签（PAUSED / HOW TO PLAY / 第 1 洞 · 标准杆 3） */
export function createPanelKicker(text: string): HTMLParagraphElement {
  return h("p", { class: "mb-1 text-[12px] font-extrabold tracking-[.14em] text-ink-soft" }, text);
}

/** 面板标题 */
export function createPanelTitle(id: string, text: string): HTMLHeadingElement {
  return h(
    "h2",
    {
      id,
      class: "mb-[14px] text-[clamp(26px,7vw,34px)] leading-[1.15] font-black tracking-[.03em] short-landscape:mb-2 short-landscape:text-[24px]",
    },
    text,
  );
}

/** 面板正文 */
export function createPanelText(text: string): HTMLParagraphElement {
  return h("p", { class: "mb-[14px] text-[14.5px] leading-[1.65] font-semibold text-ink" }, text);
}

/** 面板底部的按钮区：竖排，间距固定 */
export function createPanelActions(...buttons: Child[]): HTMLDivElement {
  return h("div", { class: "mt-4 flex flex-col gap-2.5 short-landscape:mt-2.5" }, ...buttons);
}
```

`packages/ui/src/screen.ts`：

```ts
import { cn } from "./cn";
import { h } from "./dom";

export type ScreenTone = "dim" | "clear";

export interface ScreenOptions {
  /** dim：整体压暗；clear：只在底部轻微压暗（开始界面，让 3D 场景透出来） */
  tone?: ScreenTone;
  /** 面板标题的 id，用于 aria-labelledby */
  titleId: string;
}

export interface ScreenHandle {
  el: HTMLElement;
  /** 打开时把键盘焦点放到这个按钮上 */
  setPrimaryButton(button: HTMLElement | null): void;
  setOpen(open: boolean): void;
}

/**
 * 全屏界面：始终挂载，用 data-open 切换显隐，这样进场与退场都有过渡。
 * 关闭时 inert：不可聚焦、不可点击、读屏器忽略。
 */
export function createScreen({ tone = "dim", titleId }: ScreenOptions): ScreenHandle {
  let primary: HTMLElement | null = null;
  const el = h("section", {
    class: cn(
      "group/screen pad-screen fixed inset-0 z-30 grid place-items-center transition-[opacity,visibility] duration-300",
      tone === "dim" ? "bg-scrim" : "bg-linear-to-b from-transparent to-scrim-soft",
      "pointer-events-none invisible opacity-0",
    ),
    dataset: { slot: "screen", open: "false" },
    role: "dialog",
    "aria-labelledby": titleId,
    "aria-hidden": "true",
  });
  el.inert = true;

  function setOpen(open: boolean): void {
    if ((el.dataset.open === "true") === open) return;
    el.dataset.open = open ? "true" : "false";
    el.classList.toggle("visible", open);
    el.classList.toggle("opacity-100", open);
    el.classList.toggle("pointer-events-none", !open);
    el.classList.toggle("invisible", !open);
    el.classList.toggle("opacity-0", !open);
    el.inert = !open;
    if (open) {
      el.removeAttribute("aria-hidden");
      el.setAttribute("aria-modal", "true");
      primary?.focus({ preventScroll: true });
    } else {
      el.removeAttribute("aria-modal");
      el.setAttribute("aria-hidden", "true");
    }
  }

  function setPrimaryButton(button: HTMLElement | null): void {
    primary = button;
  }

  return { el, setPrimaryButton, setOpen };
}
```

**Step 10：`packages/ui/src/badge.ts`、`kbd.ts`、`progress.ts`**

`packages/ui/src/badge.ts`：

```ts
import { cn } from "./cn";
import { h } from "./dom";

export type BadgeTone = "neutral" | "under" | "over";

/** 成绩标签：under 低于标准杆，over 高于标准杆 */
export function createBadge(tone: BadgeTone, text: string): HTMLSpanElement {
  return h(
    "span",
    {
      class: cn(
        "inline-block rounded-full px-[9px] py-0.5 text-[12px] font-black",
        tone === "under" ? "bg-sun" : tone === "over" ? "bg-flag/16 text-flag-deep" : "bg-ink/12",
      ),
      dataset: { slot: "badge", tone },
    },
    text,
  );
}
```

`packages/ui/src/kbd.ts`：

```ts
import { h } from "./dom";

/** 键盘按键 */
export function createKbd(text: string): HTMLElement {
  return h("kbd", { class: "inline-block min-w-5 rounded-xs bg-ink px-[5px] text-center font-sans text-[11px] text-cream" }, text);
}
```

`packages/ui/src/progress.ts`：

```ts
import { cn } from "./cn";
import { h } from "./dom";

export type ProgressTone = "heat" | "accent" | "ink";

export interface ProgressOptions {
  tone?: ProgressTone;
  /** 无障碍名称 */
  label?: string;
  className?: string;
}

export interface ProgressHandle {
  el: HTMLDivElement;
  /** 设置进度，夹在 0..1 */
  set(value: number): void;
}

const tones: Record<ProgressTone, string> = {
  heat: "bg-linear-to-r from-heat-1 via-heat-2 to-heat-3",
  accent: "bg-accent",
  ink: "bg-ink",
};

/** 进度条。填充用 scaleX 实现，高频更新时只改 transform。 */
export function createProgress({ tone = "heat", label, className }: ProgressOptions = {}): ProgressHandle {
  const fill = h("div", {
    class: cn(
      "h-full w-full origin-left scale-x-0 rounded-[inherit] transition-transform duration-[60ms] ease-linear",
      tones[tone],
    ),
  });
  const el = h(
    "div",
    {
      class: cn("h-3 overflow-hidden rounded-full bg-ink/16", className),
      role: "progressbar",
      "aria-label": label,
      "aria-valuemin": 0,
      "aria-valuemax": 100,
      "aria-valuenow": 0,
      dataset: { slot: "progress" },
    },
    fill,
  );

  function set(value: number): void {
    const v = Math.min(1, Math.max(0, value));
    fill.style.transform = `scaleX(${v})`;
    el.setAttribute("aria-valuenow", String(Math.round(v * 100)));
  }

  return { el, set };
}
```

**Step 11：`packages/ui/src/switch.ts`、`slider.ts`、`tabs.ts`、`dialog.ts`**（后续里程碑的设置、选关、确认弹窗会用到）

`packages/ui/src/switch.ts`：

```ts
import { h } from "./dom";

export interface SwitchOptions {
  label: string;
  checked?: boolean;
  disabled?: boolean;
  onChange?: (checked: boolean) => void;
}

export interface SwitchHandle {
  el: HTMLButtonElement;
  setChecked(checked: boolean): void;
}

/** 开关：原生 button + role="switch" */
export function createSwitch({ label, checked = false, disabled, onChange }: SwitchOptions): SwitchHandle {
  let state = checked;
  const thumb = h("span", {
    class: "block size-6 rounded-full bg-white shadow-sm transition-transform duration-150 data-[state=checked]:translate-x-5",
    dataset: { state: state ? "checked" : "unchecked" },
  });
  const el = h(
    "button",
    {
      type: "button",
      role: "switch",
      class:
        "relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border border-glass-line bg-white/40 p-0.5 " +
        "transition-colors duration-150 outline-none data-[state=checked]:bg-accent focus-visible:ring-3 focus-visible:ring-white/80 disabled:opacity-45",
      "aria-label": label,
      "aria-checked": String(state),
      disabled,
      dataset: { slot: "switch", state: state ? "checked" : "unchecked" },
      on: {
        click: () => {
          setChecked(!state);
          onChange?.(state);
        },
      },
    },
    thumb,
  );

  function setChecked(next: boolean): void {
    state = next;
    const value = next ? "checked" : "unchecked";
    el.setAttribute("aria-checked", String(next));
    el.dataset.state = value;
    thumb.dataset.state = value;
  }

  return { el, setChecked };
}
```

`packages/ui/src/slider.ts`：

```ts
import { h } from "./dom";

export interface SliderOptions {
  label: string;
  min?: number;
  max?: number;
  step?: number;
  value?: number;
  onInput?: (value: number) => void;
}

export interface SliderHandle {
  el: HTMLInputElement;
  setValue(value: number): void;
}

/** 滑块：原生 range 输入 */
export function createSlider({ label, min = 0, max = 100, step = 1, value = min, onInput }: SliderOptions): SliderHandle {
  const el = h("input", {
    type: "range",
    min,
    max,
    step,
    value,
    "aria-label": label,
    class: "h-7 w-full cursor-pointer accent-accent",
    dataset: { slot: "slider" },
  });
  el.addEventListener("input", () => onInput?.(el.valueAsNumber));
  return {
    el,
    setValue(next: number): void {
      el.value = String(next);
    },
  };
}
```

`packages/ui/src/tabs.ts`：

```ts
import { h, type Child } from "./dom";

export interface TabItem {
  value: string;
  label: string;
  /** 面板内容；首次切换到该标签时才创建 */
  content: () => Child;
}

export interface TabsOptions {
  items: TabItem[];
  value?: string;
  onChange?: (value: string) => void;
}

export interface TabsHandle {
  el: HTMLDivElement;
  setValue(value: string): void;
}

let sequence = 0;

/** 标签页：原生 button + role="tab" */
export function createTabs({ items, value = items[0]?.value ?? "", onChange }: TabsOptions): TabsHandle {
  const id = ++sequence;
  const triggers = new Map<string, HTMLButtonElement>();
  const panels = new Map<string, HTMLElement>();
  const list = h("div", { role: "tablist", class: "glass inline-flex gap-1 rounded-2xl p-1", dataset: { slot: "tabs-list" } });
  const body = h("div", { class: "mt-3" });
  const el = h("div", { dataset: { slot: "tabs" } }, list, body);

  for (const item of items) {
    const trigger = h(
      "button",
      {
        type: "button",
        role: "tab",
        id: `tab-${id}-${item.value}`,
        "aria-controls": `panel-${id}-${item.value}`,
        "aria-selected": "false",
        class:
          "min-h-[40px] cursor-pointer rounded-xl border-0 bg-transparent px-4 py-1.5 text-[14px] font-extrabold text-ink-soft " +
          "transition-[background-color,color] outline-none hover:bg-white/30 focus-visible:ring-3 focus-visible:ring-white/80 " +
          "data-[state=active]:bg-ink data-[state=active]:text-cream data-[state=active]:shadow-ink",
        dataset: { slot: "tabs-trigger", state: "inactive" },
        on: {
          click: () => {
            setValue(item.value);
            onChange?.(item.value);
          },
        },
      },
      item.label,
    );
    const panel = h("div", {
      role: "tabpanel",
      id: `panel-${id}-${item.value}`,
      "aria-labelledby": `tab-${id}-${item.value}`,
      class: "outline-none",
      dataset: { slot: "tabs-content" },
      hidden: true,
    });
    triggers.set(item.value, trigger);
    panels.set(item.value, panel);
    list.appendChild(trigger);
    body.appendChild(panel);
  }

  function setValue(next: string): void {
    for (const [key, trigger] of triggers) {
      const active = key === next;
      trigger.setAttribute("aria-selected", String(active));
      trigger.dataset.state = active ? "active" : "inactive";
    }
    for (const [key, panel] of panels) {
      const active = key === next;
      if (active && !panel.firstChild) panel.appendChild(items.find((item) => item.value === key)?.content() ?? null);
      panel.hidden = !active;
    }
  }

  setValue(value);
  return { el, setValue };
}
```

`packages/ui/src/dialog.ts`：

```ts
import { createButton } from "./button";
import { h, type Child } from "./dom";

export interface DialogOptions {
  title: string;
  description?: string;
  content: Child;
  /** 关闭按钮文案；传 null 不显示关闭按钮 */
  closeLabel?: string | null;
  onClose?: () => void;
}

export interface DialogHandle {
  el: HTMLDialogElement;
  open(): void;
  close(): void;
}

let sequence = 0;

/** 模态对话框：原生 <dialog>，焦点陷阱、Esc 关闭与遮罩由浏览器提供 */
export function createDialog({ title, description, content, closeLabel = "关闭", onClose }: DialogOptions): DialogHandle {
  const id = ++sequence;
  const titleId = `dialog-title-${id}`;
  const descriptionId = `dialog-description-${id}`;
  const el = h(
    "dialog",
    {
      class:
        "m-auto w-[min(420px,calc(100vw-32px))] max-h-[calc(100dvh-32px)] overflow-auto rounded-3xl border border-glass-line " +
        "bg-glass-strong p-6 text-ink shadow-panel backdrop:bg-scrim backdrop:backdrop-blur-[2px]",
      "aria-labelledby": titleId,
      "aria-describedby": description ? descriptionId : undefined,
      dataset: { slot: "dialog" },
      on: { close: () => onClose?.() },
    },
    h("h2", { id: titleId, class: "mb-2 text-[22px] font-black tracking-[.03em]" }, title),
    description ? h("p", { id: descriptionId, class: "mb-3 text-[14px] leading-[1.6] font-semibold text-ink-soft" }, description) : null,
    content,
    closeLabel
      ? h("div", { class: "mt-4 flex justify-end" }, createButton({ label: closeLabel, variant: "ghost", size: "md", onClick: () => el.close() }))
      : null,
  );

  return {
    el,
    open(): void {
      if (!el.open) el.showModal();
    },
    close(): void {
      if (el.open) el.close();
    },
  };
}
```

**Step 12：`packages/ui/src/index.ts`**

```ts
export * from "./badge";
export * from "./button";
export * from "./cn";
export * from "./dialog";
export * from "./dom";
export * from "./glass-card";
export * from "./icon-button";
export * from "./icons";
export * from "./kbd";
export * from "./panel";
export * from "./progress";
export * from "./screen";
export * from "./slider";
export * from "./store";
export * from "./switch";
export * from "./tabs";
```

**Step 13：测试**

`packages/ui/tests/setup.ts`：

```ts
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll } from "bun:test";

/** 组件库测试需要 DOM：每个测试文件导入本模块，在 beforeAll 里注册 happy-dom。 */
beforeAll(() => {
  GlobalRegistrator.register();
});

afterAll(async () => {
  await GlobalRegistrator.unregister();
});
```

`packages/ui/tests/cn.test.ts`：

```ts
import { describe, expect, test } from "bun:test";
import { cn } from "../src/cn";

describe("cn", () => {
  test("忽略假值并拼接", () => {
    expect(cn("a", false && "b", null, undefined, "c")).toBe("a c");
  });
  test("同组后者覆盖前者", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
    expect(cn("rounded-lg", "rounded-3xl")).toBe("rounded-3xl");
  });
  test("自定义阴影名参与互斥", () => {
    expect(cn("shadow-cta", "shadow-none")).toBe("shadow-none");
  });
  test("不同组互不影响", () => {
    expect(cn("px-2", "py-4")).toBe("px-2 py-4");
  });
  test("条件类名", () => {
    expect(cn("btn", { "is-on": true, "is-off": false })).toBe("btn is-on");
  });
});
```

`packages/ui/tests/dom.test.ts`：

```ts
import "./setup";
import { describe, expect, test } from "bun:test";
import { clear, h, setText, svg } from "../src/dom";

describe("h", () => {
  test("创建元素、类名与子节点", () => {
    const el = h("div", { class: "a b" }, "文本", 1, null, false, h("span", null, "子"));
    expect(el.tagName).toBe("DIV");
    expect(el.className).toBe("a b");
    expect(el.childNodes.length).toBe(3);
    expect(el.textContent).toBe("文本1子");
  });

  test("布尔属性与假值", () => {
    const el = h("button", { type: "button", disabled: true, hidden: false, "aria-label": undefined });
    expect(el.getAttribute("type")).toBe("button");
    expect(el.hasAttribute("disabled")).toBe(true);
    expect(el.hasAttribute("hidden")).toBe(false);
    expect(el.hasAttribute("aria-label")).toBe(false);
  });

  test("dataset 与 style", () => {
    const el = h("div", { dataset: { slot: "card", open: false, tone: undefined }, style: { color: "red" } });
    expect(el.dataset.slot).toBe("card");
    expect(el.hasAttribute("data-open")).toBe(false);
    expect(el.hasAttribute("data-tone")).toBe(false);
    expect(el.style.color).toBe("red");
  });

  test("事件监听", () => {
    let count = 0;
    const el = h("button", { on: { click: () => { count++; } } });
    el.click();
    el.click();
    expect(count).toBe(2);
  });
});

describe("svg", () => {
  test("创建 SVG 命名空间元素", () => {
    const el = svg("svg", { viewBox: "0 0 24 24" }, svg("path", { d: "M0 0" }));
    expect(el.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(el.getAttribute("viewBox")).toBe("0 0 24 24");
    expect(el.firstElementChild?.tagName).toBe("path");
  });
});

describe("clear / setText", () => {
  test("clear 清空子节点但保留元素", () => {
    const el = h("div", null, h("span"), "x");
    clear(el);
    expect(el.childNodes.length).toBe(0);
  });

  test("setText 写入文本", () => {
    const el = h("p");
    setText(el, "你好");
    expect(el.textContent).toBe("你好");
  });
});
```

`packages/ui/tests/store.test.ts`：

```ts
import { describe, expect, test } from "bun:test";
import { createStore } from "../src/store";

interface State {
  count: number;
  label: string;
  nested: { on: boolean };
}

function make() {
  return createStore<State>({ count: 0, label: "a", nested: { on: false } });
}

describe("createStore", () => {
  test("watch 注册时立即用当前值调用一次", () => {
    const store = make();
    const seen: Array<[number, number]> = [];
    store.watch((s) => s.count, (value, previous) => seen.push([value, previous]));
    expect(seen).toEqual([[0, 0]]);
  });

  test("只有切片变化时才回调", () => {
    const store = make();
    const seen: number[] = [];
    store.watch((s) => s.count, (value) => seen.push(value));
    store.setState({ label: "b" });
    store.setState({ count: 1 });
    store.setState({ count: 1 });
    store.setState((s) => ({ count: s.count + 1 }));
    expect(seen).toEqual([0, 1, 2]);
  });

  test("按值比较而不是按引用", () => {
    const store = make();
    const seen: boolean[] = [];
    store.watch((s) => s.nested.on, (value) => seen.push(value));
    store.setState({ nested: { on: true } });
    store.setState({ nested: { on: true } });
    expect(seen).toEqual([false, true]);
  });

  test("取消订阅后不再回调", () => {
    const store = make();
    const seen: number[] = [];
    const stop = store.watch((s) => s.count, (value) => seen.push(value));
    stop();
    store.setState({ count: 5 });
    expect(seen).toEqual([0]);
  });

  test("getState 与 getInitialState", () => {
    const store = make();
    store.setState({ count: 3 });
    expect(store.getState().count).toBe(3);
    expect(store.getInitialState().count).toBe(0);
  });
});
```

`packages/ui/tests/components.test.ts`：

```ts
import "./setup";
import { describe, expect, test } from "bun:test";
import {
  createBadge,
  createButton,
  createDialog,
  createGlassCard,
  createIconButton,
  createKbd,
  createPanel,
  createPanelActions,
  createPanelKicker,
  createPanelTitle,
  createProgress,
  createScreen,
  createSlider,
  createSwitch,
  createTabs,
  icon,
} from "../src/index";

describe("Button", () => {
  test("默认是 primary 大号按钮", () => {
    const el = createButton({ label: "开始挥杆" });
    expect(el.tagName).toBe("BUTTON");
    expect(el.type).toBe("button");
    expect(el.textContent).toBe("开始挥杆");
    expect(el.dataset.slot).toBe("button");
    expect(el.dataset.variant).toBe("primary");
    expect(el.className).toContain("shadow-cta");
  });

  test("变体、尺寸与附加类名", () => {
    const ghost = createButton({ label: "x", variant: "ghost", size: "md", className: "w-full" });
    expect(ghost.dataset.variant).toBe("ghost");
    expect(ghost.className).toContain("w-full");
    expect(ghost.className).not.toContain("shadow-cta");
  });

  test("点击回调与禁用属性", () => {
    let clicks = 0;
    const el = createButton({ label: "x", onClick: () => { clicks++; } });
    el.click();
    expect(clicks).toBe(1);
    expect(createButton({ label: "x", disabled: true }).hasAttribute("disabled")).toBe(true);
  });
});

describe("IconButton", () => {
  test("图标、小字与无障碍名称", () => {
    const el = createIconButton({ icon: icon("pause"), label: "暂停" });
    expect(el.getAttribute("aria-label")).toBe("暂停");
    expect(el.querySelector("svg")).not.toBeNull();
    expect(el.querySelector("span")?.textContent).toBe("暂停");
    expect(el.className).toContain("glass");
  });
});

describe("Screen", () => {
  test("默认关闭：不可见、inert、aria-hidden", () => {
    const screen = createScreen({ titleId: "t" });
    expect(screen.el.dataset.open).toBe("false");
    expect(screen.el.getAttribute("aria-hidden")).toBe("true");
    expect(screen.el.className).toContain("invisible");
    expect(screen.el.inert).toBe(true);
  });

  test("打开与关闭切换状态", () => {
    const screen = createScreen({ titleId: "t", tone: "clear" });
    screen.setOpen(true);
    expect(screen.el.dataset.open).toBe("true");
    expect(screen.el.className).toContain("visible");
    expect(screen.el.className).toContain("opacity-100");
    expect(screen.el.hasAttribute("aria-hidden")).toBe(false);
    expect(screen.el.getAttribute("aria-modal")).toBe("true");
    expect(screen.el.inert).toBe(false);
    screen.setOpen(false);
    expect(screen.el.dataset.open).toBe("false");
    expect(screen.el.className).toContain("invisible");
    expect(screen.el.getAttribute("aria-hidden")).toBe("true");
  });

  test("打开时聚焦主按钮", () => {
    const button = createButton({ label: "确定" });
    const screen = createScreen({ titleId: "t" });
    screen.el.appendChild(button);
    screen.setPrimaryButton(button);
    screen.setOpen(true);
    expect(document.activeElement).toBe(button);
  });
});

describe("Panel", () => {
  test("面板与文字部件", () => {
    const panel = createPanel({
      children: [
        createPanelKicker("PAUSED"),
        createPanelTitle("pause-title", "已暂停"),
        createPanelActions(createButton({ label: "继续比赛" })),
      ],
    });
    expect(panel.dataset.slot).toBe("panel");
    expect(panel.className).toContain("rounded-3xl");
    expect(panel.querySelector("p")?.textContent).toBe("PAUSED");
    expect(panel.querySelector("h2")?.id).toBe("pause-title");
    expect(panel.querySelectorAll("button").length).toBe(1);
  });
});

describe("Progress", () => {
  test("设置进度并夹在 0..1", () => {
    const bar = createProgress({ label: "力度" });
    bar.set(0.7);
    expect(bar.el.getAttribute("aria-valuenow")).toBe("70");
    expect(bar.el.firstElementChild?.getAttribute("style")).toContain("scaleX(0.7)");
    bar.set(2);
    expect(bar.el.getAttribute("aria-valuenow")).toBe("100");
    bar.set(-1);
    expect(bar.el.getAttribute("aria-valuenow")).toBe("0");
  });
});

describe("Badge / Kbd / GlassCard", () => {
  test("徽标色调", () => {
    expect(createBadge("under", "小鸟").className).toContain("bg-sun");
    expect(createBadge("over", "+2").className).toContain("bg-flag/16");
    expect(createBadge("neutral", "标准杆").className).toContain("bg-ink/12");
  });

  test("按键与毛玻璃卡片", () => {
    expect(createKbd("Esc").tagName).toBe("KBD");
    const card = createGlassCard({ className: "p-4", children: ["内容"] });
    expect(card.className).toContain("glass");
    expect(card.className).toContain("p-4");
    expect(card.textContent).toBe("内容");
  });
});

describe("Switch", () => {
  test("点击切换并回调", () => {
    const seen: boolean[] = [];
    const item = createSwitch({ label: "音效", onChange: (value) => seen.push(value) });
    expect(item.el.getAttribute("aria-checked")).toBe("false");
    item.el.click();
    expect(item.el.getAttribute("aria-checked")).toBe("true");
    expect(item.el.dataset.state).toBe("checked");
    item.setChecked(false);
    expect(item.el.getAttribute("aria-checked")).toBe("false");
    expect(seen).toEqual([true]);
  });
});

describe("Slider", () => {
  test("范围输入与回调", () => {
    const seen: number[] = [];
    const slider = createSlider({ label: "音量", min: 0, max: 10, step: 1, value: 3, onInput: (value) => seen.push(value) });
    expect(slider.el.type).toBe("range");
    slider.el.value = "7";
    slider.el.dispatchEvent(new Event("input"));
    expect(seen).toEqual([7]);
    slider.setValue(2);
    expect(slider.el.value).toBe("2");
  });
});

describe("Tabs", () => {
  test("切换标签页", () => {
    const tabs = createTabs({
      items: [
        { value: "a", label: "甲", content: () => "A" },
        { value: "b", label: "乙", content: () => "B" },
      ],
    });
    const triggers = tabs.el.querySelectorAll('[role="tab"]');
    const panels = tabs.el.querySelectorAll('[role="tabpanel"]');
    expect(triggers.length).toBe(2);
    expect(panels[0]?.hasAttribute("hidden")).toBe(false);
    expect(panels[1]?.hasAttribute("hidden")).toBe(true);
    (triggers[1] as HTMLElement).click();
    expect(panels[0]?.hasAttribute("hidden")).toBe(true);
    expect(panels[1]?.hasAttribute("hidden")).toBe(false);
    expect(triggers[1]?.getAttribute("aria-selected")).toBe("true");
  });
});

describe("Dialog", () => {
  test("创建对话框节点", () => {
    const dialog = createDialog({ title: "设置", description: "说明", content: createButton({ label: "确定" }) });
    const heading = dialog.el.querySelector("h2");
    expect(dialog.el.tagName).toBe("DIALOG");
    expect(heading?.textContent).toBe("设置");
    expect(dialog.el.getAttribute("aria-labelledby")).toBe(heading?.id ?? "");
  });
});

describe("icon", () => {
  test("生成内联 SVG", () => {
    const el = icon("eye", "size-5");
    expect(el.tagName.toLowerCase()).toBe("svg");
    expect(el.getAttribute("aria-hidden")).toBe("true");
    expect(el.getAttribute("class")).toBe("size-5");
    expect(el.querySelectorAll("path").length).toBe(2);
  });
});
```

**Step 14：安装、格式化并验证**

```powershell
bun install
bun x biome check --write packages/ui tsconfig.base.json package.json .changeset
bun x tsc -p packages/ui
bun test packages/ui
bun run ci
```

预期：类型检查零错误；`packages/ui` 的 5 个测试文件全部通过；`bun run ci` 退出码 0（构建产物大小不变，组件库还没被游戏引用）。

若 `cn` 的「自定义阴影名参与互斥」用例失败，说明 `extendTailwindMerge` 的 `classGroups` 写法与当前版本不符：改用 `override` 代替 `extend`，或在报告里说明并删掉这条登记（同时删掉对应用例）。

**Step 15：提交**

```powershell
git add packages/ui tsconfig.base.json package.json .changeset
git commit -m "feat(ui): 新增原生组件库与 Tailwind 设计令牌"
```

---

### Task 2：游戏界面组件化重建

**Files**

- Rename: `apps/game/src/ui.ts` → `apps/game/src/ui/index.ts`（M1.5 之后若是 `ui.ts`；若已是别的路径，按实际调整）
- Create: `apps/game/src/ui/{types,store,hot,boot,dom,app}.ts`、`apps/game/src/ui/components/*.ts`
- Rewrite: `apps/game/index.html`、`apps/game/src/styles.css`、`apps/game/src/ui/index.ts`
- Modify: `apps/game/src/main.ts`（`UIManager.init()` 移进 try）、`apps/game/src/game.ts`（只改 `./ui` 导入路径）

**Step 1：移动文件**

```powershell
git mv apps/game/src/ui.ts apps/game/src/ui/index.ts
```

**Step 2：`apps/game/index.html`（整体重写）**

```html
<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover" />
<meta name="apple-mobile-web-app-capable" content="yes" />
<meta name="mobile-web-app-capable" content="yes" />
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
<meta name="theme-color" content="#7cc7ff" />
<meta name="format-detection" content="telephone=no" />
<title>晴空高尔夫 3D · 移动端高尔夫模拟</title>
<!--
  晴空高尔夫 3D —— 单文件移动端 3D 高尔夫游戏
  · 仅依赖 Three.js（npm 依赖，构建时打进产物），所有模型 / 材质 / 贴图 / 音效均由代码生成
  · 界面由 src/ui/ 下的原生组件在运行时创建，样式来自 src/styles.css（Tailwind CSS 4 与设计令牌）
  · 源码按模块拆分在 src/，Vite 构建产物是单个 dist/index.html
-->
<link rel="stylesheet" href="/src/styles.css" />
</head>
<body>
<canvas id="scene" tabindex="-1" aria-label="3D 高尔夫球场"></canvas>
<div id="ui-root"></div>

<!-- ================= 启动画面（静态 DOM，脚本加载前就能显示） ================= -->
<div id="boot" class="boot">
  <div>
    <p class="boot__title">晴空高尔夫</p>
    <div id="boot-bar" class="boot__bar"></div>
    <p id="boot-status" class="boot__status">正在加载 3D 引擎…</p>
    <div id="boot-error" class="boot__error" hidden></div>
    <button id="boot-retry" class="boot__retry" type="button" hidden>重新加载</button>
  </div>
</div>

<script type="module" src="/src/main.ts"></script>
</body>
</html>
```

**Step 3：`apps/game/src/styles.css`（整体重写）**

```css
@import "tailwindcss" source(none);
@source "../src";
@source "../../../packages/ui/src";
@import "@sunny-golf/ui/styles.css";

/* 矮横屏：高度不超过 480px 的横屏（手机横持） */
@custom-variant short-landscape (@media (orientation: landscape) and (max-height: 480px));

/* =========================================================
 * 基础与移动端防误触
 * ========================================================= */
@layer base {
  :root {
    --safe-t: env(safe-area-inset-top, 0px);
    --safe-r: env(safe-area-inset-right, 0px);
    --safe-b: env(safe-area-inset-bottom, 0px);
    --safe-l: env(safe-area-inset-left, 0px);
  }

  * { -webkit-tap-highlight-color: transparent; }

  html, body {
    margin: 0;
    height: 100%;
    overflow: hidden;
    background: var(--color-sky);
    overscroll-behavior: none;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    -webkit-touch-callout: none;
  }

  body {
    position: fixed;
    inset: 0;
    height: 100%;
    height: 100dvh;
    font-family: var(--font-sans);
    color: var(--color-ink);
  }

  [hidden] { display: none !important; }

  #scene {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100%;
    display: block;
    touch-action: none;
    outline: none;
  }
}

/* =========================================================
 * 安全区内边距
 * ========================================================= */
@utility pad-hud {
  padding: calc(10px + var(--safe-t)) calc(12px + var(--safe-r)) calc(12px + var(--safe-b)) calc(12px + var(--safe-l));
}

@utility pad-screen {
  padding: calc(16px + var(--safe-t)) calc(16px + var(--safe-r)) calc(16px + var(--safe-b)) calc(16px + var(--safe-l));
}

@media (orientation: landscape) and (max-height: 480px) {
  .pad-screen {
    padding-top: calc(8px + var(--safe-t));
    padding-bottom: calc(8px + var(--safe-b));
  }
}

/* =========================================================
 * 启动画面：静态 DOM 的样式，必须在脚本加载前生效，所以保留手写 CSS
 * ========================================================= */
.boot {
  position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 24px; text-align: center;
  background: linear-gradient(180deg, #5db4ff 0%, #bfe6ff 62%, #e9f8ff 100%);
  transition: opacity .5s ease, visibility 0s linear .5s;
}
.boot.is-done { opacity: 0; visibility: hidden; }
.boot__title {
  margin: 0 0 6px; font-size: clamp(34px, 11vw, 56px); font-weight: 900; letter-spacing: .06em; color: #fff;
  text-shadow: 0 2px 0 #c9ecff, 0 4px 0 #9ad6ff, 0 6px 0 #62b6f7;
}
.boot__status { margin: 14px 0 0; font-size: 14px; font-weight: 800; letter-spacing: .1em; color: #1c5a86; }
.boot__bar { width: 180px; height: 8px; margin: 18px auto 0; border-radius: 999px; background: rgba(255, 255, 255, .5); overflow: hidden; }
.boot__bar::after {
  content: ""; display: block; width: 40%; height: 100%; border-radius: inherit; background: var(--color-accent);
  animation: slide 1.1s ease-in-out infinite;
}
@keyframes slide { 0% { transform: translateX(-100%); } 100% { transform: translateX(260%); } }
.boot__error {
  margin: 16px auto 0; max-width: 340px; padding: 14px; border-radius: 16px; background: rgba(255, 255, 255, .7);
  font-size: 13.5px; font-weight: 700; line-height: 1.6; color: #8a2a1c;
}
.boot__retry {
  min-height: 52px; margin-top: 12px; padding: 12px 20px; border-radius: 18px; border: 1px solid var(--color-glass-line);
  background: rgba(255, 255, 255, .42); color: var(--color-ink); font-size: 17px; font-weight: 900; letter-spacing: .08em;
  cursor: pointer; transition: transform .1s ease, background .2s ease;
}
.boot__retry:active { transform: scale(.98); background: rgba(255, 255, 255, .62); }
```

若 Tailwind 报「找不到 `@sunny-golf/ui/styles.css`」，改成相对路径 `@import "../../../packages/ui/src/styles.css";` 并在报告里说明。

**Step 4：`apps/game/src/ui/types.ts`**

```ts
export type ScreenName = "start" | "pause" | "help" | "hole" | "summary";
export type ToastTone = "info" | "good" | "bad";
export type ViewMode = "follow" | "top";

/** 按钮回调：由 Game 提供 */
export interface UIHandlers {
  onStart(): void;
  onNext(): void;
  onRestart(): void;
  onResume(): void;
  onPause(): void;
  onHelp(): void;
  onHelpClose(): void;
  onToggleView(): void;
  onToggleSound(): void;
  onClub(id: string): void;
}

/** 单洞成绩面板的数据 */
export interface HolePanelData {
  index: number;
  name: string;
  par: number;
  strokes: number;
  title: string;
  total: number;
  isLast: boolean;
}

export interface SummaryRow {
  name: string;
  par: number;
  strokes: number;
  diff: number;
  tag: string;
}

/** 总结算面板的数据 */
export interface SummaryData {
  rows: SummaryRow[];
  total: number;
  parTotal: number;
  diff: number;
  bestText: string;
}

export interface ToastData {
  id: number;
  title: string;
  sub: string;
  tone: ToastTone;
  duration: number;
  /** 是否正在显示；隐藏时保留数据，退场过渡里文字不消失 */
  on: boolean;
}

/** 蓄力橡皮筋：起点 (sx, sy)、当前点 (cx, cy) 与力度 */
export interface AimOverlayData {
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  power: number;
}
```

**Step 5：`apps/game/src/ui/store.ts`**

```ts
import { CLUBS } from "@sunny-golf/core";
import { createStore, type Store } from "@sunny-golf/ui";
import type { HolePanelData, ScreenName, SummaryData, ToastData, UIHandlers, ViewMode } from "./types";

export interface ClubOption {
  id: string;
  name: string;
  code: string;
  hint: string;
}

/** 球杆按钮上的副标题：球杆数据里没有，放在界面层 */
const CLUB_HINTS: Record<string, string> = { driver: "远距", iron: "高抛", putter: "贴地" };

/** 低频界面状态：只在玩家操作或流程切换时变化 */
export interface UIState {
  handlers: UIHandlers | null;
  hudVisible: boolean;
  hole: { index: number; par: number };
  clubs: ClubOption[];
  clubId: string;
  clubEnabled: boolean;
  hint: { text: string; visible: boolean };
  viewMode: ViewMode;
  muted: boolean;
  screens: Record<ScreenName, boolean>;
  holePanel: HolePanelData | null;
  summary: SummaryData | null;
  toast: ToastData | null;
  flash: { id: number; color: string } | null;
  fade: boolean;
}

export type UIStore = Store<UIState>;

export function createUIStore(): UIStore {
  return createStore<UIState>({
    handlers: null,
    hudVisible: false,
    hole: { index: 1, par: 3 },
    clubs: CLUBS.map((club) => ({ id: club.id, name: club.name, code: club.code, hint: CLUB_HINTS[club.id] ?? "" })),
    clubId: CLUBS[0].id,
    clubEnabled: false,
    hint: { text: "上半屏拖动转视角 · 下半屏按住下拉蓄力", visible: false },
    viewMode: "follow",
    muted: false,
    screens: { start: false, pause: false, help: false, hole: false, summary: false },
    holePanel: null,
    summary: null,
    toast: null,
    flash: null,
    fade: false,
  });
}
```

**Step 6：`apps/game/src/ui/hot.ts`**

```ts
import type { AimOverlayData } from "./types";

/** 高频通道：每帧或每次拖动都会变的值。直接写 DOM，不进 store。 */
export interface HotState {
  /** 距洞距离（米）；-1 表示未知 */
  distance: number;
  strokes: number;
  total: number;
  /** 0..1 */
  power: number;
  aim: AimOverlayData | null;
}

export type HotChannel = keyof HotState;

export interface Hot {
  /** 注册接收器，并立即用最近一次的值调用一次。返回注销函数。 */
  bind<K extends HotChannel>(channel: K, apply: (value: HotState[K]) => void): () => void;
  publish<K extends HotChannel>(channel: K, value: HotState[K]): void;
  read<K extends HotChannel>(channel: K): HotState[K];
}

type Sink = (value: never) => void;

export function createHot(): Hot {
  const latest: HotState = { distance: -1, strokes: 0, total: 0, power: 0, aim: null };
  const sinks = new Map<HotChannel, Sink>();

  function bind<K extends HotChannel>(channel: K, apply: (value: HotState[K]) => void): () => void {
    const sink = apply as Sink;
    sinks.set(channel, sink);
    apply(latest[channel]);
    return () => {
      if (sinks.get(channel) === sink) sinks.delete(channel);
    };
  }

  function publish<K extends HotChannel>(channel: K, value: HotState[K]): void {
    latest[channel] = value;
    const sink = sinks.get(channel);
    if (sink) (sink as (value: HotState[K]) => void)(value);
  }

  function read<K extends HotChannel>(channel: K): HotState[K] {
    return latest[channel];
  }

  return { bind, publish, read };
}
```

**Step 7：`apps/game/src/ui/dom.ts`、`boot.ts`**

```ts
/** 按 id 取页面元素；缺少时直接抛错（静态标记在 index.html 里） */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error("缺少页面元素 #" + id);
  return el as T;
}
```

```ts
import { byId } from "./dom";

/** 启动画面：静态 DOM，在脚本加载前就能显示，所以不走组件，直接操作节点。 */
export function initBoot(): void {
  byId("boot-retry").addEventListener("click", () => window.location.reload());
}

export function setBootStatus(text: string): void {
  byId("boot-status").textContent = text;
}

export function bootDone(): void {
  byId("boot").classList.add("is-done");
}

export function bootError(message: string): void {
  byId("boot-bar").hidden = true;
  byId("boot-status").textContent = "加载失败";
  const error = byId("boot-error");
  error.hidden = false;
  error.textContent = message;
  byId("boot-retry").hidden = false;
}
```

**Step 8：HUD 组件**

`apps/game/src/ui/components/hud.ts`：

```ts
import { h } from "@sunny-golf/ui";
import type { Hot } from "../hot";
import type { UIStore } from "../store";
import { createClubBar } from "./club-bar";
import { createHintPill } from "./hint-pill";
import { createHoleCard } from "./hole-card";
import { createHudActions } from "./hud-actions";
import { createPowerCard } from "./power-card";

/** 游戏内 HUD：左上信息卡、右上操作按钮、底部提示 / 力度条 / 球杆 */
export function createHud(store: UIStore, hot: Hot): HTMLElement {
  const el = h(
    "div",
    {
      class: "pad-hud pointer-events-none fixed inset-0 z-10 flex flex-col justify-between opacity-0 transition-opacity duration-400 data-[on=true]:opacity-100",
      dataset: { slot: "hud", on: "false" },
    },
    h("header", { class: "flex items-start justify-between gap-2.5 max-[350px]:flex-wrap" }, createHoleCard(store, hot), createHudActions(store)),
    h(
      "footer",
      {
        class: "flex flex-col items-center gap-2 landscape:grid landscape:grid-cols-[auto_1fr_auto] landscape:items-end landscape:gap-3 landscape:[grid-template-areas:'club_hint_power']",
      },
      createHintPill(store),
      createPowerCard(hot),
      createClubBar(store),
    ),
  );
  store.watch(
    (s) => s.hudVisible,
    (on) => {
      el.dataset.on = on ? "true" : "false";
    },
  );
  return el;
}
```

`apps/game/src/ui/components/hole-card.ts`：

```ts
import { h } from "@sunny-golf/ui";
import type { Hot } from "../hot";
import type { UIStore } from "../store";

/** 数字变化时的小动画：重新加类名并强制回流，让动画从头播放 */
function bump(node: HTMLElement): void {
  node.classList.remove("animate-bump");
  void node.offsetWidth;
  node.classList.add("animate-bump");
}

function createStat(label: string, channel: "strokes" | "total" | "distance", hot: Hot): HTMLElement {
  const value = h(
    "b",
    {
      class: "text-[19px] leading-[1.15] font-extrabold tabular-nums short-landscape:text-[16px]",
      dataset: { stat: channel },
    },
    channel === "distance" ? "—" : "0",
  );
  let shown: number | null = null;
  hot.bind(channel, (next) => {
    const n = channel === "distance" ? Math.round(next) : next;
    if (shown === n) return;
    const first = shown === null;
    shown = n;
    if (channel === "distance") {
      value.textContent = n < 0 ? "—" : n + " m";
      return;
    }
    value.textContent = String(n);
    if (!first) bump(value);
  });
  return h("div", null, h("small", { class: "block text-[10.5px] font-bold text-ink-soft" }, label), value);
}

/** 左上角信息卡：洞号、标准杆、本洞 / 总计 / 距洞 */
export function createHoleCard(store: UIStore, hot: Hot): HTMLElement {
  const hole = h("span");
  const par = h("b", { class: "text-[14px] text-ink" });
  const el = h(
    "div",
    {
      class: "glass min-w-[150px] rounded-md px-[14px] pt-2.5 pb-[9px] short-landscape:px-3 short-landscape:pt-[7px] short-landscape:pb-1.5",
      dataset: { slot: "hole-card" },
    },
    h(
      "div",
      { class: "flex items-baseline gap-2 text-[17px] font-extrabold tracking-[.02em] whitespace-nowrap" },
      hole,
      h("span", { class: "text-[12px] font-bold text-ink-soft" }, "标准杆 ", par),
    ),
    h("div", { class: "mt-[5px] flex gap-[14px]" }, createStat("本洞", "strokes", hot), createStat("总计", "total", hot), createStat("距洞", "distance", hot)),
  );
  store.watch(
    (s) => s.hole,
    (info) => {
      hole.textContent = `第 ${info.index} 洞`;
      par.textContent = String(info.par);
    },
  );
  return el;
}
```

`apps/game/src/ui/components/hud-actions.ts`：

```ts
import { createIconButton, h, icon } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 右上角操作按钮：切换视角、音效开关、暂停 */
export function createHudActions(store: UIStore): HTMLElement {
  const view = createIconButton({
    icon: icon("eye"),
    label: "俯视",
    ariaLabel: "切换视角",
    onClick: () => store.getState().handlers?.onToggleView(),
  });
  const sound = createIconButton({
    icon: icon("volumeOn"),
    label: "音效",
    ariaLabel: "音效开关",
    onClick: () => store.getState().handlers?.onToggleSound(),
  });
  const pause = createIconButton({
    icon: icon("pause"),
    label: "暂停",
    ariaLabel: "暂停",
    onClick: () => store.getState().handlers?.onPause(),
  });
  const el = h("div", { class: "pointer-events-auto flex gap-[7px]", dataset: { slot: "hud-actions" } }, view, sound, pause);

  store.watch(
    (s) => s.viewMode,
    (mode) => {
      const label = view.querySelector("span");
      if (label) label.textContent = mode === "follow" ? "俯视" : "跟随";
    },
  );
  store.watch(
    (s) => s.muted,
    (muted) => {
      const previous = sound.firstElementChild;
      const next = icon(muted ? "volumeOff" : "volumeOn");
      if (previous) sound.replaceChild(next, previous);
      else sound.prepend(next);
      sound.setAttribute("aria-pressed", String(!muted));
    },
  );
  return el;
}
```

`apps/game/src/ui/components/hint-pill.ts`：

```ts
import { h, icon } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 操作提示胶囊 */
export function createHintPill(store: UIStore): HTMLElement {
  const text = h("span");
  const el = h(
    "div",
    {
      class:
        "glass max-w-full rounded-full px-[13px] py-1.5 text-[12.5px] font-bold whitespace-nowrap transition-[opacity,transform] duration-300 ease-out " +
        "landscape:[grid-area:hint] landscape:mb-1.5 landscape:justify-self-center data-[on=false]:translate-y-1.5 data-[on=false]:opacity-0 max-[350px]:text-[11.5px]",
      dataset: { slot: "hint", on: "false" },
    },
    icon("arrowDown", "mr-1 inline-block size-3.5 align-[-2px] stroke-[2.6] animate-nudge motion-reduce:animate-none"),
    text,
  );
  store.watch(
    (s) => s.hint,
    (hint) => {
      text.textContent = hint.text;
      el.dataset.on = hint.visible ? "true" : "false";
    },
  );
  return el;
}
```

`apps/game/src/ui/components/power-card.ts`：

```ts
import { createProgress, h } from "@sunny-golf/ui";
import type { Hot } from "../hot";

/** 力度条：拖动时每次移动都更新，走高频通道 */
export function createPowerCard(hot: Hot): HTMLElement {
  const bar = createProgress({ tone: "heat", label: "力度", className: "flex-1" });
  const value = h("span", { class: "min-w-[46px] text-right text-[15px] font-black tabular-nums" }, "0%");
  const el = h(
    "div",
    {
      class: "glass flex w-full max-w-[440px] items-center gap-2.5 rounded-md px-[14px] py-[9px] landscape:[grid-area:power] landscape:w-[min(300px,34vw)] landscape:max-w-none",
      dataset: { slot: "power-card" },
    },
    h("span", { class: "text-[12px] font-extrabold text-ink-soft" }, "力度"),
    bar.el,
    value,
  );

  let shown = -1;
  hot.bind("power", (power) => {
    const percent = Math.round(power * 100);
    if (percent === shown) return;
    shown = percent;
    bar.set(percent / 100);
    value.textContent = percent + "%";
  });
  return el;
}
```

`apps/game/src/ui/components/club-bar.ts`：

```ts
import { h } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 球杆选择 */
export function createClubBar(store: UIStore): HTMLElement {
  const buttons = new Map<string, HTMLButtonElement>();
  const el = h("div", {
    class: "glass pointer-events-auto flex gap-1.5 rounded-2xl p-1.5 landscape:[grid-area:club] landscape:flex-col",
    role: "radiogroup",
    "aria-label": "球杆选择",
    dataset: { slot: "club-bar" },
  });

  for (const club of store.getState().clubs) {
    const button = h(
      "button",
      {
        type: "button",
        role: "radio",
        class:
          "flex min-h-[54px] min-w-[92px] cursor-pointer flex-col items-center justify-center gap-px rounded-lg border-0 bg-transparent px-3 py-1.5 " +
          "transition-[background-color,color,transform,box-shadow] duration-200 outline-none hover:bg-white/25 active:scale-95 " +
          "focus-visible:ring-3 focus-visible:ring-white/80 disabled:cursor-default disabled:opacity-45 " +
          "short-landscape:min-h-[44px] short-landscape:min-w-[84px] short-landscape:px-2.5 short-landscape:py-1 max-[350px]:min-w-0 max-[350px]:flex-1",
        "aria-checked": "false",
        dataset: { slot: "club-button", club: club.id },
        on: { click: () => store.getState().handlers?.onClub(club.id) },
      },
      h("b", { class: "text-[15.5px] font-black tracking-[.06em] short-landscape:text-[14px]" }, club.name),
      h("small", { class: "text-[10.5px] font-bold whitespace-nowrap opacity-72" }, `${club.code} · ${club.hint}`),
    );
    buttons.set(club.id, button);
    el.appendChild(button);
  }

  store.watch(
    (s) => s.clubId,
    (clubId) => {
      for (const [id, button] of buttons) {
        const selected = id === clubId;
        button.setAttribute("aria-checked", String(selected));
        button.classList.toggle("bg-ink", selected);
        button.classList.toggle("text-cream", selected);
        button.classList.toggle("shadow-ink", selected);
      }
    },
  );
  store.watch(
    (s) => s.clubEnabled,
    (enabled) => {
      for (const button of buttons.values()) button.disabled = !enabled;
    },
  );
  return el;
}
```

**Step 9：提示、蓄力橡皮筋、闪光与转场**

`apps/game/src/ui/components/toast.ts`：

```ts
import { clear, h } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 屏幕中上方的事件提示 */
export function createToast(store: UIStore): HTMLElement {
  const body = h("div");
  const el = h(
    "div",
    {
      class:
        "pointer-events-none fixed top-[23%] left-1/2 z-[12] -translate-x-1/2 -translate-y-1/2 scale-70 text-center font-black whitespace-nowrap text-white " +
        "text-[clamp(28px,8vw,46px)] tracking-[.04em] text-shadow-toast opacity-0 transition-[opacity,transform] duration-500 ease-out " +
        "data-[on=true]:scale-100 data-[on=true]:opacity-100 data-[tone=good]:text-toast-good data-[tone=bad]:text-toast-bad",
      role: "status",
      "aria-live": "polite",
      dataset: { slot: "toast", on: "false", tone: "info" },
    },
    body,
  );

  let timer = 0;
  store.watch(
    (s) => s.toast,
    (toast) => {
      window.clearTimeout(timer);
      if (!toast) {
        el.dataset.on = "false";
        return;
      }
      clear(body);
      body.appendChild(document.createTextNode(toast.title));
      if (toast.sub) body.appendChild(h("small", { class: "mt-0.5 block text-[.4em] font-extrabold tracking-[.06em]" }, toast.sub));
      el.dataset.tone = toast.tone;
      el.dataset.on = toast.on ? "true" : "false";
      if (toast.on) {
        timer = window.setTimeout(() => {
          store.setState((s) => (s.toast && s.toast.id === toast.id ? { toast: { ...s.toast, on: false } } : s));
        }, toast.duration);
      }
    },
  );
  return el;
}
```

`apps/game/src/ui/components/aim-overlay.ts`：

```ts
import { svg } from "@sunny-golf/ui";
import type { Hot } from "../hot";

/** 蓄力橡皮筋：拖动时每次移动都更新，直接改属性 */
export function createAimOverlay(hot: Hot): SVGSVGElement {
  const shadow = svg("line", { class: "stroke-ink/28", stroke: "currentColor", "stroke-width": 7, "stroke-linecap": "round", x1: 0, y1: 0, x2: 0, y2: 0 });
  const band = svg("line", { class: "stroke-white", stroke: "currentColor", "stroke-width": 3.5, "stroke-linecap": "round", "stroke-dasharray": "2 9", x1: 0, y1: 0, x2: 0, y2: 0 });
  const anchor = svg("circle", { class: "fill-white/22 stroke-white", stroke: "currentColor", "stroke-width": 2.5, r: 13, cx: 0, cy: 0 });
  const knob = svg("circle", { class: "fill-white/40 stroke-white", stroke: "currentColor", "stroke-width": 3, r: 24, cx: 0, cy: 0 });
  const core = svg("circle", { class: "fill-sun transition-[fill] duration-100", r: 9, cx: 0, cy: 0 });
  const el = svg(
    "svg",
    {
      class: "pointer-events-none fixed inset-0 z-[11] h-full w-full opacity-0 transition-opacity duration-150 data-[on=true]:opacity-100",
      "aria-hidden": "true",
      dataset: { slot: "aim-overlay", on: "false" },
    },
    shadow,
    band,
    anchor,
    knob,
    core,
  );

  hot.bind("aim", (data) => {
    if (!data) {
      el.dataset.on = "false";
      return;
    }
    el.dataset.on = "true";
    const sx = String(data.sx);
    const sy = String(data.sy);
    const cx = String(data.cx);
    const cy = String(data.cy);
    shadow.setAttribute("x1", sx);
    shadow.setAttribute("y1", sy);
    shadow.setAttribute("x2", cx);
    shadow.setAttribute("y2", cy);
    band.setAttribute("x1", sx);
    band.setAttribute("y1", sy);
    band.setAttribute("x2", cx);
    band.setAttribute("y2", cy);
    anchor.setAttribute("cx", sx);
    anchor.setAttribute("cy", sy);
    knob.setAttribute("cx", cx);
    knob.setAttribute("cy", cy);
    core.setAttribute("cx", cx);
    core.setAttribute("cy", cy);
    // 力度越大，中心颜色越"热"
    core.style.fill = data.power > 0.75 ? "var(--color-flag)" : data.power > 0.4 ? "var(--color-heat-3)" : "var(--color-sun)";
  });
  return el;
}
```

`apps/game/src/ui/components/flash-fade.ts`：

```ts
import { h } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 全屏闪光：重新加类名并强制回流，让动画从头播放 */
export function createFlash(store: UIStore): HTMLElement {
  const el = h("div", { class: "pointer-events-none fixed inset-0 z-[13] opacity-0", "aria-hidden": "true", dataset: { slot: "flash" } });
  store.watch(
    (s) => s.flash,
    (flash) => {
      if (!flash) return;
      el.style.background = flash.color;
      el.classList.remove("animate-flash");
      void el.offsetWidth;
      el.classList.add("animate-flash");
    },
  );
  return el;
}

/** 切洞转场 */
export function createFade(store: UIStore): HTMLElement {
  const el = h("div", {
    class: "pointer-events-none fixed inset-0 z-40 bg-fade opacity-0 transition-opacity duration-200 data-[on=true]:opacity-100",
    "aria-hidden": "true",
    dataset: { slot: "fade", on: "false" },
  });
  store.watch(
    (s) => s.fade,
    (on) => {
      el.dataset.on = on ? "true" : "false";
    },
  );
  return el;
}
```

**Step 10：五个面板**

`apps/game/src/ui/components/start-screen.ts`：

```ts
import { createButton, createGlassCard, createScreen, h } from "@sunny-golf/ui";
import type { UIStore } from "../store";

const STEPS: ReadonlyArray<readonly [string, string]> = [
  ["瞄准", "在上半屏左右拖动，转动视角对准球洞"],
  ["蓄力", "在下半屏按住并向后拉，拉得越长力度越大"],
  ["击球", "松手挥杆；拉回起点可取消"],
];

/** 开始界面 */
export function createStartScreen(store: UIStore): HTMLElement {
  const start = createButton({ label: "开始挥杆", className: "w-full", onClick: () => store.getState().handlers?.onStart() });
  const screen = createScreen({ tone: "clear", titleId: "start-title" });
  screen.setPrimaryButton(start);
  screen.el.appendChild(
    h(
      "div",
      {
        class: "w-full max-w-[440px] text-center landscape:grid landscape:max-w-[760px] landscape:grid-cols-[auto_minmax(0,1fr)] landscape:items-center landscape:gap-x-7 landscape:text-left",
      },
      h(
        "div",
        { class: "landscape:text-left" },
        h("p", { class: "mb-1.5 text-[12px] font-extrabold tracking-[.32em] text-white text-shadow-soft" }, "SUNNY GOLF · 3D"),
        h(
          "h1",
          {
            id: "start-title",
            class: "text-[clamp(40px,13vw,68px)] leading-[1.1] font-black tracking-[.06em] text-white text-shadow-title landscape:text-[clamp(30px,6.2vw,56px)] landscape:whitespace-nowrap",
          },
          "晴空高尔夫",
        ),
        h(
          "p",
          { class: "mt-2.5 mb-5 text-[14px] font-extrabold tracking-[.12em] text-white text-shadow-soft landscape:mt-1.5 landscape:mb-0 landscape:whitespace-nowrap" },
          "三洞巡回 · 触控挥杆 · 真实弹道",
        ),
      ),
      createGlassCard({
        className: "rounded-3xl px-[18px] py-[18px] text-left",
        children: [
          h(
            "ol",
            { class: "m-0 mb-4 grid list-none gap-[9px] p-0 short-landscape:mb-2.5 short-landscape:gap-[5px]" },
            ...STEPS.map(([title, text]) =>
              h(
                "li",
                { class: "grid grid-cols-[44px_1fr] items-center gap-2.5 text-[14px] leading-[1.4] font-bold" },
                h("b", { class: "grid h-8 place-items-center rounded-sm bg-ink text-[13px] font-black tracking-[.06em] text-cream" }, title),
                h("span", null, text),
              ),
            ),
          ),
          start,
        ],
      }),
    ),
  );
  store.watch(
    (s) => s.screens.start,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
```

`apps/game/src/ui/components/pause-screen.ts`：

```ts
import { createButton, createPanel, createPanelActions, createPanelKicker, createPanelTitle, createScreen } from "@sunny-golf/ui";
import type { UIStore } from "../store";

/** 暂停面板 */
export function createPauseScreen(store: UIStore): HTMLElement {
  const resume = createButton({ label: "继续比赛", onClick: () => store.getState().handlers?.onResume() });
  const screen = createScreen({ titleId: "pause-title" });
  screen.setPrimaryButton(resume);
  screen.el.appendChild(
    createPanel({
      children: [
        createPanelKicker("PAUSED"),
        createPanelTitle("pause-title", "已暂停"),
        createPanelActions(
          resume,
          createButton({ label: "玩法说明", variant: "ghost", onClick: () => store.getState().handlers?.onHelp() }),
          createButton({ label: "重新开始", variant: "ghost", onClick: () => store.getState().handlers?.onRestart() }),
        ),
      ],
    }),
  );
  store.watch(
    (s) => s.screens.pause,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
```

`apps/game/src/ui/components/help-screen.ts`：

```ts
import { createButton, createKbd, createPanel, createPanelActions, createPanelKicker, createPanelTitle, createScreen, h } from "@sunny-golf/ui";
import type { UIStore } from "../store";

const ITEMS: ReadonlyArray<readonly [string, string]> = [
  ["视角", "在上半屏拖动可转动视角，瞄准线会跟着转；右上角可切换「俯视 / 跟随」。"],
  ["击球", "在下半屏按住并向后拉：拉的方向决定击球方向（反向），拉的长度决定力度。松手击球，拉回起点取消。虚线会实时预览弹道与落点。"],
  ["球杆", "木杆打得远、铁杆弧度高、推杆贴地滚。果岭上推杆时，预览线就是滚动路线。"],
  ["规则", "落水或出界罚 1 杆并回到上一杆位置；沙坑、长草会拖慢球速。每洞最多 10 杆。"],
];

/** 玩法说明面板 */
export function createHelpScreen(store: UIStore): HTMLElement {
  const close = createButton({ label: "知道了", onClick: () => store.getState().handlers?.onHelpClose() });
  const screen = createScreen({ titleId: "help-title" });
  screen.setPrimaryButton(close);
  screen.el.appendChild(
    createPanel({
      children: [
        createPanelKicker("HOW TO PLAY"),
        createPanelTitle("help-title", "玩法说明"),
        h(
          "ul",
          { class: "m-0 grid list-none gap-2.5 p-0" },
          ...ITEMS.map(([title, text]) =>
            h(
              "li",
              { class: "grid grid-cols-[52px_1fr] gap-2.5 text-[14px] leading-[1.55] font-semibold" },
              h("b", { class: "font-black" }, title),
              h("span", null, text),
            ),
          ),
        ),
        h(
          "p",
          { class: "mt-[14px] rounded-md bg-white/42 px-3 py-2.5 text-[12.5px] leading-[1.7] font-bold text-ink-soft" },
          "桌面端：",
          createKbd("←"),
          " ",
          createKbd("→"),
          " 转动视角 · ",
          createKbd("1"),
          " ",
          createKbd("2"),
          " ",
          createKbd("3"),
          " 换杆 · ",
          createKbd("V"),
          " 切换视角 · ",
          createKbd("M"),
          " 静音 · ",
          createKbd("Esc"),
          " 暂停",
        ),
        createPanelActions(close),
      ],
    }),
  );
  store.watch(
    (s) => s.screens.help,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
```

`apps/game/src/ui/components/hole-screen.ts`：

```ts
import { createButton, createPanel, createPanelActions, createPanelKicker, createPanelTitle, createScreen, h } from "@sunny-golf/ui";
import type { UIStore } from "../store";
import type { HolePanelData } from "../types";

const EMPTY: HolePanelData = { index: 1, name: "", par: 3, strokes: 0, title: "", total: 0, isLast: false };

function createScoreCell(label: string, stat: string): { el: HTMLElement; value: HTMLElement } {
  const value = h("b", { class: "text-[26px] leading-[1.2] font-black tabular-nums", dataset: { stat } }, "0");
  const el = h(
    "div",
    { class: "rounded-md bg-white/46 px-2 py-2.5 text-center" },
    h("small", { class: "block text-[11px] font-extrabold text-ink-soft" }, label),
    value,
  );
  return { el, value };
}

/** 单洞成绩面板 */
export function createHoleScreen(store: UIStore): HTMLElement {
  const kicker = createPanelKicker("");
  const title = createPanelTitle("hole-title", "");
  const strokes = createScoreCell("本洞杆数", "strokes");
  const par = createScoreCell("标准杆", "par");
  const total = createScoreCell("累计", "total");
  const next = createButton({ label: "下一洞", onClick: () => store.getState().handlers?.onNext() });
  const screen = createScreen({ titleId: "hole-title" });
  screen.setPrimaryButton(next);
  screen.el.appendChild(
    createPanel({
      children: [kicker, title, h("div", { class: "grid grid-cols-3 gap-2" }, strokes.el, par.el, total.el), createPanelActions(next)],
    }),
  );

  store.watch(
    (s) => s.holePanel,
    (data) => {
      const d = data ?? EMPTY;
      kicker.textContent = `第 ${d.index} 洞 · ${d.name} · 标准杆 ${d.par}`;
      title.textContent = d.title;
      strokes.value.textContent = String(d.strokes);
      par.value.textContent = String(d.par);
      total.value.textContent = String(d.total);
      next.textContent = d.isLast ? "查看总成绩" : "下一洞";
    },
  );
  store.watch(
    (s) => s.screens.hole,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
```

`apps/game/src/ui/components/summary-screen.ts`：

```ts
import { formatRelative } from "@sunny-golf/core";
import { clear, createBadge, createButton, createPanel, createPanelActions, createPanelKicker, createPanelText, createPanelTitle, createScreen, h } from "@sunny-golf/ui";
import type { UIStore } from "../store";
import type { SummaryData } from "../types";

const EMPTY: SummaryData = { rows: [], total: 0, parTotal: 0, diff: 0, bestText: "" };

const cell = "border-b border-ink/10 px-1 py-2 tabular-nums short-landscape:py-[5px]";
const head = "border-b-[1.5px] border-ink/18 px-1 py-1.5 text-left text-[11px] font-extrabold tracking-[.08em] text-ink-soft";
const totalCell = "px-1 py-2 tabular-nums";

function toneOf(diff: number): "under" | "over" | "neutral" {
  return diff < 0 ? "under" : diff > 0 ? "over" : "neutral";
}

function createRow(label: string, par: string, strokes: string, tag: string, diff: number, total: boolean): HTMLTableRowElement {
  const td = total ? totalCell : cell;
  return h(
    "tr",
    { class: total ? "text-[16px] font-black" : "" },
    h("td", { class: td }, label),
    h("td", { class: td }, par),
    h("td", { class: td }, strokes),
    h("td", { class: `${td} text-right` }, createBadge(toneOf(diff), tag)),
  );
}

/** 总结算面板 */
export function createSummaryScreen(store: UIStore): HTMLElement {
  const title = createPanelTitle("summary-title", "");
  const relation = createPanelText("");
  const body = h("tbody");
  const best = h("p", { class: "mt-2.5 text-[12.5px] font-extrabold text-ink-soft short-landscape:mt-1.5" });
  const restart = createButton({ label: "重新开始", onClick: () => store.getState().handlers?.onRestart() });
  const screen = createScreen({ titleId: "summary-title" });
  screen.setPrimaryButton(restart);
  screen.el.appendChild(
    createPanel({
      children: [
        createPanelKicker("三洞巡回赛 · 完赛"),
        title,
        relation,
        h(
          "table",
          { class: "w-full border-collapse text-[14.5px] font-bold short-landscape:text-[13.5px]" },
          h(
            "thead",
            null,
            h(
              "tr",
              null,
              h("th", { class: head }, "球洞"),
              h("th", { class: head }, "标准杆"),
              h("th", { class: head }, "杆数"),
              h("th", { class: `${head} text-right` }, "成绩"),
            ),
          ),
          body,
        ),
        best,
        createPanelActions(restart),
      ],
    }),
  );

  store.watch(
    (s) => s.summary,
    (data) => {
      const d = data ?? EMPTY;
      title.textContent = `总杆数 ${d.total}`;
      relation.textContent =
        d.diff === 0 ? "平标准杆，稳扎稳打！" : d.diff < 0 ? `低于标准杆 ${-d.diff} 杆，漂亮！` : `高于标准杆 ${d.diff} 杆，再接再厉！`;
      clear(body);
      d.rows.forEach((row, index) => {
        body.appendChild(createRow(`第 ${index + 1} 洞 ${row.name}`, String(row.par), String(row.strokes), row.tag, row.diff, false));
      });
      body.appendChild(createRow("合计", String(d.parTotal), String(d.total), formatRelative(d.diff), d.diff, true));
      best.textContent = d.bestText;
    },
  );
  store.watch(
    (s) => s.screens.summary,
    (open) => screen.setOpen(open),
  );
  return screen.el;
}
```

**Step 11：`apps/game/src/ui/app.ts`**

```ts
import type { Hot } from "./hot";
import type { UIStore } from "./store";
import { createAimOverlay } from "./components/aim-overlay";
import { createClubBar } from "./components/club-bar";
import { createFade, createFlash } from "./components/flash-fade";
import { createHelpScreen } from "./components/help-screen";
import { createHintPill } from "./components/hint-pill";
import { createHoleCard } from "./components/hole-card";
import { createHoleScreen } from "./components/hole-screen";
import { createHud } from "./components/hud";
import { createHudActions } from "./components/hud-actions";
import { createPauseScreen } from "./components/pause-screen";
import { createPowerCard } from "./components/power-card";
import { createStartScreen } from "./components/start-screen";
import { createSummaryScreen } from "./components/summary-screen";
import { createToast } from "./components/toast";

/** 组装全部界面节点。顺序决定叠放顺序：HUD → 提示 → 橡皮筋 → 闪光 → 转场 → 五个面板。 */
export function createApp(root: HTMLElement, store: UIStore, hot: Hot): void {
  root.append(
    createHud(store, hot),
    createToast(store),
    createAimOverlay(hot),
    createFlash(store),
    createFade(store),
    createStartScreen(store),
    createPauseScreen(store),
    createHelpScreen(store),
    createHoleScreen(store),
    createSummaryScreen(store),
  );
}
```

**Step 12：`apps/game/src/ui/index.ts`（git mv 后整体重写）**

```ts
import { clamp } from "@sunny-golf/core";
import { createApp } from "./app";
import { bootDone, bootError, initBoot, setBootStatus } from "./boot";
import { byId } from "./dom";
import { createHot } from "./hot";
import { createUIStore } from "./store";
import type { AimOverlayData, HolePanelData, ScreenName, SummaryData, ToastTone, UIHandlers, ViewMode } from "./types";

export { byId } from "./dom";
export type * from "./types";

/* =========================================================
 * UIManager —— HUD 与面板
 *     对外接口与 1.0 完全一致：Game 只调用这里，不关心界面怎么实现。
 *     低频状态（面板、球杆、提示、成绩）写进 store，由组件订阅；
 *     高频数值（距离、力度、蓄力橡皮筋、杆数）走 hot 通道，直接写节点。
 * ========================================================= */
export const UIManager = (() => {
  const store = createUIStore();
  const hot = createHot();
  let mounted = false;
  let toastSeq = 0;
  let flashSeq = 0;

  function init() {
    if (mounted) return;
    mounted = true;
    initBoot();
    createApp(byId("ui-root"), store, hot);
  }

  function bind(handlers: UIHandlers) {
    store.setState({ handlers });
  }

  /* ---------- HUD ---------- */
  function setHudVisible(visible: boolean) {
    store.setState({ hudVisible: visible });
  }

  function setHoleInfo(index: number, par: number) {
    store.setState({ hole: { index, par } });
  }

  function setStrokes(strokes: number, total: number) {
    hot.publish("strokes", strokes);
    hot.publish("total", total);
  }

  function setDistance(meters: number) {
    hot.publish("distance", meters);
  }

  function setClub(clubId: string) {
    store.setState({ clubId });
  }

  /** 球杆按钮是否可点（球在运动时锁定） */
  function setClubEnabled(enabled: boolean) {
    store.setState({ clubEnabled: enabled });
  }

  function setPower(power: number) {
    hot.publish("power", clamp(power, 0, 1));
  }

  function setHint(text: string, visible: boolean) {
    store.setState((s) => ({ hint: { text: text || s.hint.text, visible } }));
  }

  /** 屏幕中上方的事件提示 */
  function toast(title: string, sub = "", tone: ToastTone = "info", duration = 2200) {
    store.setState({ toast: { id: ++toastSeq, title, sub, tone, duration, on: true } });
  }

  function hideToast() {
    store.setState((s) => (s.toast ? { toast: { ...s.toast, on: false } } : s));
  }

  /** 全屏闪光 */
  function flash(color: string) {
    store.setState({ flash: { id: ++flashSeq, color } });
  }

  function fade(on: boolean) {
    store.setState({ fade: on });
  }

  /** 蓄力橡皮筋；传 null 隐藏 */
  function setAimOverlay(data: AimOverlayData | null) {
    hot.publish("aim", data);
  }

  function setViewMode(mode: ViewMode) {
    store.setState({ viewMode: mode });
  }

  function setMuted(muted: boolean) {
    store.setState({ muted });
  }

  /* ---------- 面板 ---------- */
  function setScreen(name: ScreenName, open: boolean) {
    store.setState((s) => ({ screens: { ...s.screens, [name]: open } }));
  }

  /** 单洞成绩面板 */
  function showHolePanel(d: HolePanelData) {
    store.setState((s) => ({ holePanel: d, screens: { ...s.screens, hole: true } }));
  }

  /** 总结算面板 */
  function showSummary(d: SummaryData) {
    store.setState((s) => ({ summary: d, screens: { ...s.screens, summary: true } }));
  }

  return {
    init,
    bind,
    setHudVisible,
    setHoleInfo,
    setStrokes,
    setDistance,
    setClub,
    setClubEnabled,
    setPower,
    setHint,
    toast,
    hideToast,
    flash,
    fade,
    setAimOverlay,
    setViewMode,
    setMuted,
    setScreen,
    showHolePanel,
    showSummary,
    setBootStatus,
    bootDone,
    bootError,
  };
})();
```

`app.ts` 里没用到 `createClubBar`、`createHoleCard`、`createHudActions`、`createHintPill`、`createPowerCard`（它们由 `hud.ts` 组装），不要在 `app.ts` 里导入它们；上面这份 `app.ts` 只导入实际用到的十个。

**Step 13：改 `main.ts` 与 `game.ts`**

- `apps/game/package.json`：dependencies 增加 `"@sunny-golf/ui": "workspace:*"`（Vite 与 tsc 都靠它解析组件库；漏掉会在构建时报「找不到包」）。
- `main.ts`：把 `UIManager.init();` 移进 `try {` 块的第一行（这样界面初始化失败也能显示在启动画面上），其余不变。
- `game.ts`：现有的 `import { byId, UIManager } from "./ui";` 不用改——`ui/index.ts` 会继续导出 `byId`；只有类型检查报找不到模块时，才确认导入路径是 `"./ui"` 而不是 `"./ui.js"`。
- 用内容检索确认：没有残留的 `from "./ui.js"`。
- 若类型检查报 `CameraController.toggleMode()` 的返回类型是 `string`、不能传给 `setViewMode(mode: ViewMode)`，在 `camera.ts` 里把返回类型收窄成 `"follow" | "top"`（不改逻辑）。

**Step 14：格式化并验证**

```powershell
bun install
bun x biome check --write apps/game
bun x tsc -p packages/ui
bun x tsc -p apps/game
bun run build
bun run test:smoke
bun run test:parity
bun run ci
```

预期：类型检查零错误；`smoke ok`；`parity ok`；`bun run ci` 退出码 0。产物核对同 Task 0 Step 7（`script_src=0`、`link_href=0`、`script_open=1`、`script_close=1`、`style=1`；`bytes` 不超过 605,000——基线 572,466，新增组件库与 Tailwind 样式、移除手写 CSS 与旧界面代码之后的合理上限，只用来发现体积异常）。

**Step 15：提交**

```powershell
git add -A apps/game
git commit -m "refactor(ui): HUD 与面板改为原生组件，样式迁移到 Tailwind 设计令牌"
```

---

### Task 3：界面自动化测试

**Files**

- Rewrite: `apps/game/tests/smoke.ts`（在现有冒烟流程上加界面断言）
- Create: `apps/game/tests/ui-layout.ts`
- Modify: `apps/game/package.json`、根 `package.json`、`.gitignore`

**Step 1：`apps/game/tests/smoke.ts`（整体重写，保留原有的击球流程）**

```ts
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

// window.SunnyGolf 的类型由 src/main.ts 的 declare global（SunnyGolfGlobal）提供，这里不要重复声明，
// 否则 TypeScript 会报「Subsequent property declarations must have the same type」。

const file = pathToFileURL(join(import.meta.dir, "..", "dist", "index.html")).href;
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 768 }, hasTouch: true });
const problems: string[] = [];
// Chromium 的 GPU 进程会把驱动层性能提示转发到页面控制台（如 "GL Driver Message ... GPU stall"），
// 旧版本同样会出现，且与页面代码无关，这里只保留应用自身抛出的错误与告警。
const isBrowserNoise = (text: string) => /GL Driver Message|\[\.WebGL-/.test(text);
page.on("console", (m) => {
  if (m.type() !== "error" && m.type() !== "warning") return;
  if (isBrowserNoise(m.text())) return;
  problems.push(m.type() + ": " + m.text());
});
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));

function expect(condition: boolean, message: string): void {
  if (!condition) problems.push("断言失败: " + message);
}

await page.goto(file);
await page.waitForFunction(
  () => {
    const G = window.SunnyGolf;
    return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
  },
  null,
  { timeout: 30000 },
);

/* ---------- 开始界面 ---------- */
const start = await page.evaluate(() => {
  const open = document.querySelector('[data-slot="screen"][data-open="true"]');
  return {
    title: open?.querySelector("h1")?.textContent ?? null,
    steps: open?.querySelectorAll("ol li").length ?? 0,
    button: open?.querySelector('[data-slot="button"]')?.textContent ?? null,
    hudOn: document.querySelector('[data-slot="hud"]')?.getAttribute("data-on") ?? null,
  };
});
expect(start.title === "晴空高尔夫", "开始界面标题 " + JSON.stringify(start));
expect(start.steps === 3, "玩法步骤应为 3 条");
expect(start.button === "开始挥杆", "开始按钮文案");
expect(start.hudOn === "false", "开始界面时 HUD 应隐藏");

await page.getByRole("button", { name: "开始挥杆" }).click();
await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, { timeout: 15000 });

/* ---------- HUD ---------- */
const hud = await page.evaluate(() => {
  const q = (sel: string) => document.querySelector(sel);
  const checked = document.querySelectorAll('[data-slot="club-button"][aria-checked="true"]');
  return {
    hudOn: q('[data-slot="hud"]')?.getAttribute("data-on") ?? null,
    hole: q('[data-slot="hole-card"] span')?.textContent ?? null,
    clubs: document.querySelectorAll('[data-slot="club-button"]').length,
    checked: checked.length,
    toast: q('[data-slot="toast"]')?.textContent ?? null,
    toastOn: q('[data-slot="toast"]')?.getAttribute("data-on") ?? null,
    hintOn: q('[data-slot="hint"]')?.getAttribute("data-on") ?? null,
  };
});
expect(hud.hudOn === "true", "开局后 HUD 应显示");
expect(hud.hole === "第 1 洞", "洞号应为「第 1 洞」，实际 " + hud.hole);
expect(hud.clubs === 3, "球杆按钮应为 3 个");
expect(hud.checked === 1, "应只有一个选中的球杆");
expect(hud.toastOn === "true" && (hud.toast ?? "").includes("第 1 洞"), "开局提示 " + hud.toast);
expect(hud.hintOn === "true", "操作提示应显示");

await page.getByRole("radio", { name: /推杆/ }).click();
expect((await page.evaluate(() => window.SunnyGolf.Game.getSnapshot().club)) === "putter", "点推杆后应切到推杆");
await page.getByRole("radio", { name: /木杆/ }).click();
expect((await page.evaluate(() => window.SunnyGolf.Game.getSnapshot().club)) === "driver", "点木杆后应切回木杆");

/* ---------- 击球：合成触摸事件完成一次下拉蓄力 ---------- */
const shot = await page.evaluate(async () => {
  const G = window.SunnyGolf;
  const canvas = document.getElementById("scene");
  if (!canvas) throw new Error("缺少 #scene");
  const mk = (x: number, y: number) => new Touch({ identifier: 1, target: canvas, clientX: x, clientY: y });
  const fire = (type: string, pts: Array<[number, number]>) =>
    canvas.dispatchEvent(
      new TouchEvent(type, {
        cancelable: true,
        bubbles: true,
        touches: pts.map((p) => mk(p[0], p[1])),
        targetTouches: pts.map((p) => mk(p[0], p[1])),
        changedTouches: pts.map((p) => mk(p[0], p[1])),
      }),
    );
  const sx = innerWidth / 2;
  const sy = innerHeight * 0.5;
  const L = G.InputController.maxPullPx() * 0.7;
  fire("touchstart", [[sx, sy]]);
  fire("touchmove", [[sx, sy + L]]);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const fill = document.querySelector<HTMLElement>('[data-slot="progress"] > div');
  const value = document.querySelector('[data-slot="power-card"] span:last-child');
  const during = {
    power: G.Game.getSnapshot().power,
    fillTransform: fill?.style.transform ?? "",
    valueText: value?.textContent ?? "",
    aimOn: document.querySelector('[data-slot="aim-overlay"]')?.getAttribute("data-on") ?? null,
  };
  fire("touchend", [[sx, sy + L]]);
  const clubButton = document.querySelector<HTMLButtonElement>('[data-slot="club-button"]');
  return { ...during, state: G.Game.getSnapshot().state, clubLocked: clubButton?.disabled ?? false };
});
expect(shot.power > 0.6 && shot.state !== "aiming", "击球未生效 " + JSON.stringify(shot));
const fillScale = Number((shot.fillTransform.match(/scaleX\(([\d.]+)\)/) ?? [])[1]);
expect(Math.abs(fillScale - 0.7) < 0.005, "力度条应跟随拖动 " + shot.fillTransform);
expect(shot.valueText === "70%", "力度数值应为 70%，实际 " + shot.valueText);
expect(shot.aimOn === "true", "蓄力时应显示橡皮筋");
expect(shot.clubLocked, "球运动时球杆应锁定");

await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, { timeout: 60000 });
const after = await page.evaluate(() => ({
  strokes: window.SunnyGolf.Game.getSnapshot().strokes,
  hudStrokes: document.querySelector('[data-stat="strokes"]')?.textContent ?? null,
  distance: document.querySelector('[data-stat="distance"]')?.textContent ?? null,
  aimOn: document.querySelector('[data-slot="aim-overlay"]')?.getAttribute("data-on") ?? null,
}));
expect(after.strokes === 1, "杆数应为 1，实际 " + after.strokes);
expect(after.hudStrokes === "1", "HUD 本洞杆数应为 1，实际 " + after.hudStrokes);
expect(/^\d+ m$/.test(after.distance ?? ""), "HUD 距洞应显示「N m」，实际 " + after.distance);
expect(after.aimOn === "false", "停球后橡皮筋应隐藏");

/* ---------- 暂停与玩法说明 ---------- */
const openTitles = () =>
  page.evaluate(() => Array.from(document.querySelectorAll('[data-slot="screen"][data-open="true"] h2')).map((n) => n.textContent));
await page.getByRole("button", { name: "暂停" }).click();
await page.waitForSelector('[data-slot="screen"][data-open="true"] [data-slot="panel"]');
expect((await openTitles()).join(",") === "已暂停", "暂停面板应打开");
await page.getByRole("button", { name: "玩法说明" }).click();
expect((await openTitles()).join(",") === "已暂停,玩法说明", "玩法说明应叠在暂停面板上");
await page.getByRole("button", { name: "知道了" }).click();
expect((await openTitles()).join(",") === "已暂停", "关闭玩法说明后应只剩暂停面板");
await page.getByRole("button", { name: "继续比赛" }).click();
expect((await openTitles()).length === 0, "继续比赛后不应有打开的面板");

/* ---------- 单洞成绩与总结算（直接调用 UIManager，避免依赖对局流程） ---------- */
await page.evaluate(() =>
  window.SunnyGolf.UIManager.showHolePanel({ index: 1, name: "晨露湾", par: 3, strokes: 2, title: "小鸟球", total: 2, isLast: false }),
);
const holePanel = await page.evaluate(() => {
  const open = document.querySelector('[data-slot="screen"][data-open="true"]');
  return {
    title: open?.querySelector("h2")?.textContent ?? null,
    kicker: open?.querySelector("p")?.textContent ?? null,
    strokes: open?.querySelector('[data-stat="strokes"]')?.textContent ?? null,
    button: open?.querySelector('[data-slot="button"]')?.textContent ?? null,
  };
});
expect(holePanel.title === "小鸟球", "单洞面板标题 " + holePanel.title);
expect((holePanel.kicker ?? "").includes("晨露湾"), "单洞面板应显示洞名 " + holePanel.kicker);
expect(holePanel.strokes === "2", "单洞面板杆数 " + holePanel.strokes);
expect(holePanel.button === "下一洞", "单洞面板按钮 " + holePanel.button);
await page.evaluate(() => window.SunnyGolf.UIManager.setScreen("hole", false));

await page.evaluate(() =>
  window.SunnyGolf.UIManager.showSummary({
    rows: [
      { name: "晨露湾", par: 3, strokes: 2, diff: -1, tag: "小鸟" },
      { name: "松风拐角", par: 4, strokes: 4, diff: 0, tag: "标准杆" },
      { name: "镜湖长廊", par: 5, strokes: 7, diff: 2, tag: "+2" },
    ],
    total: 13,
    parTotal: 12,
    diff: 1,
    bestText: "刷新个人最佳！",
  }),
);
const summary = await page.evaluate(() => {
  const open = document.querySelector('[data-slot="screen"][data-open="true"]');
  const rows = Array.from(open?.querySelectorAll("tbody tr") ?? []);
  return {
    title: open?.querySelector("h2")?.textContent ?? null,
    rows: rows.length,
    total: rows[rows.length - 1]?.textContent ?? null,
    best: open?.querySelectorAll("p")[2]?.textContent ?? null,
  };
});
expect(summary.title === "总杆数 13", "总结算标题 " + summary.title);
expect(summary.rows === 4, "总结算表格应为 3 洞 + 合计，实际 " + summary.rows);
expect((summary.total ?? "").includes("合计"), "最后一行应为合计 " + summary.total);
expect(summary.best === "刷新个人最佳！", "个人最佳文案 " + summary.best);

await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("smoke ok");
```

**Step 2：`apps/game/tests/ui-layout.ts`（新建）**

```ts
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium, type Page } from "playwright";

interface SunnyGolf {
  Game: { _debug: { course: unknown }; getSnapshot(): { state: string } };
  UIManager: {
    setScreen(name: string, open: boolean): void;
    showHolePanel(d: unknown): void;
    showSummary(d: unknown): void;
    hideToast(): void;
  };
}

const root = join(import.meta.dir, "..");
const url = pathToFileURL(join(root, "dist", "index.html")).href;
const shotDir = join(import.meta.dir, "screenshots");

const VIEWPORTS = [
  { name: "desktop-1280x720", width: 1280, height: 720, touch: false },
  { name: "desktop-1920x1080", width: 1920, height: 1080, touch: false },
  { name: "phone-landscape-844x390", width: 844, height: 390, touch: true },
  { name: "phone-portrait-390x844", width: 390, height: 844, touch: true },
] as const;

const HOLE_PANEL = { index: 2, name: "松风拐角", par: 4, strokes: 3, title: "小鸟球", total: 5, isLast: false };
const SUMMARY = {
  rows: [
    { name: "晨露湾", par: 3, strokes: 2, diff: -1, tag: "小鸟" },
    { name: "松风拐角", par: 4, strokes: 4, diff: 0, tag: "标准杆" },
    { name: "镜湖长廊", par: 5, strokes: 7, diff: 2, tag: "+2" },
  ],
  total: 13,
  parTotal: 12,
  diff: 1,
  bestText: "刷新个人最佳！",
};

const problems: string[] = [];

/** 在页面里执行的结构检查：元素在视口内、互不重叠、触控目标不小于 44px、面板不用滚动。返回问题列表。 */
function audit(page: Page, viewport: string, state: string): Promise<string[]> {
  return page.evaluate(
    ({ viewport, state }) => {
      const found: string[] = [];
      const tag = `${viewport}/${state}`;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const rectOf = (el: Element): DOMRect => el.getBoundingClientRect();

      const inViewport = (el: Element | null | undefined, name: string): DOMRect | null => {
        if (!el) {
          found.push(`${tag}: 找不到 ${name}`);
          return null;
        }
        const r = rectOf(el);
        if (r.left < -0.5 || r.top < -0.5 || r.right > vw + 0.5 || r.bottom > vh + 0.5) {
          found.push(`${tag}: ${name} 超出视口 [${Math.round(r.left)},${Math.round(r.top)},${Math.round(r.right)},${Math.round(r.bottom)}] / ${vw}x${vh}`);
        }
        return r;
      };

      const noOverlap = (a: DOMRect | null, b: DOMRect | null, name: string): void => {
        if (!a || !b) return;
        const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
        const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
        if (x > 1 && y > 1) found.push(`${tag}: ${name} 重叠 ${Math.round(x)}x${Math.round(y)}`);
      };

      const touchTarget = (el: Element | null | undefined, name: string, min = 44): void => {
        if (!el) {
          found.push(`${tag}: 找不到 ${name}`);
          return;
        }
        const r = rectOf(el);
        if (r.width < min - 0.5 || r.height < min - 0.5) {
          found.push(`${tag}: ${name} 触控目标过小 ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
      };

      const q = (sel: string): Element | null => document.querySelector(sel);
      const qa = (sel: string): Element[] => Array.from(document.querySelectorAll(sel));

      if (document.documentElement.scrollWidth > vw + 0.5) found.push(`${tag}: 页面出现横向滚动`);

      const openScreen = q('[data-slot="screen"][data-open="true"]');
      const panel = openScreen?.querySelector('[data-slot="panel"]') ?? null;

      if (state === "start") {
        const title = openScreen?.querySelector("h1") ?? null;
        const card = openScreen?.querySelector('[data-slot="glass-card"]') ?? null;
        const button = openScreen?.querySelector('[data-slot="button"]') ?? null;
        const titleRect = inViewport(title, "标题");
        const cardRect = inViewport(card, "说明卡");
        inViewport(button, "开始按钮");
        noOverlap(titleRect, cardRect, "标题与说明卡");
        touchTarget(button, "开始按钮");
        if (q('[data-slot="hud"]')?.getAttribute("data-on") !== "false") found.push(`${tag}: 开始界面时 HUD 应隐藏`);
      }

      if (state === "hud") {
        const holeCard = inViewport(q('[data-slot="hole-card"]'), "信息卡");
        const actions = inViewport(q('[data-slot="hud-actions"]'), "操作按钮组");
        const hint = inViewport(q('[data-slot="hint"]'), "提示");
        const power = inViewport(q('[data-slot="power-card"]'), "力度条");
        const clubs = inViewport(q('[data-slot="club-bar"]'), "球杆栏");
        noOverlap(holeCard, actions, "信息卡与操作按钮");
        noOverlap(holeCard, clubs, "信息卡与球杆栏");
        noOverlap(hint, power, "提示与力度条");
        noOverlap(hint, clubs, "提示与球杆栏");
        noOverlap(power, clubs, "力度条与球杆栏");
        qa('[data-slot="icon-button"]').forEach((el, i) => {
          inViewport(el, `图标按钮 ${i}`);
          touchTarget(el, `图标按钮 ${i}`);
        });
        qa('[data-slot="club-button"]').forEach((el, i) => {
          inViewport(el, `球杆按钮 ${i}`);
          touchTarget(el, `球杆按钮 ${i}`);
        });
      }

      if (state === "pause" || state === "hole" || state === "summary") {
        const panelRect = inViewport(panel, "面板");
        const buttons = panel ? Array.from(panel.querySelectorAll('[data-slot="button"]')) : [];
        if (buttons.length === 0) found.push(`${tag}: 面板里没有按钮`);
        buttons.forEach((el, i) => {
          inViewport(el, `面板按钮 ${i}`);
          touchTarget(el, `面板按钮 ${i}`);
        });
        if (panel && panel.scrollHeight > panel.clientHeight + 1) {
          found.push(`${tag}: 面板需要滚动才能看全（${panel.scrollHeight} > ${panel.clientHeight}）`);
        }
        if (panelRect && panelRect.height > vh + 0.5) found.push(`${tag}: 面板高度超过视口`);
      }

      if (state === "help") {
        const panelRect = inViewport(panel, "面板");
        const button = panel?.querySelector('[data-slot="button"]') ?? null;
        if (panel && button) {
          const r = rectOf(button);
          const scrollable = panel.scrollHeight > panel.clientHeight + 1;
          if (r.bottom > vh + 0.5 && !scrollable) found.push(`${tag}: 「知道了」按钮在视口外且面板不可滚动`);
        } else {
          found.push(`${tag}: 找不到「知道了」按钮`);
        }
        if (panelRect && panelRect.height > vh + 0.5) found.push(`${tag}: 面板高度超过视口`);
      }

      return found;
    },
    { viewport, state },
  );
}

await mkdir(shotDir, { recursive: true });
const browser = await chromium.launch();

for (const vp of VIEWPORTS) {
  const page = await browser.newPage({
    viewport: { width: vp.width, height: vp.height },
    hasTouch: vp.touch,
    deviceScaleFactor: 1,
  });
  page.on("pageerror", (e) => problems.push(`${vp.name}: pageerror: ${e.message}`));
  await page.goto(url);
  await page.waitForFunction(
    () => {
      const G = (window as unknown as { SunnyGolf?: SunnyGolf }).SunnyGolf;
      return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
    },
    null,
    { timeout: 30000 },
  );

  const check = async (state: string, wait = 700): Promise<void> => {
    await page.waitForTimeout(wait);
    await page.screenshot({ path: join(shotDir, `${vp.name}-${state}.png`) });
    problems.push(...(await audit(page, vp.name, state)));
  };

  await check("start", 900); // 等启动画面 0.5 秒淡出

  await page.getByRole("button", { name: "开始挥杆" }).click();
  await page.waitForFunction(
    () => (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.Game.getSnapshot().state === "aiming",
    null,
    { timeout: 15000 },
  );
  await page.evaluate(() => (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.hideToast());
  await check("hud");

  await page.getByRole("button", { name: "暂停" }).click();
  await check("pause");

  await page.getByRole("button", { name: "玩法说明" }).click();
  await check("help");
  await page.getByRole("button", { name: "知道了" }).click();
  await page.getByRole("button", { name: "继续比赛" }).click();
  await page.waitForTimeout(400);

  await page.evaluate((d) => (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.showHolePanel(d), HOLE_PANEL);
  await check("hole");
  await page.evaluate(() => (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.setScreen("hole", false));

  await page.evaluate((d) => (window as unknown as { SunnyGolf: SunnyGolf }).SunnyGolf.UIManager.showSummary(d), SUMMARY);
  await check("summary");

  await page.close();
}

await browser.close();
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`ui layout ok（${VIEWPORTS.length} 种视口 × 6 个界面，截图在 tests/screenshots/）`);
```

**Step 3：脚本与忽略规则**

`apps/game/package.json` 的 scripts 增加：

```json
"test:ui": "bun run tests/ui-layout.ts"
```

根 `package.json` 增加 `"test:ui": "bun run --filter '@sunny-golf/game' test:ui"`，并把 `ci` 改成：

```json
"ci": "bun run check && bun run build && bun run check:levels && bun test && bun run test:smoke && bun run test:ui && bun run test:parity"
```

`.gitignore` 增加一行 `apps/game/tests/screenshots/`。

**Step 4：验证**

```powershell
bun x biome check --write apps/game/tests package.json .gitignore
bun x tsc -p apps/game
bun run test:smoke
bun run test:ui
bun run ci
```

预期：`smoke ok`；`ui layout ok（4 种视口 × 6 个界面…）`；`bun run ci` 退出码 0。

**Step 5：看图核对**

用读图工具打开 `apps/game/tests/screenshots/` 下的截图，至少看这六张：`phone-portrait-390x844-start.png`、`phone-portrait-390x844-hud.png`、`phone-landscape-844x390-start.png`、`phone-landscape-844x390-hud.png`、`phone-landscape-844x390-summary.png`、`desktop-1280x720-pause.png`。与 1.0 的观感对比：毛玻璃卡片、圆角、字号、橙色主按钮、力度条渐变、球杆栏选中态、面板阴影都应保持一致；布局不能有错位、截断或重叠。发现偏差就修组件或样式后重跑 `bun run test:ui`，并在报告里说明改了什么。

**Step 6：提交**

```powershell
git add apps/game/tests apps/game/package.json package.json .gitignore
git commit -m "test: 冒烟测试加入界面断言，新增四种视口的界面布局检查"
```

---

### Task 4：文档与收尾核对

**Files**

- Modify: `README.md`、`docs/architecture.md`、`CONTRIBUTING.md`
- Create: `docs/adr/0002-vite-and-native-ui.md`

**Step 1：文档**

- `README.md`：快速开始里的开发命令改成 `bun run dev`（Vite 开发服务器，默认 `http://127.0.0.1:5173`），构建产物路径 `apps/game/dist/index.html`；目录表增加 `packages/ui`（原生组件库与设计令牌）；脚本表增加 `bun run test:ui`；「开发工具」小节补一句 `bun run preview` 可预览构建产物。
- `docs/architecture.md`：新增「界面层」小节：`UIManager` 外观不变；低频状态走 store（zustand vanilla + `watch`），高频数值走 hot 通道直接写节点；`packages/ui` 提供工厂函数与 Tailwind 设计令牌；启动画面是静态 DOM；构建由 Vite 完成并内联成单文件。模块表补上 `apps/game/src/ui/**` 与 `packages/ui/src/**`。包依赖方向补上 `game → ui`（`ui` 不依赖 `core`/`levels`）。
- `CONTRIBUTING.md`：新增「界面」小节：组件放 `packages/ui`，游戏界面放 `apps/game/src/ui/components`；颜色、圆角、阴影、动效、字体用令牌，不在组件里写十六进制颜色；高频数值走 hot 通道，不进 store；不引入 React/Vue 等 UI 框架；改界面后跑 `bun run test:ui` 并看截图。
- `docs/adr/0002-vite-and-native-ui.md`（中文，300 字以内）：背景（单文件产物 + 60 fps 主循环 + 界面会持续增长）、决定（Vite 8 单文件构建；原生 TypeScript 组件 + Tailwind CSS 4 设计令牌 + zustand vanilla；不引入 React/Vue/Radix）、理由（主循环零框架开销、单文件体积最小、热更新与插件生态）、后果（界面状态需要显式订阅；DOM 结构变化靠布局测试兜底）。

**Step 2：全量验证**

```powershell
bun x biome check --write README.md CONTRIBUTING.md docs/architecture.md docs/adr
bun run ci
git status --short
git log --oneline -8
```

预期：`bun run ci` 退出码 0；`git status --short` 为空（`docs/superpowers/` 下主会话的两条除外）；`git log` 顶部是 Task 4 的提交。

**Step 3：产物核对**

```powershell
$f = Get-Item apps/game/dist/index.html
"bytes=" + $f.Length
$h = Get-Content $f.FullName -Raw -Encoding UTF8
"script_src=" + ([regex]::Matches($h, '<script[^>]+src=')).Count
"link_href=" + ([regex]::Matches($h, '<link[^>]+href=')).Count
"script_open=" + ([regex]::Matches($h, '<script')).Count
"script_close=" + ([regex]::Matches($h, '</script>')).Count
"http_refs=" + ([regex]::Matches($h, 'https?://')).Count
```

预期：`script_src=0`、`link_href=0`、`script_open=1`、`script_close=1`。`http_refs` 的基线是 3：three.js 内置的 `http://www.w3.org/1999/xhtml`（出现两次，是 `createElementNS` 的命名空间字符串）和一条控制台提示里的 `https://discourse.threejs.org/t/updates-to-lighting-in-three-js-r155/53733.`。它们不是网络请求；出现任何别的 URL 都要查明来源并消除。

**Step 4：提交**

```powershell
git add README.md CONTRIBUTING.md docs/architecture.md docs/adr
git commit -m "docs: 补充 Vite 构建与原生界面层的说明"
```

**Step 5：报告**

最终报告必须包含：

1. 每个任务的提交号与一句话说明。
2. `bun run ci` 的完整输出（最后一次全量运行）。
3. 与本计划的全部偏差（文件位置、依赖版本、Tailwind / Vite 配置调整、为了通过检查做的非行为性改动）。
4. 界面截图的核对结论：看了哪几张，发现并修了什么。
5. 未完成或需要主会话决定的事项。

不要 push，不要创建远端，不要部署。


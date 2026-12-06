import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

/**
 * 热路径零分配检查
 *
 *   1. 静态扫描：源码里的分配写法（new / 闭包 / 对象与数组字面量 / 模板字符串 / 展开 / 数组方法 / clone），
 *      按"所在函数"归类；
 *   2. 动态统计：在无头浏览器里用精确覆盖率（CDP Profiler.startPreciseCoverage）记录
 *      稳态帧（菜单、瞄准、蓄力、飞行）里真正被调用过的函数；
 *   3. 求交集：被调用过的函数里出现分配写法即失败。
 *
 * 判定范围：
 *   · 稳态窗口（菜单、瞄准、蓄力）：全部扫描目录都参与判定；
 *   · 飞行窗口：物理与渲染模块参与判定；界面（apps/game/src/ui、packages/ui）是事件驱动的
 *     DOM 操作，不参与判定；
 *   · audio.ts 整个文件不参与判定：Web Audio 节点本身就在分配。
 *   · 窗口边界：清零、执行与采样三个命令连续发出（见 sampleWindow），窗口只含
 *     同步执行的稳态帧；定时器与 rAF 落在窗口之外。
 * 事件驱动、确实要分配的个别位置，在该行加 "// alloc-ok: 原因" 显式豁免。
 *
 * 需要未压缩构建（保留函数名与模块注释）：bun run test:hot 会先构建到 dist-hot/。
 * 局限：看不见库内部在调用里的分配（例如 three 的 lookAt、invert），
 * 那部分靠人工审查。
 *
 *   bun run tests/hot-alloc.ts             判定
 *   bun run tests/hot-alloc.ts -- --verbose 另外列出不参与判定的命中项
 */

// window.SunnyGolf 的类型由 src/main.ts 的 declare global 提供，这里不要重复声明

const ROOT = join(import.meta.dir, "..", "..", "..");
const SCAN_DIRS = ["apps/game/src", "packages/core/src", "packages/ui/src"];
const IGNORED_FILES = ["apps/game/src/audio.ts"];
const FLIGHT_IGNORED = [/^apps\/game\/src\/ui\//, /^packages\/ui\//];
const STEADY_WINDOWS = ["menu", "aim", "charge"];
/** 正向对照：这些函数必须出现在对应窗口的执行集合里，否则说明采样或映射失效 */
const REQUIRED: Array<{ window: string; key: string }> = [
  { window: "menu", key: "apps/game/src/game.ts::update" },
  { window: "aim", key: "apps/game/src/game.ts::update" },
  { window: "charge", key: "apps/game/src/game.ts::update" },
  { window: "flight", key: "packages/core/src/physics.ts::integrate" },
  // P1-C：环境粒子与地标动画也必须在稳态帧里被采到（它们每帧都在跑）
  { window: "aim", key: "apps/game/src/course/particles.ts::update" },
  { window: "aim", key: "apps/game/src/course/landmarks.ts::update" },
];
const BUNDLE = join(import.meta.dir, "..", "dist-hot", "index.html");
const verbose = process.argv.includes("--verbose");

type Site = { file: string; line: number; fn: string; kind: string; text: string };

const KEYWORDS = new Set([
  "if",
  "for",
  "while",
  "switch",
  "catch",
  "return",
  "function",
  "do",
  "else",
  "try",
  "typeof",
  "new",
  "delete",
  "void",
  "await",
  "yield",
  "get",
  "set",
  "constructor",
]);

const PATTERNS: Array<[string, RegExp]> = [
  ["new", /\bnew\s+[A-Za-z_$]/],
  ["closure", /=>|\bfunction\b/],
  ["template", /\x60/],
  ["object", /(?:=|\breturn|\(|,|\?)\s*\{\s*(?:[A-Za-z_$"'[]|$)/],
  ["array", /(?:=|\breturn|\(|,|\?)\s*\[\s*(?:[^\]]|$)/],
  ["spread", /\.\.\./],
  [
    "array-op",
    /\.(?:map|filter|slice|concat|split|flatMap|reduce|forEach|find|some|every|keys|values|entries)\s*\(|Object\.(?:keys|values|entries|assign|fromEntries)\s*\(/,
  ],
  ["clone", /\.clone\s*\(/],
];

function listTs(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...listTs(p));
    else if (name.endsWith(".ts") && !name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

interface LineState {
  block: boolean;
  template: boolean;
}

/** 去掉注释；跨行的块注释与模板字符串用状态位跟踪 */
function analyzeLine(raw: string, state: LineState): { code: string; skeleton: string } {
  let s = raw;
  if (state.block) {
    const end = s.indexOf("*/");
    if (end < 0) return { code: "", skeleton: "" };
    s = s.slice(end + 2);
    state.block = false;
  }
  const open = s.indexOf("/*");
  if (open >= 0) {
    const end = s.indexOf("*/", open + 2);
    if (end < 0) {
      state.block = true;
      s = s.slice(0, open);
    } else {
      s = s.slice(0, open) + s.slice(end + 2);
    }
  }
  if (state.template) {
    const end = s.indexOf("\x60");
    if (end < 0) return { code: "", skeleton: "" };
    s = s.slice(end + 1);
    state.template = false;
  }
  let code = s;
  const first = code.indexOf("\x60");
  if (first >= 0) {
    const count = (code.match(/(?<!\\)\x60/g) || []).length;
    if (count % 2 === 1) {
      state.template = true;
      code = code.slice(0, first);
    }
  }
  const line = code.indexOf("//");
  if (line >= 0 && !/https?:\/\//.test(code.slice(Math.max(0, line - 6), line + 2))) {
    code = code.slice(0, line);
  }
  const skeleton = code
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/\x60(?:\\.|[^\x60\\])*\x60/g, "\x60\x60");
  return { code, skeleton };
}

function countChar(text: string, ch: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) if (text[i] === ch) n++;
  return n;
}

/** 这一行是不是函数头；是则返回函数名 */
function matchHeader(skeleton: string): string | null {
  let m =
    /^\s*(?:export\s+)?(?:default\s+)?(?:async\s+)?function\s*\*?\s*([A-Za-z_$][\w$]*)\s*\(/.exec(
      skeleton,
    );
  if (m) return m[1];
  m =
    /^\s*(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s+)?(?:function\b|\(|[A-Za-z_$][\w$]*\s*=>)/.exec(
      skeleton,
    );
  if (m && (/=>/.test(skeleton) || /\bfunction\b/.test(skeleton) || /\(\s*$/.test(skeleton))) {
    return m[1];
  }
  m =
    /^\s+([A-Za-z_$][\w$.]*)\s*=\s*(?:async\s+)?(?:function\b|\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::[^=]*)?=>\s*\{?\s*$/.exec(
      skeleton,
    );
  if (m) return m[1];
  m = /^\s+([A-Za-z_$][\w$]*)\s*\([^)]*\)\s*(?::[^{]*)?\{\s*$/.exec(skeleton);
  if (m && !KEYWORDS.has(m[1])) return m[1];
  m = /^\s+([A-Za-z_$][\w$]*)\s*\(\s*$/.exec(skeleton);
  if (m && !KEYWORDS.has(m[1])) return m[1];
  m = /^\s+([A-Za-z_$][\w$]*)\s*:\s*(?:async\s+)?(?:function\b|\([^)]*\)\s*=>)/.exec(skeleton);
  if (m) return m[1];
  return null;
}

function scan(file: string): Site[] {
  const lines = readFileSync(file, "utf8").split(/\r?\n/);
  const state: LineState = { block: false, template: false };
  const stack: Array<{ name: string; depth: number }> = [];
  const sites: Site[] = [];
  let depth = 0;
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const { code, skeleton } = analyzeLine(raw, state);
    const before = depth;
    while (stack.length > 0 && stack[stack.length - 1].depth > before) stack.pop();
    const opens = countChar(skeleton, "{") - countChar(skeleton, "}");
    depth = before + opens;
    const header = matchHeader(skeleton);
    if (header) {
      if (opens > 0) stack.push({ name: header, depth });
      continue;
    }
    if (/alloc-ok/.test(raw)) continue;
    if (/^\s*\)\s*(?::[^{]*)?=>\s*\{?\s*$/.test(skeleton)) continue;
    if (code.trim() === "") continue;
    const fn = stack.length > 0 ? stack[stack.length - 1].name : "(top)";
    for (const [kind, re] of PATTERNS) {
      if (re.test(code)) {
        sites.push({
          file: relative(ROOT, file).replace(/\\/g, "/"),
          line: i + 1,
          fn,
          kind,
          text: code.trim().slice(0, 110),
        });
      }
    }
  }
  return sites;
}

/* ---------- 产物：内联模块脚本的偏移 → 源文件 ---------- */

const html = readFileSync(BUNDLE, "utf8");
const inline = /<script type="module"[^>]*>([\s\S]*?)<\/script>/.exec(html);
if (!inline) throw new Error("dist-hot/index.html 里找不到内联的模块脚本");
const source = inline[1];
const lineStarts: number[] = [0];
for (let i = 0; i < source.length; i++) {
  if (source.charCodeAt(i) === 10) lineStarts.push(i + 1);
}
/** 未压缩产物里每个模块前有一行 "// 路径" 注释 */
const fileAt: string[] = [];
let currentFile = "";
let markers = 0;
for (const line of source.split(/\r?\n/)) {
  const m = /^\/\/ (\S+)$/.exec(line);
  if (m) {
    const p = m[1];
    if (/^(?:\.\.\/)+packages\//.test(p)) currentFile = p.replace(/^(?:\.\.\/)+/, "");
    else if (p.startsWith("src/")) currentFile = "apps/game/" + p;
    else currentFile = "";
    if (currentFile !== "") markers++;
  }
  fileAt.push(currentFile);
}
if (markers < 20) {
  console.error("产物里只找到 " + markers + " 个模块注释，无法把采样结果映射回源文件");
  process.exit(1);
}

function lineOf(offset: number): number {
  let lo = 0;
  let hi = lineStarts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (lineStarts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

/* ---------- 静态扫描 ---------- */

const files = SCAN_DIRS.map((d) => join(ROOT, d)).flatMap(listTs);
const sites = files.flatMap(scan);

/* ---------- 动态统计：每个窗口里被调用过的函数 ---------- */

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 640, height: 768 }, hasTouch: true });
const problems: string[] = [];
page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
const client = await page.context().newCDPSession(page);
await client.send("Profiler.enable");
await client.send("Profiler.startPreciseCoverage", { callCount: true, detailed: false });
await page.goto(pathToFileURL(BUNDLE).href);
await page.waitForFunction(
  () => {
    const G = window.SunnyGolf;
    return !!(G && G.Game._debug.course && G.Game.getSnapshot().state === "menu");
  },
  null,
  { timeout: 30000 },
);
await client.send("Profiler.takePreciseCoverage"); // 清零：丢弃加载阶段的计数

const executed = new Map<string, Set<string>>();

async function sampleWindow(label: string, fn: () => unknown): Promise<void> {
  // 三个命令走同一个 CDP 会话、连续发出：清零 → 执行窗口 → 采样。
  // 中间不等回应，渲染进程背靠背处理，事件循环没有空隙跑定时器或 rAF，
  // 所以窗口里只有那段同步执行的稳态帧代码；窗口之间发生的事（点击开始、
  // 切换球洞、提示到点隐藏）也都不会算进来。
  // 逐个等待时，慢机器上窗口里的同步代码要跑十几秒，到期的定时器会落进
  // 两次往返之间的空隙而被算进窗口（开洞提示的隐藏定时器就这样让远端误报过）。
  const reset = client.send("Profiler.takePreciseCoverage");
  const run = client.send("Runtime.evaluate", {
    expression: "(" + fn.toString() + ")()",
    awaitPromise: true,
    returnByValue: true,
  });
  const take = client.send("Profiler.takePreciseCoverage");
  const [, evaluated, sampled] = await Promise.all([reset, run, take]);
  if (evaluated.exceptionDetails) {
    const detail = evaluated.exceptionDetails;
    throw new Error(
      "窗口 " +
        label +
        " 执行失败：" +
        (detail.exception?.description ?? detail.text ?? "未知错误"),
    );
  }
  const info = evaluated.result.value;
  const { result } = sampled;
  const keys = new Set<string>();
  let calls = 0;
  for (const script of result) {
    if (!script.url.endsWith("index.html")) continue;
    for (const f of script.functions) {
      let range = f.ranges[0];
      for (const r of f.ranges) if (r.startOffset < range.startOffset) range = r;
      if (!range || !range.count) continue;
      calls += range.count;
      const file = fileAt[lineOf(range.startOffset)];
      const name = f.functionName || "";
      if (!file || !name) continue;
      keys.add(file + "::" + name);
      keys.add(file + "::" + name.replace(/\$\d+$/, ""));
    }
  }
  executed.set(label, keys);
  console.log(
    "window " + label + " functions=" + keys.size + " calls=" + calls + " " + JSON.stringify(info),
  );
}

await sampleWindow("menu", () => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.freeze(true);
  d.reset();
  d.advance(1200, 1 / 60);
  for (let i = 0; i < 90; i++) {
    d.advance(1, 1 / 60);
    d.renderNow();
  }
  return G.GameState.current;
});

await page.evaluate(() => window.SunnyGolf.Game._debug.freeze(false));
await page.getByRole("button", { name: "开始挥杆" }).click();
// 新版：开始挥杆后先进地区选择屏，选第一个地区（晨露湾）再开打；旧版没有这一步。
const regionCard = page.locator('[data-slot="region-card"][data-region="morning-bay"]');
if (await regionCard.count()) {
  await regionCard.first().click();
}
await page.waitForFunction(() => window.SunnyGolf.Game.getSnapshot().state === "aiming", null, {
  timeout: 15000,
});
await page.evaluate(() => window.SunnyGolf.Game._debug.freeze(true));

await sampleWindow("aim", () => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.advance(900, 1 / 60);
  for (let i = 0; i < 60; i++) {
    d.advance(1, 1 / 60);
    d.renderNow();
  }
  return G.GameState.current;
});

// 手势本身放在窗口之外：蓄力窗口只统计"按住不放"期间的稳态帧
await page.evaluate(() => {
  const d = window.SunnyGolf.Game._debug;
  d.aimStart(320, 500);
  d.aimMove(320, 650);
});

await sampleWindow("charge", () => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.advance(900, 1 / 60);
  for (let i = 0; i < 60; i++) {
    d.advance(1, 1 / 60);
    d.renderNow();
  }
  return d.aim.power;
});

await sampleWindow("flight", () => {
  const G = window.SunnyGolf;
  const d = G.Game._debug;
  d.selectClub("driver");
  d.aimStart(320, 500);
  d.aimMove(320, 650);
  d.aimEnd();
  let n = 0;
  while (G.GameState.current !== "aiming" && n < 2400) {
    d.advance(1, 1 / 60);
    if (n % 6 === 0) d.renderNow();
    n++;
  }
  return { frames: n, state: G.GameState.current };
});

await client.send("Profiler.stopPreciseCoverage");
await browser.close();

/* ---------- 正向对照 ---------- */

for (const need of REQUIRED) {
  const keys = executed.get(need.window);
  if (!keys || keys.size === 0) {
    console.error("窗口 " + need.window + " 没有采到任何函数");
    process.exit(1);
  }
  if (!keys.has(need.key)) {
    console.error("窗口 " + need.window + " 里没有采到 " + need.key + "，采样或映射失效");
    process.exit(1);
  }
}

/* ---------- 求交集 ---------- */

const steady = new Set<string>();
for (const label of STEADY_WINDOWS) {
  for (const k of executed.get(label) ?? []) steady.add(k);
}
const flight = executed.get("flight") ?? new Set<string>();
const key = (s: Site): string => s.file + "::" + s.fn;
const inFlight = (s: Site): boolean =>
  flight.has(key(s)) && !FLIGHT_IGNORED.some((re) => re.test(s.file));
const isHot = (s: Site): boolean =>
  !IGNORED_FILES.includes(s.file) && (steady.has(key(s)) || inFlight(s));

const gated = sites.filter(isHot);
const informational = sites.filter((s) => !isHot(s) && (steady.has(key(s)) || flight.has(key(s))));
const where = (s: Site): string => {
  const labels: string[] = [];
  for (const [label, keys] of executed) if (keys.has(key(s))) labels.push(label);
  return labels.join(",");
};

console.log(
  "scanned files=" +
    files.length +
    " allocation sites=" +
    sites.length +
    " markers=" +
    markers +
    " steady functions=" +
    steady.size +
    " flight functions=" +
    flight.size +
    " gated=" +
    gated.length +
    " informational=" +
    informational.length,
);
for (const s of gated) {
  console.log(
    "FAIL " +
      s.file +
      ":" +
      s.line +
      " [" +
      s.fn +
      "] " +
      s.kind +
      " @" +
      where(s) +
      " | " +
      s.text,
  );
}
if (verbose) {
  for (const s of informational) {
    console.log(
      "info " +
        s.file +
        ":" +
        s.line +
        " [" +
        s.fn +
        "] " +
        s.kind +
        " @" +
        where(s) +
        " | " +
        s.text,
    );
  }
}
if (problems.length) {
  console.error("页面报错：\n" + problems.join("\n"));
  process.exit(1);
}
if (gated.length > 0) process.exit(1);
console.log("hot alloc ok");

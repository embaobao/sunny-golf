import { clamp, formatRelative } from "@sunny-golf/core";

/* =========================================================
 * 11. UIManager —— HUD 与面板
 *     只负责把状态"画"到 DOM 上，不含玩法逻辑；
 *     所有按钮通过 handlers 回调交给 Game 处理。
 * ========================================================= */

/** 按 id 取页面元素；缺失时立刻报错，避免后面出现难懂的空指针 */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error("缺少页面元素 #" + id);
  return el as T;
}

/** 按钮回调 */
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

/** 总结算表格的一格：普通文本，或带成绩标签 */
export type SummaryCell = string | { tag: string; cls: string };

/** 总结算面板的数据 */
export interface SummaryData {
  rows: { name: string; par: number; strokes: number; diff: number; tag: string }[];
  total: number;
  parTotal: number;
  diff: number;
  bestText: string;
}

/** 蓄力橡皮筋的位置与力度 */
export interface AimOverlayData {
  sx: number;
  sy: number;
  cx: number;
  cy: number;
  power: number;
}

export const UIManager = (() => {
  const el: Record<string, HTMLElement> = {};
  let toastTimer = 0;
  let lastDistance = -1,
    lastPower = -1,
    lastStrokes = -1,
    lastTotal = -1;

  function init(): void {
    const ids = [
      "hud",
      "hud-hole",
      "hud-par",
      "hud-strokes",
      "hud-total",
      "hud-dist",
      "btn-view",
      "btn-view-label",
      "btn-sound",
      "btn-pause",
      "btn-start",
      "btn-resume",
      "btn-help",
      "btn-help-close",
      "btn-restart",
      "btn-restart-pause",
      "btn-next",
      "toast",
      "hint",
      "hint-text",
      "power-fill",
      "power-value",
      "club-bar",
      "aim-overlay",
      "aim-band",
      "aim-band-shadow",
      "aim-anchor",
      "aim-knob",
      "aim-knob-core",
      "flash",
      "fade",
      "screen-start",
      "screen-pause",
      "screen-help",
      "screen-hole",
      "screen-summary",
      "hole-kicker",
      "hole-title",
      "hole-strokes",
      "hole-par",
      "hole-total",
      "btn-next",
      "summary-title",
      "summary-rel",
      "summary-body",
      "summary-best",
      "boot",
      "boot-bar",
      "boot-status",
      "boot-error",
      "boot-retry",
    ];
    for (let i = 0; i < ids.length; i++) el[ids[i]] = byId(ids[i]);
  }

  /** 绑定按钮事件：handlers 由 Game 提供 */
  function bind(handlers: UIHandlers): void {
    const click = (id: string, fn: () => void): void => {
      el[id].addEventListener("click", (e) => {
        e.preventDefault();
        fn();
      });
    };
    click("btn-start", handlers.onStart);
    click("btn-next", handlers.onNext);
    click("btn-restart", handlers.onRestart);
    click("btn-restart-pause", handlers.onRestart);
    click("btn-resume", handlers.onResume);
    click("btn-pause", handlers.onPause);
    click("btn-help", handlers.onHelp);
    click("btn-help-close", handlers.onHelpClose);
    click("btn-view", handlers.onToggleView);
    click("btn-sound", handlers.onToggleSound);
    click("boot-retry", () => {
      window.location.reload();
    });

    const clubButtons = el["club-bar"].querySelectorAll<HTMLButtonElement>(".club-btn");
    for (let i = 0; i < clubButtons.length; i++) {
      clubButtons[i].addEventListener("click", function (e) {
        e.preventDefault();
        handlers.onClub(this.getAttribute("data-club") ?? "");
      });
    }
  }

  /* ---------- HUD ---------- */
  function setHudVisible(visible: boolean): void {
    el.hud.classList.toggle("is-on", visible);
  }

  function setHoleInfo(index: number, par: number): void {
    el["hud-hole"].textContent = "第 " + index + " 洞";
    el["hud-par"].textContent = String(par);
  }

  function bump(node: HTMLElement): void {
    // 数字变化时的小动画
    node.classList.remove("is-bump");
    void node.offsetWidth;
    node.classList.add("is-bump");
  }

  function setStrokes(strokes: number, total: number): void {
    if (strokes !== lastStrokes) {
      el["hud-strokes"].textContent = String(strokes);
      if (lastStrokes !== -1) bump(el["hud-strokes"]);
      lastStrokes = strokes;
    }
    if (total !== lastTotal) {
      el["hud-total"].textContent = String(total);
      if (lastTotal !== -1) bump(el["hud-total"]);
      lastTotal = total;
    }
  }

  function setDistance(meters: number): void {
    const d = Math.round(meters);
    if (d === lastDistance) return;
    lastDistance = d;
    el["hud-dist"].textContent = d + " m";
  }

  function setClub(clubId: string): void {
    const buttons = el["club-bar"].querySelectorAll<HTMLButtonElement>(".club-btn");
    for (let i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute(
        "aria-checked",
        buttons[i].getAttribute("data-club") === clubId ? "true" : "false",
      );
    }
  }

  /** 球杆按钮是否可点（球在运动时锁定） */
  function setClubEnabled(enabled: boolean): void {
    const buttons = el["club-bar"].querySelectorAll<HTMLButtonElement>(".club-btn");
    for (let i = 0; i < buttons.length; i++) buttons[i].disabled = !enabled;
  }

  function setPower(power: number): void {
    const p = Math.round(clamp(power, 0, 1) * 100);
    if (p === lastPower) return;
    lastPower = p;
    el["power-fill"].style.transform = "scaleX(" + p / 100 + ")";
    el["power-value"].textContent = p + "%";
  }

  function setHint(text: string, visible: boolean): void {
    if (text) el["hint-text"].textContent = text;
    el.hint.classList.toggle("is-dim", !visible);
  }

  /** 屏幕中上方的事件提示 */
  function toast(title: string, sub: string, tone: string, duration?: number): void {
    window.clearTimeout(toastTimer);
    el.toast.textContent = "";
    el.toast.appendChild(document.createTextNode(title));
    if (sub) {
      const small = document.createElement("small");
      small.textContent = sub;
      el.toast.appendChild(small);
    }
    el.toast.setAttribute("data-tone", tone || "info");
    el.toast.classList.add("is-on");
    toastTimer = window.setTimeout(() => {
      el.toast.classList.remove("is-on");
    }, duration || 2200);
  }

  function hideToast(): void {
    window.clearTimeout(toastTimer);
    el.toast.classList.remove("is-on");
  }

  /** 全屏闪光 */
  function flash(color: string): void {
    el.flash.style.background = color;
    el.flash.classList.remove("is-on");
    void el.flash.offsetWidth;
    el.flash.classList.add("is-on");
  }

  function fade(on: boolean): void {
    el.fade.classList.toggle("is-on", on);
  }

  /** 蓄力橡皮筋：data = { sx, sy, cx, cy, power }，传 null 隐藏 */
  function setAimOverlay(data: AimOverlayData | null): void {
    if (!data) {
      el["aim-overlay"].classList.remove("is-on");
      return;
    }
    const lines = [el["aim-band"], el["aim-band-shadow"]];
    for (let i = 0; i < lines.length; i++) {
      lines[i].setAttribute("x1", String(data.sx));
      lines[i].setAttribute("y1", String(data.sy));
      lines[i].setAttribute("x2", String(data.cx));
      lines[i].setAttribute("y2", String(data.cy));
    }
    const circles = [el["aim-anchor"], el["aim-knob"], el["aim-knob-core"]];
    for (let i = 0; i < circles.length; i++) {
      const isAnchor = i === 0;
      circles[i].setAttribute("cx", String(isAnchor ? data.sx : data.cx));
      circles[i].setAttribute("cy", String(isAnchor ? data.sy : data.cy));
    }
    // 力度越大，中心颜色越"热"
    const p = data.power;
    el["aim-knob-core"].style.setProperty(
      "fill",
      p > 0.75 ? "#ff4b4b" : p > 0.4 ? "#ff8a3d" : "#ffd23f",
    );
    el["aim-overlay"].classList.add("is-on");
  }

  function setViewMode(mode: string): void {
    el["btn-view-label"].textContent = mode === "follow" ? "俯视" : "跟随";
  }

  function setMuted(muted: boolean): void {
    el["btn-sound"].classList.toggle("is-muted", muted);
  }

  /* ---------- 面板 ---------- */
  function setScreen(name: string, open: boolean): void {
    el["screen-" + name].classList.toggle("is-open", open);
  }

  /** 单洞成绩面板 */
  function showHolePanel(d: HolePanelData): void {
    el["hole-kicker"].textContent = "第 " + d.index + " 洞 · " + d.name + " · 标准杆 " + d.par;
    el["hole-title"].textContent = d.title;
    el["hole-strokes"].textContent = String(d.strokes);
    el["hole-par"].textContent = String(d.par);
    el["hole-total"].textContent = String(d.total);
    el["btn-next"].textContent = d.isLast ? "查看总成绩" : "下一洞";
    setScreen("hole", true);
  }

  /** 总结算面板 */
  function showSummary(d: SummaryData): void {
    el["summary-title"].textContent = "总杆数 " + d.total;
    el["summary-rel"].textContent =
      d.diff === 0
        ? "平标准杆，稳扎稳打！"
        : d.diff < 0
          ? "低于标准杆 " + -d.diff + " 杆，漂亮！"
          : "高于标准杆 " + d.diff + " 杆，再接再厉！";

    const body = el["summary-body"];
    body.textContent = "";
    const addRow = (cells: SummaryCell[], className?: string): void => {
      const tr = document.createElement("tr");
      if (className) tr.className = className;
      for (let i = 0; i < cells.length; i++) {
        const td = document.createElement("td");
        const cell = cells[i];
        if (cell && typeof cell !== "string" && cell.tag) {
          const span = document.createElement("span");
          span.className = "tag " + cell.cls;
          span.textContent = cell.tag;
          td.appendChild(span);
        } else {
          td.textContent = typeof cell === "string" ? cell : String(cell);
        }
        tr.appendChild(td);
      }
      body.appendChild(tr);
    };
    for (let i = 0; i < d.rows.length; i++) {
      const r = d.rows[i];
      const cls = r.diff < 0 ? "is-under" : r.diff > 0 ? "is-over" : "";
      addRow([
        "第 " + (i + 1) + " 洞 " + r.name,
        String(r.par),
        String(r.strokes),
        { tag: r.tag, cls: cls },
      ]);
    }
    const totalCls = d.diff < 0 ? "is-under" : d.diff > 0 ? "is-over" : "";
    addRow(
      ["合计", String(d.parTotal), String(d.total), { tag: formatRelative(d.diff), cls: totalCls }],
      "is-total",
    );

    el["summary-best"].textContent = d.bestText;
    setScreen("summary", true);
  }

  /* ---------- 启动画面 ---------- */
  function setBootStatus(text: string): void {
    el["boot-status"].textContent = text;
  }

  function bootDone(): void {
    el.boot.classList.add("is-done");
  }

  function bootError(message: string): void {
    el["boot-bar"].hidden = true;
    el["boot-status"].textContent = "加载失败";
    el["boot-error"].hidden = false;
    el["boot-error"].textContent = message;
    el["boot-retry"].hidden = false;
  }

  return {
    init: init,
    bind: bind,
    setHudVisible: setHudVisible,
    setHoleInfo: setHoleInfo,
    setStrokes: setStrokes,
    setDistance: setDistance,
    setClub: setClub,
    setClubEnabled: setClubEnabled,
    setPower: setPower,
    setHint: setHint,
    toast: toast,
    hideToast: hideToast,
    flash: flash,
    fade: fade,
    setAimOverlay: setAimOverlay,
    setViewMode: setViewMode,
    setMuted: setMuted,
    setScreen: setScreen,
    showHolePanel: showHolePanel,
    showSummary: showSummary,
    setBootStatus: setBootStatus,
    bootDone: bootDone,
    bootError: bootError,
  };
})();

import { Utils } from "./utils.js";

/* =========================================================
 * 11. UIManager —— HUD 与面板
 *     只负责把状态"画"到 DOM 上，不含玩法逻辑；
 *     所有按钮通过 handlers 回调交给 Game 处理。
 * ========================================================= */

export const UIManager = (() => {
  const el = {};
  let toastTimer = 0;
  let lastDistance = -1,
    lastPower = -1,
    lastStrokes = -1,
    lastTotal = -1;

  function init() {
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
    for (let i = 0; i < ids.length; i++) el[ids[i]] = document.getElementById(ids[i]);
  }

  /** 绑定按钮事件：handlers 由 Game 提供 */
  function bind(handlers) {
    const click = (id, fn) => {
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

    const clubButtons = el["club-bar"].querySelectorAll(".club-btn");
    for (let i = 0; i < clubButtons.length; i++) {
      clubButtons[i].addEventListener("click", function (e) {
        e.preventDefault();
        handlers.onClub(this.getAttribute("data-club"));
      });
    }
  }

  /* ---------- HUD ---------- */
  function setHudVisible(visible) {
    el.hud.classList.toggle("is-on", visible);
  }

  function setHoleInfo(index, par) {
    el["hud-hole"].textContent = "第 " + index + " 洞";
    el["hud-par"].textContent = String(par);
  }

  function bump(node) {
    // 数字变化时的小动画
    node.classList.remove("is-bump");
    void node.offsetWidth;
    node.classList.add("is-bump");
  }

  function setStrokes(strokes, total) {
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

  function setDistance(meters) {
    const d = Math.round(meters);
    if (d === lastDistance) return;
    lastDistance = d;
    el["hud-dist"].textContent = d + " m";
  }

  function setClub(clubId) {
    const buttons = el["club-bar"].querySelectorAll(".club-btn");
    for (let i = 0; i < buttons.length; i++) {
      buttons[i].setAttribute(
        "aria-checked",
        buttons[i].getAttribute("data-club") === clubId ? "true" : "false",
      );
    }
  }

  /** 球杆按钮是否可点（球在运动时锁定） */
  function setClubEnabled(enabled) {
    const buttons = el["club-bar"].querySelectorAll(".club-btn");
    for (let i = 0; i < buttons.length; i++) buttons[i].disabled = !enabled;
  }

  function setPower(power) {
    const p = Math.round(Utils.clamp(power, 0, 1) * 100);
    if (p === lastPower) return;
    lastPower = p;
    el["power-fill"].style.transform = "scaleX(" + p / 100 + ")";
    el["power-value"].textContent = p + "%";
  }

  function setHint(text, visible) {
    if (text) el["hint-text"].textContent = text;
    el.hint.classList.toggle("is-dim", !visible);
  }

  /** 屏幕中上方的事件提示 */
  function toast(title, sub, tone, duration) {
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

  function hideToast() {
    window.clearTimeout(toastTimer);
    el.toast.classList.remove("is-on");
  }

  /** 全屏闪光 */
  function flash(color) {
    el.flash.style.background = color;
    el.flash.classList.remove("is-on");
    void el.flash.offsetWidth;
    el.flash.classList.add("is-on");
  }

  function fade(on) {
    el.fade.classList.toggle("is-on", on);
  }

  /** 蓄力橡皮筋：data = { sx, sy, cx, cy, power }，传 null 隐藏 */
  function setAimOverlay(data) {
    if (!data) {
      el["aim-overlay"].classList.remove("is-on");
      return;
    }
    const lines = [el["aim-band"], el["aim-band-shadow"]];
    for (let i = 0; i < lines.length; i++) {
      lines[i].setAttribute("x1", data.sx);
      lines[i].setAttribute("y1", data.sy);
      lines[i].setAttribute("x2", data.cx);
      lines[i].setAttribute("y2", data.cy);
    }
    const circles = [el["aim-anchor"], el["aim-knob"], el["aim-knob-core"]];
    for (let i = 0; i < circles.length; i++) {
      const isAnchor = i === 0;
      circles[i].setAttribute("cx", isAnchor ? data.sx : data.cx);
      circles[i].setAttribute("cy", isAnchor ? data.sy : data.cy);
    }
    // 力度越大，中心颜色越"热"
    const p = data.power;
    el["aim-knob-core"].style.fill = p > 0.75 ? "#ff4b4b" : p > 0.4 ? "#ff8a3d" : "#ffd23f";
    el["aim-overlay"].classList.add("is-on");
  }

  function setViewMode(mode) {
    el["btn-view-label"].textContent = mode === "follow" ? "俯视" : "跟随";
  }

  function setMuted(muted) {
    el["btn-sound"].classList.toggle("is-muted", muted);
  }

  /* ---------- 面板 ---------- */
  function setScreen(name, open) {
    el["screen-" + name].classList.toggle("is-open", open);
  }

  /** 单洞成绩面板 */
  function showHolePanel(d) {
    el["hole-kicker"].textContent = "第 " + d.index + " 洞 · " + d.name + " · 标准杆 " + d.par;
    el["hole-title"].textContent = d.title;
    el["hole-strokes"].textContent = String(d.strokes);
    el["hole-par"].textContent = String(d.par);
    el["hole-total"].textContent = String(d.total);
    el["btn-next"].textContent = d.isLast ? "查看总成绩" : "下一洞";
    setScreen("hole", true);
  }

  /** 总结算面板 */
  function showSummary(d) {
    el["summary-title"].textContent = "总杆数 " + d.total;
    el["summary-rel"].textContent =
      d.diff === 0
        ? "平标准杆，稳扎稳打！"
        : d.diff < 0
          ? "低于标准杆 " + -d.diff + " 杆，漂亮！"
          : "高于标准杆 " + d.diff + " 杆，再接再厉！";

    const body = el["summary-body"];
    body.textContent = "";
    const addRow = (cells, className) => {
      const tr = document.createElement("tr");
      if (className) tr.className = className;
      for (let i = 0; i < cells.length; i++) {
        const td = document.createElement("td");
        if (cells[i] && cells[i].tag) {
          const span = document.createElement("span");
          span.className = "tag " + cells[i].cls;
          span.textContent = cells[i].tag;
          td.appendChild(span);
        } else {
          td.textContent = cells[i];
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
      [
        "合计",
        String(d.parTotal),
        String(d.total),
        { tag: Utils.formatRelative(d.diff), cls: totalCls },
      ],
      "is-total",
    );

    el["summary-best"].textContent = d.bestText;
    setScreen("summary", true);
  }

  /* ---------- 启动画面 ---------- */
  function setBootStatus(text) {
    el["boot-status"].textContent = text;
  }

  function bootDone() {
    el.boot.classList.add("is-done");
  }

  function bootError(message) {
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

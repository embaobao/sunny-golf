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

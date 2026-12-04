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
  [key: string]:
    | AttrValue
    | Partial<CSSStyleDeclaration>
    | Record<string, AttrValue>
    | Events
    | undefined;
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

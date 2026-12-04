/** 按 id 取页面元素；缺少时直接抛错（静态标记在 index.html 里） */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error("缺少页面元素 #" + id);
  return el as T;
}

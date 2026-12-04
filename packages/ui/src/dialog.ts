import { createButton } from "./button";
import { type Child, h } from "./dom";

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
export function createDialog({
  title,
  description,
  content,
  closeLabel = "关闭",
  onClose,
}: DialogOptions): DialogHandle {
  const id = ++sequence;
  const titleId = "dialog-title-" + id;
  const descriptionId = "dialog-description-" + id;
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
    description
      ? h(
          "p",
          {
            id: descriptionId,
            class: "mb-3 text-[14px] leading-[1.6] font-semibold text-ink-soft",
          },
          description,
        )
      : null,
    content,
    closeLabel
      ? h(
          "div",
          { class: "mt-4 flex justify-end" },
          createButton({
            label: closeLabel,
            variant: "ghost",
            size: "md",
            onClick: () => el.close(),
          }),
        )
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

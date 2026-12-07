import { ChangeEvent, KeyboardEvent } from "react";
import {
  autoBullet,
  continueBulletList,
  removeEmptyBullet,
} from "@shared/vault/description-bullets";

interface BulletTextField {
  onChange: (
    event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>
  ) => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

/**
 * Bullet typing for a plain multi-line text (a description, the summary; #598): `* ` or `- ` at
 * a line start becomes `• ` at once (typed, not pasted), Enter continues the list, Enter or
 * Backspace on an empty bullet ends it. The text stays plain; `onText` receives every change.
 */
export function useBulletTextField(
  value: string,
  onText: (text: string) => void
): BulletTextField {
  function setText(
    target: HTMLTextAreaElement,
    text: string,
    caret: number
  ): void {
    onText(text);
    requestAnimationFrame(() => target.setSelectionRange(caret, caret));
  }

  return {
    onChange: (event) => {
      const target = event.target as HTMLTextAreaElement;
      const native = event.nativeEvent as InputEvent;
      if (native.inputType === "insertText" && native.data === " ") {
        const bulleted = autoBullet(target.value, target.selectionStart);
        if (bulleted !== null) {
          setText(target, bulleted, target.selectionStart);
          return;
        }
      }
      onText(target.value);
    },
    onKeyDown: (event) => {
      const target = event.target as HTMLTextAreaElement;
      if (
        event.nativeEvent.isComposing ||
        event.shiftKey ||
        target.selectionStart !== target.selectionEnd
      ) {
        return;
      }
      let next: { text: string; caret: number } | null = null;
      if (event.key === "Backspace") {
        next = removeEmptyBullet(value, target.selectionStart);
      } else if (event.key === "Enter") {
        next = continueBulletList(value, target.selectionStart);
      }
      if (next) {
        event.preventDefault();
        setText(target, next.text, next.caret);
      }
    },
  };
}

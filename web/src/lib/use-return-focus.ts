import { useRef } from "react";

type FocusHandlers = { onOpenAutoFocus?: (event: Event) => void; onCloseAutoFocus?: (event: Event) => void };

/**
 * Closing a dialog puts focus back on what opened it. Radix only does so for dialogs
 * with their own trigger; most of ours open from a row, a menu or a shortcut.
 */
export function useReturnFocus({ onOpenAutoFocus, onCloseAutoFocus }: FocusHandlers): Required<FocusHandlers> {
  const opener = useRef<HTMLElement | null>(null);
  return {
    onOpenAutoFocus: event => {
      const active = document.activeElement, menu = active?.closest('[role="menu"]')?.getAttribute("aria-labelledby");
      // A menu item is gone by the time the dialog closes; its button is still there.
      const target = menu ? document.getElementById(menu) : active;
      opener.current = target instanceof HTMLElement && target !== document.body ? target : null;
      onOpenAutoFocus?.(event);
    },
    onCloseAutoFocus: event => {
      onCloseAutoFocus?.(event);
      if (event.defaultPrevented || !opener.current?.isConnected) return;
      event.preventDefault();
      opener.current.focus({ preventScroll: true });
    },
  };
}

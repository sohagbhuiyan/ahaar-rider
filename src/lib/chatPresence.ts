/**
 * Which order's chat is on screen right now, so a `chat.message` push can refresh it
 * instead of showing a banner (docs/chat-api.md, "Push"). Registered by `useOrderChat`
 * while its screen is focused. Pure module: no imports, unit-tested in node.
 */

interface OpenChat {
  orderId: number;
  refresh: () => void;
}

let open: OpenChat | null = null;

/** Mark this order's chat as on screen. Returns the unregister (a no-op if another chat took over). */
export function registerOpenChat(orderId: number, refresh: () => void): () => void {
  const entry: OpenChat = { orderId, refresh };
  open = entry;
  return () => {
    if (open === entry) open = null;
  };
}

export function isChatOpen(orderId: number | null | undefined): boolean {
  return orderId != null && open?.orderId === orderId;
}

/** Refresh the open chat if it is this order's. `false` when that chat is not on screen. */
export function refreshOpenChat(orderId: number | null | undefined): boolean {
  if (!open || !isChatOpen(orderId)) return false;
  open.refresh();
  return true;
}

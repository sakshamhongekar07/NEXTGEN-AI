import type { ChatMessage } from '../shared/chatTypes.ts';

export interface FrameBatcher {
  schedule: () => void;
  flushPending: () => boolean;
  cancel: () => void;
  isPending: () => boolean;
}

type FrameHandle = ReturnType<typeof setTimeout> | number;

/**
 * Coalesces rapid token-stream chunks to at most one UI commit per animation frame,
 * while guaranteeing immediate synchronous flush on stream completion or metadata events.
 */
export function createFrameBatcher(
  onFlush: () => void,
  scheduleFrame?: (cb: () => void) => FrameHandle,
  cancelFrame?: (handle: FrameHandle) => void
): FrameBatcher {
  let pending = false;
  let handle: FrameHandle | null = null;

  const sched =
    scheduleFrame ??
    ((cb: () => void): FrameHandle => {
      if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
        return window.requestAnimationFrame(() => cb());
      }
      return setTimeout(cb, 16);
    });

  const cancelFn =
    cancelFrame ??
    ((id: FrameHandle) => {
      if (typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
        window.cancelAnimationFrame(id as number);
      } else {
        clearTimeout(id as ReturnType<typeof setTimeout>);
      }
    });

  return {
    schedule() {
      if (pending) return;
      pending = true;
      handle = sched(() => {
        pending = false;
        handle = null;
        onFlush();
      });
    },
    flushPending() {
      if (!pending) return false;
      if (handle !== null) {
        cancelFn(handle);
        handle = null;
      }
      pending = false;
      onFlush();
      return true;
    },
    cancel() {
      if (handle !== null) {
        cancelFn(handle);
        handle = null;
      }
      pending = false;
    },
    isPending() {
      return pending;
    },
  };
}

/**
 * Updates only the target streaming message object while preserving exact object identity
 * for all historical messages so memoized rows never re-render or re-parse markdown.
 */
export function patchStreamingMessageInList(
  list: ChatMessage[],
  messageId: string,
  patch: Partial<ChatMessage>
): ChatMessage[] {
  const index = list.findIndex((m) => m.id === messageId);
  if (index === -1) return list;

  const target = list[index];
  const next = list.slice();
  next[index] = { ...target, ...patch };
  return next;
}

/**
 * Determines whether the chat viewport is currently anchored near the bottom
 * so streaming updates do not hijack scroll position if the user scrolled up to read.
 */
export function shouldAutoScrollToBottom(
  metrics: { scrollHeight: number; scrollTop: number; clientHeight: number },
  thresholdPx = 140
): boolean {
  const distanceFromBottom = metrics.scrollHeight - (metrics.scrollTop + metrics.clientHeight);
  return distanceFromBottom <= thresholdPx;
}

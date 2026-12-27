import { create } from 'zustand';

/**
 * Whether the server can be reached, judged by the app's own requests: open
 * screens ask for news all the time, so this notices a dead mobile connection
 * within seconds, also when the phone still shows signal bars.
 */
interface ConnectionState {
  offline: boolean;
}

export const useConnectionStore = create<ConnectionState>(() => ({ offline: false }));

/** One lost request is normal while driving; two in a row is a lost connection. */
const FAILURES_BEFORE_OFFLINE = 2;

let failures = 0;
const listeners = new Set<() => void>();

export function requestFailedToConnect(): void {
  failures += 1;
  if (failures >= FAILURES_BEFORE_OFFLINE && !useConnectionStore.getState().offline) {
    useConnectionStore.setState({ offline: true });
  }
}

export function serverAnswered(): void {
  failures = 0;
  if (!useConnectionStore.getState().offline) return;
  useConnectionStore.setState({ offline: false });
  listeners.forEach((listener) => listener());
}

/** Called once each time the connection comes back. */
export function onReconnected(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

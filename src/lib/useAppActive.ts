import { useEffect, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';

/** The app is in the foreground (Android reports `unknown` before the first change). */
export function useAppActive(): boolean {
  const [active, setActive] = useState(AppState.currentState !== 'background');
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state: AppStateStatus) => setActive(state === 'active'));
    return () => sub.remove();
  }, []);
  return active;
}

import { create } from 'zustand';

export type AuthSheet = 'login' | 'register';

interface AuthSheetRequestState {
  /** A sheet the gateway should open the next time it is on screen. */
  requested: AuthSheet | null;
  request: (sheet: AuthSheet) => void;
  clear: () => void;
}

/**
 * Lets a screen pushed above the gateway (verify-email's "use a different
 * email") ask for a sign-in / registration sheet before going back to it.
 * The gateway consumes the request when it regains focus.
 */
export const useAuthSheetRequest = create<AuthSheetRequestState>((set) => ({
  requested: null,
  request: (sheet) => set({ requested: sheet }),
  clear: () => set({ requested: null }),
}));

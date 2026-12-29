import { create } from 'zustand';

import { SUBSCRIPTION_EXPIRED_CODE } from './subscription';

/**
 * Why this device was just signed out, when the server said: today only a
 * lapsed subscription. The sign-in screen shows it. Memory only — it is for
 * the screen that follows the sign-out, not for the next app start.
 */
export const useSignOutNotice = create<{ message: string | null; clear: () => void }>((set) => ({
  message: null,
  clear: () => set({ message: null }),
}));

/** Keeps the server's reason for ending the session, if it is one the sign-in screen repeats. */
export function noteSignOutReason(reason: { code?: unknown; message?: unknown } | null | undefined): void {
  if (reason?.code !== SUBSCRIPTION_EXPIRED_CODE || typeof reason.message !== 'string') return;
  useSignOutNotice.setState({ message: reason.message });
}

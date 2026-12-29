import { useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { create } from 'zustand';

/**
 * Whether the renewal notice was closed. Memory only, on purpose: it stays
 * closed while the user moves between screens, comes back when the app is
 * restarted, and the dashboards bring it back each time they are opened.
 */
export const useSubscriptionNotice = create<{ hidden: boolean; hide: () => void; show: () => void }>((set) => ({
  hidden: false,
  hide: () => set({ hidden: true }),
  show: () => set({ hidden: false }),
}));

/** Call from a dashboard: opening it shows the renewal notice again. */
export function useShowSubscriptionNoticeOnFocus(): void {
  const show = useSubscriptionNotice((state) => state.show);
  useFocusEffect(
    useCallback(() => {
      show();
    }, [show]),
  );
}

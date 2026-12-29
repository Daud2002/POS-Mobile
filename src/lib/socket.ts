import { io, Socket } from 'socket.io-client';
import { apiClient } from '@/api/client';
import { getSocketUrl } from '@/lib/apiBase';
import { noteSignOutReason } from '@/lib/signOutNotice';

export const RealtimeEvents = {
  orderCreated: 'order:created',
  orderItemsAdded: 'order:items_added',
  /** Lines struck off while the kitchen was still cooking them: `{ order, removedItems }`. */
  orderItemsRemoved: 'order:items_removed',
  orderUpdated: 'order:updated',
  tableUpdated: 'table:updated',
  draftUpdated: 'draft:updated',
  /** Cashier drawers opening, closing, and being handed to the owner. */
  shiftOpened: 'shift:opened',
  shiftClosed: 'shift:closed',
  shiftCollected: 'shift:collected',
  /** Ingredient counts moved (stock-in, adjust, or a settled order): `{ itemIds }`. */
  inventoryUpdated: 'inventory:updated',
  /** The account or its whole store was deactivated; sign out now. */
  sessionRevoked: 'session:revoked',
} as const;

let socket: Socket | null = null;

/**
 * One shared connection for the app.
 *
 * The server authenticates the handshake and derives room membership itself,
 * so there is nothing to subscribe to from here — the client only listens.
 */
export function getSocket(): Socket {
  if (socket) return socket;

  socket = io(`${getSocketUrl()}/realtime`, {
    transports: ['websocket'], // RN has no long-polling fallback worth using
    auth: { token: apiClient.getToken() },
    reconnection: true,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });

  // Access tokens last 30 minutes, so a reconnect must present the CURRENT
  // one. Without this a device left on overnight silently stops receiving
  // orders — the worst failure mode for a kitchen.
  socket.io.on('reconnect_attempt', () => {
    if (socket) socket.auth = { token: apiClient.getToken() };
  });

  // Sign out at once rather than when the next request bounces. The socket is
  // dropped too, so the next sign-in on this device connects with its own
  // token instead of retrying the revoked one.
  socket.on(RealtimeEvents.sessionRevoked, (reason?: { code?: string; message?: string }) => {
    // A lapsed subscription comes with a reason for the sign-in screen.
    noteSignOutReason(reason);
    disconnectSocket();
    apiClient.expireSession();
  });

  return socket;
}

export function disconnectSocket() {
  socket?.disconnect();
  socket = null;
}

import { apiClient } from '../client';
import type { ChatMessage, ChatSendPayload, ChatThread } from '../types';

/**
 * Customer ↔ rider chat on a bike job (ahaar-backend docs/chat-api.md). Errors carry a
 * stable `reason` (`chat_read_only`, `chat_closed`, `not_participant`, `rate_limited`, ...).
 * Only `useOrderChat` should call this: it owns the transport.
 */
export const riderChatService = {
  /** Messages after `afterId` (all when omitted), oldest first. Also marks them read. */
  getThread: async (orderId: number, afterId?: number | null): Promise<ChatThread> => {
    const { data } = await apiClient.get<{ data: ChatThread }>(`/rider/orders/${orderId}/chat`, {
      params: afterId ? { after_id: afterId } : undefined,
    });
    return data.data;
  },

  /** Idempotent per `client_id`: a retry returns the original message. */
  send: async (orderId: number, payload: ChatSendPayload): Promise<ChatMessage> => {
    const { data } = await apiClient.post<{ data: ChatMessage }>(`/rider/orders/${orderId}/chat`, payload);
    return data.data;
  },

  /** Move the read position without fetching (never moves it backwards). */
  markRead: async (orderId: number, lastReadId: number): Promise<void> => {
    await apiClient.post(`/rider/orders/${orderId}/chat/read`, { last_read_id: lastReadId });
  },
};

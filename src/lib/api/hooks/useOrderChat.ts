import { useQueryClient } from '@tanstack/react-query';
import { useIsFocused } from 'expo-router';
import { useCallback, useEffect, useReducer, useRef } from 'react';

import {
  canSend as chatCanSend,
  chatErrorEffect,
  chatReducer,
  initialChatModel,
  isExpired,
  keepsFailedBubble,
  newClientId,
  pendingBubble,
  pollIntervalMs,
  readChatSummary,
  shouldPoll,
  type ChatErrorEffect,
} from '../../chat';
import { registerOpenChat } from '../../chatPresence';
import { useAppActive } from '../../useAppActive';
import { errorReason, errorStatus, extractErrorMessage } from '../client';
import { queryKeys } from '../queryKeys';
import { riderChatService } from '../services/riderChatService';
import type { ChatMeta, ChatSendPayload, ChatTemplate, Job, Offer } from '../types';

export type ChatSendResult =
  | { outcome: 'sent' }
  /** Kept as a "not sent" bubble with retry. */
  | { outcome: 'failed' }
  /** Refused for good (rate limit, invalid, chat no longer open): the bubble is gone, put the text back. */
  | { outcome: 'rejected'; effect: ChatErrorEffect }
  /** Nothing sent (empty, or the chat can't take messages). */
  | { outcome: 'skipped' };

export type ChatInput = { text: string } | { template: ChatTemplate };

function toEffect(error: unknown): ChatErrorEffect {
  return chatErrorEffect(errorReason(error), errorStatus(error), extractErrorMessage(error));
}

/**
 * The customer chat for one bike job (docs/chat-api.md). Owns the transport, so a
 * realtime channel can replace it later without touching the screen:
 *
 * - loads the thread when the screen is focused and the app is in front, then polls
 *   `after_id` every `meta.poll_seconds` while both hold, until the chat closes;
 * - sends optimistically with a `client_id` (retry reuses it, the server dedupes);
 * - maps error `reason`s to the thread's phase (`read_only`, `closed`, `gone`, ...);
 * - keeps the job's `chat.unread` badge at 0 after each read (GET marks read);
 * - tells push handling which chat is on screen (lib/chatPresence).
 */
export function useOrderChat(orderId: number) {
  const qc = useQueryClient();
  const focused = useIsFocused();
  const appActive = useAppActive();
  const [model, dispatch] = useReducer(chatReducer, initialChatModel);

  // The poll cursor: the last id a GET returned. Sends never move it, so a customer
  // message that landed just before mine is never skipped.
  const cursor = useRef(0);
  const inFlight = useRef(false);
  const mounted = useRef(true);
  const bubblesRef = useRef(model.bubbles);
  useEffect(() => {
    bubblesRef.current = model.bubbles;
  });
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const patchJobChat = useCallback(
    (meta: ChatMeta) => {
      qc.setQueryData<Offer | Job>(queryKeys.orders.detail(orderId), (cur) => {
        if (!cur || (cur as Job).kind !== 'order') return cur;
        const job = cur as Job;
        const chat = readChatSummary(job.chat, meta);
        return chat === job.chat ? job : { ...job, chat };
      });
    },
    [qc, orderId],
  );

  const applyError = useCallback(
    (effect: ChatErrorEffect) => {
      dispatch({ type: 'error', effect });
      // The job moved on (finished, closed, reassigned): let its screen show the truth.
      if (effect.kind !== 'transient' && effect.kind !== 'rate_limited' && effect.kind !== 'invalid') {
        qc.invalidateQueries({ queryKey: queryKeys.orders.detail(orderId) });
      }
    },
    [qc, orderId],
  );

  /** One read: everything after the cursor. Skipped while another is on its way. */
  const pull = useCallback(async () => {
    if (!orderId || inFlight.current) return;
    inFlight.current = true;
    try {
      const thread = await riderChatService.getThread(orderId, cursor.current || null);
      if (!mounted.current) return;
      for (const m of thread.messages) if (m.id > cursor.current) cursor.current = m.id;
      dispatch({ type: 'thread', messages: thread.messages, meta: thread.meta });
      patchJobChat(thread.meta);
    } catch (error) {
      if (mounted.current) applyError(toEffect(error));
    } finally {
      inFlight.current = false;
    }
  }, [orderId, patchJobChat, applyError]);

  // On screen and in front: read now (first load, back from another screen or the background).
  const live = focused && appActive;
  useEffect(() => {
    if (live) void pull();
  }, [live, pull]);

  // Then poll while the thread can still change.
  const { phase } = model;
  const closesAt = model.meta?.closes_at ?? null;
  const intervalMs = pollIntervalMs(model.meta?.poll_seconds);
  useEffect(() => {
    const due = () => shouldPoll({ focused, appActive, phase, closesAt, now: Date.now() });
    const expire = () => {
      if ((phase === 'open' || phase === 'read_only') && isExpired(closesAt, Date.now())) dispatch({ type: 'expired' });
    };
    if (!due()) {
      expire();
      return;
    }
    const timer = setInterval(() => {
      if (due()) void pull();
      else {
        clearInterval(timer);
        expire();
      }
    }, intervalMs);
    return () => clearInterval(timer);
  }, [focused, appActive, phase, closesAt, intervalMs, pull]);

  // A `chat.message` push for this order refreshes the thread instead of showing a banner.
  useEffect(() => {
    if (!focused || !orderId) return;
    return registerOpenChat(orderId, () => void pull());
  }, [focused, orderId, pull]);

  const deliver = useCallback(
    async (payload: ChatSendPayload): Promise<ChatSendResult> => {
      try {
        const message = await riderChatService.send(orderId, payload);
        if (mounted.current) dispatch({ type: 'sent', message });
        return { outcome: 'sent' };
      } catch (error) {
        const effect = toEffect(error);
        if (!mounted.current) return { outcome: 'failed' };
        if (keepsFailedBubble(effect)) {
          dispatch({ type: 'send_failed', clientId: payload.client_id });
          return { outcome: 'failed' };
        }
        dispatch({ type: 'dropped', clientId: payload.client_id });
        applyError(effect);
        return { outcome: 'rejected', effect };
      }
    },
    [orderId, applyError],
  );

  const sendable = chatCanSend(model);

  /** Free text or a quick reply. Shows at once, confirmed (or marked "not sent") when the server answers. */
  const send = useCallback(
    (input: ChatInput): Promise<ChatSendResult> => {
      const text = 'text' in input ? input.text.trim() : input.template.text;
      if (!sendable || !text) return Promise.resolve({ outcome: 'skipped' });
      const client_id = newClientId();
      const payload: ChatSendPayload =
        'text' in input ? { body: text, client_id } : { template_code: input.template.code, client_id };
      dispatch({ type: 'queued', bubble: pendingBubble(payload, text, new Date().toISOString()) });
      return deliver(payload);
    },
    [sendable, deliver],
  );

  /** Send a "not sent" bubble again, with the same `client_id`. */
  const retry = useCallback(
    (clientId: string): Promise<ChatSendResult> => {
      const bubble = bubblesRef.current.find((b) => b.id == null && b.client_id === clientId);
      if (!bubble?.outbox || bubble.status !== 'failed' || !sendable) return Promise.resolve({ outcome: 'skipped' });
      dispatch({ type: 'retrying', clientId });
      return deliver(bubble.outbox);
    },
    [sendable, deliver],
  );

  return {
    phase: model.phase,
    bubbles: model.bubbles,
    meta: model.meta,
    templates: model.meta?.templates ?? [],
    otherLastReadId: model.meta?.other_last_read_id ?? null,
    errorMessage: model.errorMessage,
    canSend: sendable,
    send,
    retry,
    /** Read now (pull-to-refresh, "Try again" after a failed first load). */
    refresh: pull,
  };
}

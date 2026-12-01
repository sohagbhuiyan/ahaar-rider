import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';

import { ChatComposer } from '@/components/chat/ChatComposer';
import { MessageBubble } from '@/components/chat/MessageBubble';
import { QuickReplies } from '@/components/chat/QuickReplies';
import { RequireSession } from '@/components/session/RequireSession';
import { Badge, ErrorState, LoadingSpinner } from '@/components/ui';
import { useOrderChat, type ChatSendResult } from '@/lib/api/hooks/useOrderChat';
import { useOrder } from '@/lib/api/hooks/useRiderDeliveries';
import { isJob } from '@/lib/api/services/riderDeliveryService';
import type { ChatTemplate } from '@/lib/api/types';
import { composerBanner, composerInfo, DEFAULT_MAX_LENGTH, firstName, type ChatBubble, type ChatPhase } from '@/lib/chat';
import { formatClock } from '@/lib/doorstep';

const PHASE_BADGE: Partial<Record<ChatPhase, string>> = {
  read_only: 'READ-ONLY',
  closed: 'CLOSED',
  unavailable: 'UNAVAILABLE',
};

export default function OrderChatScreen() {
  return (
    <RequireSession>
      <OrderChatContent />
    </RequireSession>
  );
}

function OrderChatContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Number(id) || 0;

  const chat = useOrderChat(orderId);
  const { data: order } = useOrder(orderId || null);
  const job = isJob(order) ? order : null;
  const name = chat.meta?.counterpart.name ?? firstName(job?.customer.name) ?? 'Customer';
  const maxLength = chat.meta?.max_length ?? DEFAULT_MAX_LENGTH;

  const [draft, setDraft] = useState('');
  const listRef = useRef<FlatList<ChatBubble>>(null);
  // Inverted list: newest first, so the thread sits at the bottom and grows upwards.
  const rows = useMemo(() => [...chat.bubbles].reverse(), [chat.bubbles]);

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(`/order/${orderId}`);
  }, [router, orderId]);

  // Reassigned to another rider: say so once and leave (the job screen shows the rest).
  const left = useRef(false);
  const { phase, errorMessage } = chat;
  useEffect(() => {
    if (phase !== 'gone' || left.current) return;
    left.current = true;
    toast.error(errorMessage ?? 'This order is no longer assigned to you.');
    leave();
  }, [phase, errorMessage, leave]);

  const scrollToNewest = () => listRef.current?.scrollToOffset({ offset: 0, animated: true });

  /** A refused send: say why, and give free text back to the composer. */
  const settle = (result: ChatSendResult, text?: string) => {
    if (result.outcome !== 'rejected') return;
    const { effect } = result;
    if (effect.kind === 'rate_limited' || effect.kind === 'invalid') toast.error(effect.message);
    if (text) setDraft((cur) => (cur.trim() ? cur : text));
  };

  const sendDraft = () => {
    const text = draft;
    if (!composerInfo(text, maxLength).sendable) return;
    setDraft('');
    scrollToNewest();
    void chat.send({ text }).then((r) => settle(r, text));
  };

  const sendTemplate = (template: ChatTemplate) => {
    scrollToNewest();
    void chat.send({ template }).then((r) => settle(r));
  };

  // Stable, so the memoised bubbles don't re-render on every poll.
  const { retry: retrySend } = chat;
  const retry = useCallback(
    (clientId: string) => {
      void retrySend(clientId).then((r) => {
        if (r.outcome === 'rejected' && (r.effect.kind === 'rate_limited' || r.effect.kind === 'invalid')) toast.error(r.effect.message);
      });
    },
    [retrySend],
  );

  const banner = composerBanner(chat.phase, formatClock(chat.meta?.closes_at));
  const badge = PHASE_BADGE[chat.phase];

  let body: React.ReactNode;
  if (chat.phase === 'loading') {
    body = <LoadingSpinner label="Loading chat…" className="flex-1" />;
  } else if (chat.phase === 'error') {
    body = <ErrorState message={chat.errorMessage ?? undefined} onRetry={() => void chat.refresh()} className="flex-1" />;
  } else if (rows.length === 0) {
    body = (
      <View className="flex-1 items-center justify-center p-8">
        <Text className="text-3xl">💬</Text>
        <Text className="mt-3 text-center text-base font-bold text-text-primary">
          {chat.canSend ? `Message ${name}` : 'No messages'}
        </Text>
        {chat.canSend ? (
          <Text className="mt-1 text-center text-sm text-text-secondary">Tap a quick reply below: one tap sends it.</Text>
        ) : null}
      </View>
    );
  } else {
    body = (
      <FlatList
        ref={listRef}
        data={rows}
        inverted
        keyExtractor={(b) => b.key}
        renderItem={({ item }) => (
          <MessageBubble bubble={item} otherLastReadId={chat.otherLastReadId} onRetry={retry} />
        )}
        contentContainerStyle={{ padding: 12, gap: 8 }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      />
    );
  }

  return (
    <KeyboardAvoidingView className="flex-1 bg-surface-muted" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <SafeAreaView className="flex-1" edges={['top']}>
        <View className="flex-row items-center gap-3 border-b border-border bg-surface px-5 pb-3 pt-2">
          <Pressable
            onPress={leave}
            accessibilityRole="button"
            accessibilityLabel="Back"
            className="h-9 w-9 items-center justify-center rounded-full border border-border bg-surface-muted"
          >
            <Text className="text-base font-bold text-text-primary">←</Text>
          </Pressable>
          <View className="flex-1">
            <Text className="text-lg font-black text-text-primary" numberOfLines={1}>
              {name}
            </Text>
            <Text className="text-xs font-bold text-text-muted">Order #{order?.order_number ?? orderId}</Text>
          </View>
          {badge ? <Badge label={badge} variant="muted" /> : null}
        </View>

        {body}

        <View className="border-t border-border bg-surface" style={{ paddingBottom: Math.max(insets.bottom, 8) }}>
          {banner ? (
            <View className="mx-3 mt-3 rounded-2xl border border-border bg-surface-muted px-4 py-3">
              <Text className="text-center text-sm font-semibold text-text-secondary">{banner}</Text>
            </View>
          ) : chat.phase === 'open' ? (
            <>
              <QuickReplies templates={chat.templates} disabled={!chat.canSend} onPick={sendTemplate} />
              <ChatComposer value={draft} onChange={setDraft} onSend={sendDraft} maxLength={maxLength} disabled={!chat.canSend} />
            </>
          ) : null}
        </View>
      </SafeAreaView>
    </KeyboardAvoidingView>
  );
}

import { memo } from 'react';
import { Pressable, Text, View } from 'react-native';

import { bubbleTick, type BubbleTick, type ChatBubble } from '@/lib/chat';
import { formatClock } from '@/lib/doorstep';
import { cn } from '@/lib/utils';

const TICK_LABEL: Record<BubbleTick, string> = {
  sending: 'Sending…',
  sent: '✓',
  seen: '✓✓ Seen',
  failed: 'Not sent',
};

interface Props {
  bubble: ChatBubble;
  otherLastReadId: number | null;
  onRetry?: (clientId: string) => void;
}

/** One message: mine on the right (brand), theirs on the left; time and tick underneath. */
export const MessageBubble = memo(function MessageBubble({ bubble, otherLastReadId, onRetry }: Props) {
  const tick = bubbleTick(bubble, otherLastReadId);
  const failed = tick === 'failed';
  const time = formatClock(bubble.created_at);
  const meta = [time, tick ? TICK_LABEL[tick] : null].filter(Boolean).join('  ');

  const body = (
    <View
      className={cn(
        'max-w-[82%] rounded-2xl px-3.5 py-2.5',
        bubble.mine ? 'self-end rounded-br-md bg-brand-100 border border-brand-200' : 'self-start rounded-bl-md bg-surface border border-border',
        failed && 'border-danger bg-danger-soft',
        tick === 'sending' && 'opacity-70',
      )}
    >
      <Text className="text-[15px] leading-5 text-text-primary">{bubble.text}</Text>
      <Text
        className={cn(
          'mt-1 text-[11px]',
          bubble.mine ? 'text-right' : 'text-left',
          failed ? 'font-bold text-danger' : tick === 'seen' ? 'font-semibold text-info' : 'text-text-muted',
        )}
      >
        {meta}
        {failed ? '  · Tap to retry' : ''}
      </Text>
    </View>
  );

  if (failed && bubble.client_id && onRetry) {
    const clientId = bubble.client_id;
    return (
      <Pressable
        onPress={() => onRetry(clientId)}
        accessibilityRole="button"
        accessibilityLabel={`Message not sent: ${bubble.text}. Tap to retry.`}
        className="active:opacity-70"
      >
        {body}
      </Pressable>
    );
  }
  return body;
});

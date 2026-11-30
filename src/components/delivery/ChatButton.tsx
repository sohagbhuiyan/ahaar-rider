import { Text, View } from 'react-native';

import { Button } from '@/components/ui';
import type { ChatSummary } from '@/lib/api/types';

/** Opens the customer chat; the badge is the job's `chat.unread` (no extra request). */
export function ChatButton({ chat, onPress, className }: { chat: ChatSummary; onPress: () => void; className?: string }) {
  const unread = Math.max(0, chat.unread);
  const label = chat.state === 'open' ? 'Chat with customer' : 'View chat';
  return (
    <Button
      label={label}
      variant="secondary"
      size="md"
      className={className}
      left={<Text>💬</Text>}
      right={
        unread > 0 ? (
          <View className="min-w-6 h-6 items-center justify-center rounded-full bg-danger px-1.5" accessibilityLabel={`${unread} unread`}>
            <Text className="text-xs font-black text-text-inverse">{unread > 99 ? '99+' : unread}</Text>
          </View>
        ) : null
      }
      accessibilityLabel={unread > 0 ? `${label}, ${unread} unread` : label}
      onPress={onPress}
    />
  );
}

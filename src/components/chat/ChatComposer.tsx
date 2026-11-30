import { Pressable, Text, TextInput, View } from 'react-native';

import { composerInfo } from '@/lib/chat';
import { colors } from '@/lib/theme';
import { cn } from '@/lib/utils';

interface Props {
  value: string;
  onChange: (text: string) => void;
  onSend: () => void;
  maxLength: number;
  disabled?: boolean;
}

/** Free text, up to `maxLength` characters; the counter appears near the limit. */
export function ChatComposer({ value, onChange, onSend, maxLength, disabled = false }: Props) {
  const info = composerInfo(value, maxLength);
  const canPress = !disabled && info.sendable;
  return (
    <View className="flex-row items-end gap-2 px-3 pb-2">
      <View className="flex-1 rounded-3xl border border-border bg-surface-muted px-4 py-2">
        <TextInput
          value={value}
          onChangeText={onChange}
          editable={!disabled}
          placeholder="Type a message"
          placeholderTextColor={colors.text.muted}
          multiline
          maxLength={maxLength}
          accessibilityLabel="Message"
          className="max-h-28 min-h-7 text-[15px] text-text-primary"
        />
        {info.showCounter ? (
          <Text className={cn('text-right text-[11px]', info.remaining <= 0 ? 'font-bold text-danger' : 'text-text-muted')}>
            {info.remaining} left
          </Text>
        ) : null}
      </View>
      <Pressable
        onPress={onSend}
        disabled={!canPress}
        accessibilityRole="button"
        accessibilityLabel="Send message"
        accessibilityState={{ disabled: !canPress }}
        className={cn('h-12 w-12 items-center justify-center rounded-full', canPress ? 'bg-brand-500 active:bg-brand-600' : 'bg-surface-secondary')}
      >
        <Text className={cn('text-lg font-black', canPress ? 'text-text-primary' : 'text-text-muted')}>➤</Text>
      </Pressable>
    </View>
  );
}

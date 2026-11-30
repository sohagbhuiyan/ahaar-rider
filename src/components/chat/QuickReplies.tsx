import { Pressable, ScrollView, Text } from 'react-native';

import type { ChatTemplate } from '@/lib/api/types';
import { cn } from '@/lib/utils';

interface Props {
  templates: ChatTemplate[];
  disabled?: boolean;
  onPick: (template: ChatTemplate) => void;
}

/** One tap sends: the main way to write from a bike. Big, horizontally scrolling chips. */
export function QuickReplies({ templates, disabled = false, onPick }: Props) {
  if (templates.length === 0) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 12, paddingVertical: 8, gap: 8 }}
    >
      {templates.map((t) => (
        <Pressable
          key={t.code}
          onPress={() => onPick(t)}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel={`Send: ${t.text}`}
          className={cn(
            'max-w-[260px] min-h-11 justify-center rounded-full border border-brand-200 bg-brand-50 px-4 py-2 active:bg-brand-100',
            disabled && 'opacity-50',
          )}
        >
          <Text className="text-sm font-bold text-brand-700" numberOfLines={2}>
            {t.text}
          </Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

import { forwardRef, useMemo, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  Text,
  TextInput,
  View,
  type TextInputProps,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  DEFAULT_PHONE_COUNTRY,
  PHONE_COUNTRIES,
  countryForNumber,
  findCountryByIso,
  normalizePhone,
  splitPhone,
  type PhoneCountry,
} from '@/lib/phone';
import { colors } from '@/lib/theme';

import { Input } from './Input';

/** Digits / `+` always run left-to-right, even in an RTL (Arabic) layout. */
const LTR_TEXT = { writingDirection: 'ltr', textAlign: 'left' } as const;
const LTR_ROW = { direction: 'ltr' } as const;

interface Props
  extends Omit<TextInputProps, 'value' | 'onChangeText' | 'keyboardType' | 'placeholder'> {
  /** E.164 (`+966512345678`), a legacy stored value, or the raw text while incomplete. */
  value: string;
  /** Called with E.164 once the number is valid; otherwise with the incomplete text (fails `normalizePhone`). */
  onChangeText: (value: string) => void;
  label?: string;
  error?: string;
  hint?: string;
  /** Country preselected when `value` is empty. Default `SA`. */
  defaultCountry?: string;
  containerClassName?: string;
}

/**
 * Phone number field: country button (flag + calling code, opens a searchable list) + national number.
 * Emits E.164 when the number is valid, so the form value can be submitted as is.
 */
export const PhoneInput = forwardRef<TextInput, Props>(function PhoneInput(
  { value, onChangeText, defaultCountry, editable = true, ...rest },
  ref,
) {
  const fallback = findCountryByIso(defaultCountry) ?? DEFAULT_PHONE_COUNTRY;

  const initial = () => {
    if (!value) return { country: fallback, national: '' };
    const s = splitPhone(value);
    return { country: findCountryByIso(s.iso) ?? fallback, national: s.national };
  };

  const [country, setCountry] = useState<PhoneCountry>(() => initial().country);
  const [national, setNational] = useState<string>(() => initial().national);
  const [pickerOpen, setPickerOpen] = useState(false);
  /** Last value we emitted — a `value` prop equal to it is our own echo, not an outside change. */
  const [lastEmitted, setLastEmitted] = useState<string>(value);

  // Re-sync when the value changes from outside (form reset, prefill): adjusted during render, no effect.
  if (value !== lastEmitted) {
    setLastEmitted(value);
    const next = initial();
    setCountry(next.country);
    setNational(next.national);
  }

  const emit = (c: PhoneCountry, text: string) => {
    const cleaned = text.replace(/[\s\-().]/g, '');
    let out: string;
    if (cleaned === '') out = '';
    else {
      const e164 = normalizePhone(cleaned, c.dial);
      if (e164) out = e164;
      else if (cleaned.startsWith('+') || cleaned.startsWith('00')) out = cleaned;
      // Incomplete: keep the chosen country so validation can't misread it as another country's number.
      else out = `+${c.dial}${cleaned.replace(/^0+/, '')}`;
    }
    setLastEmitted(out);
    onChangeText(out);
  };

  const handleText = (text: string) => {
    const cleaned = text.replace(/[\s\-().]/g, '');
    // A full international number typed / pasted with `+` or `00` moves the picker to its country.
    if (cleaned.startsWith('+') || cleaned.startsWith('00')) {
      const e164 = normalizePhone(cleaned);
      const c = e164 ? countryForNumber(e164.slice(1)) : undefined;
      if (e164 && c) {
        setCountry(c);
        setNational(e164.slice(1 + c.dial.length));
        setLastEmitted(e164);
        onChangeText(e164);
        return;
      }
    }
    setNational(text);
    emit(country, text);
  };

  const pickCountry = (c: PhoneCountry) => {
    setCountry(c);
    setPickerOpen(false);
    emit(c, national);
  };

  return (
    <>
      <Input
        ref={ref}
        {...rest}
        editable={editable}
        value={national}
        onChangeText={handleText}
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        placeholder={country.example}
        rowStyle={LTR_ROW}
        style={LTR_TEXT}
        left={
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Country code ${country.name.en} +${country.dial}`}
            disabled={!editable}
            onPress={() => setPickerOpen(true)}
            hitSlop={6}
            className="flex-row items-center gap-1 border-r border-border py-3.5 pr-2"
          >
            <Text className="text-lg">{country.flag}</Text>
            <Text className="text-base font-semibold text-text-primary" style={LTR_TEXT}>
              +{country.dial}
            </Text>
            <Text className="text-xs text-text-muted">▾</Text>
          </Pressable>
        }
      />

      <CountryPicker
        open={pickerOpen}
        selected={country}
        onClose={() => setPickerOpen(false)}
        onSelect={pickCountry}
      />
    </>
  );
});

function CountryPicker({
  open,
  selected,
  onClose,
  onSelect,
}: {
  open: boolean;
  selected: PhoneCountry;
  onClose: () => void;
  onSelect: (c: PhoneCountry) => void;
}) {
  const [query, setQuery] = useState('');

  const close = () => {
    setQuery('');
    onClose();
  };
  const select = (c: PhoneCountry) => {
    setQuery('');
    onSelect(c);
  };

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PHONE_COUNTRIES;
    const digits = q.replace(/\D/g, '');
    return PHONE_COUNTRIES.filter(
      (c) =>
        c.name.en.toLowerCase().includes(q) ||
        c.name.ar.includes(q) ||
        c.name.bn.includes(q) ||
        c.iso.toLowerCase() === q ||
        (digits !== '' && c.dial.startsWith(digits)),
    );
  }, [query]);

  return (
    <Modal visible={open} animationType="slide" presentationStyle="pageSheet" onRequestClose={close}>
      <SafeAreaView className="flex-1 bg-surface">
        <View className="flex-row items-center justify-between border-b border-border px-5 py-3">
          <Text className="text-lg font-black text-text-primary">Select country</Text>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close"
            onPress={close}
            className="h-8 w-8 items-center justify-center rounded-full bg-surface-muted"
          >
            <Text className="font-bold text-text-secondary">✕</Text>
          </Pressable>
        </View>

        <View className="px-5 py-3">
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search country or code"
            placeholderTextColor={colors.text.muted}
            autoCorrect={false}
            autoCapitalize="none"
            accessibilityLabel="Search country or code"
            className="rounded-2xl border border-border bg-surface px-4 py-3 text-base text-text-primary"
          />
        </View>

        <FlatList
          data={results}
          keyExtractor={(c) => c.iso}
          keyboardShouldPersistTaps="handled"
          ListEmptyComponent={
            <Text className="px-5 py-6 text-center text-sm text-text-secondary">No matching country</Text>
          }
          renderItem={({ item }) => {
            const isSelected = item.iso === selected.iso;
            return (
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                onPress={() => select(item)}
                className={`flex-row items-center gap-3 border-b border-border px-5 py-3.5 ${
                  isSelected ? 'bg-brand-50' : ''
                }`}
              >
                <Text className="text-xl">{item.flag}</Text>
                <Text
                  className={`flex-1 text-base ${isSelected ? 'font-bold text-brand-700' : 'text-text-primary'}`}
                >
                  {item.name.en}
                </Text>
                <Text className="text-sm font-semibold text-text-secondary" style={LTR_TEXT}>
                  +{item.dial}
                </Text>
              </Pressable>
            );
          }}
        />
      </SafeAreaView>
    </Modal>
  );
}

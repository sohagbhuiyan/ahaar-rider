import type { ImagePickerOptions } from 'expo-image-picker';
import { useState } from 'react';
import { Alert, Image, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';

import { Badge, Button, Card, DateField, Input } from '@/components/ui';
import type { BadgeVariant } from '@/components/ui';
import { extractErrorMessage } from '@/lib/api/client';
import { useRenewDocument } from '@/lib/api/hooks/useRiderDocuments';
import type { ChecklistItem, DocumentsResponse, DocumentType } from '@/lib/api/types';
import { expiryLabel, renewalState, validateRenewalExpiry, type RenewalState } from '@/lib/documentRenewal';
import { loadOptionalNative } from '@/lib/nativeCompat';
import { cn } from '@/lib/utils';

/** Optional native module (lib/nativeCompat): an older binary can't pick photos but still opens. */
const ImagePicker = loadOptionalNative<typeof import('expo-image-picker')>('ExponentImagePicker', () =>
  // eslint-disable-next-line @typescript-eslint/no-require-imports -- loaded only when the native module exists
  require('expo-image-picker'),
);

const ICON: Record<DocumentType, string> = { iqama: '🪪', driving_license: '🚦', vehicle_registration: '📑' };

const STATE_BADGE: Record<RenewalState, { label: string; variant: BadgeVariant }> = {
  ok: { label: 'Valid', variant: 'success' },
  expiring: { label: 'Renew soon', variant: 'warning' },
  expired: { label: 'Expired', variant: 'danger' },
  pending: { label: 'Renewal in review', variant: 'info' },
  rejected: { label: 'Renewal refused', variant: 'danger' },
};

interface PickedFile {
  uri: string;
  name: string;
  mimeType: string;
}

interface Draft {
  number: string;
  expiry: string;
  file: PickedFile | null;
}

function guessMime(name: string): string {
  const ext = name.split('.').pop()?.toLowerCase();
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'heic' || ext === 'heif') return 'image/heic';
  return 'image/jpeg';
}

function tomorrow(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + 1);
  return d;
}

/**
 * Documents of an activated rider: each approved document can be renewed at
 * any time. The renewed copy waits for an admin while the current one keeps
 * the rider online until it expires.
 */
export function RenewalView({ data, onClose }: { data: DocumentsResponse; onClose: () => void }) {
  const [open, setOpen] = useState<DocumentType | null>(null);
  const expired = data.approval_status === 'expired_documents';

  return (
    <SafeAreaView className="flex-1 bg-surface-muted" edges={['top', 'left', 'right']}>
      <View className="flex-row items-center justify-between border-b border-border bg-surface px-5 py-4">
        <View className="flex-1 pr-3">
          <Text className="text-xs font-bold uppercase tracking-wider text-text-muted">Rider documents</Text>
          <Text className="text-xl font-black text-text-primary mt-0.5">Keep your documents valid</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={onClose}
          className="rounded-full bg-surface-muted px-3 py-1.5 border border-border"
        >
          <Text className="text-xs font-bold text-text-secondary">Close</Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 20, paddingBottom: 120, gap: 16 }}>
          {expired ? (
            <View className="rounded-2xl border border-danger/30 bg-danger-soft p-4">
              <Text className="text-sm font-bold text-danger">You are offline: a document expired</Text>
              <Text className="text-xs text-text-secondary mt-1">
                Upload the renewed copy below. You can go online again as soon as an admin approves it.
              </Text>
            </View>
          ) : (
            <View className="rounded-2xl border border-info/30 bg-info-soft p-4">
              <Text className="text-sm font-bold text-info">Renew before a document expires</Text>
              <Text className="text-xs text-text-secondary mt-1">
                Upload a renewed copy any time. You stay online with your current document while we review it.
              </Text>
            </View>
          )}

          {data.checklist.map((item) => (
            <DocumentRow
              key={item.document_type}
              item={item}
              open={open === item.document_type}
              onToggle={() => setOpen((o) => (o === item.document_type ? null : item.document_type))}
              onDone={() => setOpen(null)}
            />
          ))}
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function DocumentRow({
  item,
  open,
  onToggle,
  onDone,
}: {
  item: ChecklistItem;
  open: boolean;
  onToggle: () => void;
  onDone: () => void;
}) {
  const state = renewalState(item);
  const badge = STATE_BADGE[state];
  const expiry = expiryLabel(item);

  return (
    <Card
      className={cn(
        'gap-3',
        state === 'expired' || state === 'rejected'
          ? 'border-danger/40'
          : state === 'expiring'
            ? 'border-warning/40'
            : undefined,
      )}
    >
      <View className="flex-row items-start justify-between gap-2">
        <View className="flex-1">
          <Text className="text-base font-bold text-text-primary">
            {ICON[item.document_type]} {item.title}
          </Text>
          {item.document_number ? (
            <Text className="text-xs font-mono text-text-secondary mt-0.5">#{item.document_number}</Text>
          ) : null}
          {item.expiry_date ? (
            <Text
              className={cn(
                'text-xs mt-0.5',
                state === 'expired' || state === 'expiring' ? 'font-semibold text-warning' : 'text-text-muted',
              )}
            >
              {item.expiry_date}
              {expiry ? ` · ${expiry}` : ''}
            </Text>
          ) : null}
        </View>
        <Badge label={badge.label} variant={badge.variant} />
      </View>

      {item.renewal?.status === 'submitted' ? (
        <View className="rounded-xl border border-info/30 bg-info-soft p-3">
          <Text className="text-xs font-bold text-info">Renewed copy sent</Text>
          <Text className="text-xs text-text-secondary mt-0.5">
            New expiry {item.renewal.expiry_date ?? '—'}. Your current document stays valid until we approve it.
          </Text>
        </View>
      ) : null}

      {item.renewal?.status === 'rejected' ? (
        <View className="rounded-xl border border-danger/30 bg-danger-soft p-3">
          <Text className="text-xs font-bold uppercase text-danger">Renewal not accepted</Text>
          {item.renewal.rejection_reason ? (
            <Text className="mt-1 text-sm text-danger">{item.renewal.rejection_reason}</Text>
          ) : null}
          <Text className="mt-1 text-xs text-text-secondary">Upload the renewed copy again.</Text>
        </View>
      ) : null}

      {item.can_renew ? (
        open ? (
          <RenewForm item={item} onCancel={onToggle} onDone={onDone} />
        ) : (
          <Button
            label={item.renewal?.status === 'submitted' ? 'Replace renewed copy' : 'Renew'}
            size="sm"
            variant={state === 'ok' || state === 'pending' ? 'outline' : 'primary'}
            onPress={onToggle}
          />
        )
      ) : null}
    </Card>
  );
}

function RenewForm({ item, onCancel, onDone }: { item: ChecklistItem; onCancel: () => void; onDone: () => void }) {
  const mutation = useRenewDocument();
  const [draft, setDraft] = useState<Draft>({ number: item.document_number ?? '', expiry: '', file: null });
  const [errors, setErrors] = useState<Record<string, string | undefined>>({});
  const [progress, setProgress] = useState<number | null>(null);

  const change = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setErrors((e) => ({ ...e, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])) }));
  };

  const pick = () => {
    const launch = async (source: 'camera' | 'library') => {
      if (!ImagePicker) {
        toast.error('Photo upload needs the latest version of AHAAR Rider. Please update the app.');
        return;
      }
      try {
        const perm =
          source === 'camera'
            ? await ImagePicker.requestCameraPermissionsAsync()
            : await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!perm.granted) {
          toast.error(source === 'camera' ? 'Camera permission is needed.' : 'Photo library permission is needed.');
          return;
        }
        const options: ImagePickerOptions = { mediaTypes: ['images'], quality: 0.7 };
        const result =
          source === 'camera' ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
        const asset = result.canceled ? null : result.assets[0];
        if (!asset) return;
        if (asset.fileSize && asset.fileSize > 10 * 1024 * 1024) {
          toast.error('That file is larger than 10 MB. Please choose a smaller photo.');
          return;
        }
        const name = asset.fileName || asset.uri.split('/').pop() || `${item.document_type}.jpg`;
        change({ file: { uri: asset.uri, name, mimeType: asset.mimeType || guessMime(name) } });
      } catch {
        toast.error('Could not open the picker.');
      }
    };

    Alert.alert('Renewed document photo', 'Make sure all text is clear and readable.', [
      { text: 'Take photo', onPress: () => launch('camera') },
      { text: 'Choose from library', onPress: () => launch('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  const send = async () => {
    const next: Record<string, string | undefined> = {
      number: item.number_required && !draft.number.trim() ? 'Document number is required' : undefined,
      expiry: validateRenewalExpiry(draft.expiry, item) ?? undefined,
      file: draft.file ? undefined : 'Please attach a photo of the renewed document',
    };
    setErrors(next);
    if (Object.values(next).some(Boolean)) return;

    const form = new FormData();
    form.append('document_type', item.document_type);
    if (draft.number.trim()) form.append('document_number', draft.number.trim());
    form.append('expiry_date', draft.expiry.trim());
    form.append('file', { uri: draft.file!.uri, name: draft.file!.name, type: draft.file!.mimeType } as unknown as Blob);

    setProgress(0);
    try {
      await mutation.mutateAsync({ formData: form, onProgress: setProgress });
      toast.success('Renewed document sent for review');
      onDone();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setProgress(null);
    }
  };

  return (
    <View className="gap-4 border-t border-border pt-3">
      <Input
        label={item.number_required ? 'Document number' : 'Document number (optional)'}
        value={draft.number}
        onChangeText={(number) => change({ number })}
        autoCapitalize="characters"
        error={errors.number}
      />
      <DateField
        label="New expiry date"
        placeholder="Select expiry date"
        value={draft.expiry}
        onChange={(expiry) => change({ expiry })}
        minimumDate={tomorrow()}
        hint={!item.is_expired && item.expiry_date ? `Must be after ${item.expiry_date}` : 'Must be valid after today'}
        error={errors.expiry}
      />
      <View className="gap-2">
        {draft.file ? (
          <View className="h-44 overflow-hidden rounded-2xl border border-border bg-black/5">
            <Image source={{ uri: draft.file.uri }} className="h-full w-full" resizeMode="cover" />
            <Pressable onPress={pick} className="absolute bottom-3 right-3 rounded-full bg-black/70 px-3 py-1.5">
              <Text className="text-xs font-bold text-white">Replace</Text>
            </Pressable>
          </View>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={pick}
            className={cn(
              'items-center justify-center gap-2 rounded-2xl border-2 border-dashed bg-surface p-5',
              errors.file ? 'border-danger' : 'border-border',
            )}
          >
            <Text className="text-3xl">📷</Text>
            <Text className="font-bold text-sm text-brand-700">Photo of the renewed document</Text>
            <Text className="text-xs text-text-muted">Clear, readable, all four corners visible</Text>
          </Pressable>
        )}
        {errors.file ? <Text className="text-xs font-medium text-danger">{errors.file}</Text> : null}
        {progress !== null ? (
          <View className="gap-1">
            <View className="h-2 overflow-hidden rounded-full bg-border">
              <View className="h-full bg-brand-500" style={{ width: `${Math.round(progress * 100)}%` }} />
            </View>
            <Text className="text-xs text-text-secondary">Uploading… {Math.round(progress * 100)}%</Text>
          </View>
        ) : null}
      </View>
      <View className="flex-row gap-3">
        <Button label="Cancel" variant="outline" className="flex-1" disabled={mutation.isPending} onPress={onCancel} />
        <Button label="Send for review" className="flex-[2]" loading={mutation.isPending} onPress={send} />
      </View>
    </View>
  );
}

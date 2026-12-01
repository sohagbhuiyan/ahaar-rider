import { useState } from 'react';
import { Text, View } from 'react-native';

import { Button, PasswordInput, Sheet } from '@/components/ui';
import { extractErrorMessage } from '@/lib/api/client';
import { useDeleteAccount } from '@/lib/api/hooks/useRiderAuth';

const REMOVED = [
  'Your name, email and phone number',
  'Your ID, driving licence and vehicle registration, with their photos',
  'Your vehicle details and stored location history',
  'Your sign-ins and notifications on every device',
];

interface Props {
  open: boolean;
  onClose: () => void;
}

/**
 * Profile → Delete account. The rider confirms with their password and the
 * server deletes the account for good (POST /rider/me/delete); on success the
 * session module wipes this phone and returns to the gateway, so the sheet
 * never has to close itself. Refused (409) while a delivery is in hand.
 */
export function DeleteAccountSheet({ open, onClose }: Props) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const deleteAccount = useDeleteAccount();

  const handleClose = () => {
    if (deleteAccount.isPending) return;
    setPassword('');
    setError(null);
    onClose();
  };

  const submit = () => {
    if (!password) {
      setError('Enter your password to confirm.');
      return;
    }
    setError(null);
    deleteAccount.mutate(password, {
      onError: (err) => setError(extractErrorMessage(err) || 'Could not delete your account. Please try again.'),
    });
  };

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title="Delete your account"
      description="This is permanent. To deliver for AHAAR again you would have to apply and be verified from the start."
      footer={
        <View className="gap-2.5">
          <Button
            label="Delete my account permanently"
            variant="destructive"
            size="lg"
            loading={deleteAccount.isPending}
            onPress={submit}
          />
          <Button label="Keep my account" variant="ghost" size="md" disabled={deleteAccount.isPending} onPress={handleClose} />
        </View>
      }
    >
      <View className="gap-4 pb-2">
        <View className="rounded-2xl border border-border bg-surface-muted p-4 gap-2">
          <Text className="text-xs font-bold uppercase tracking-wider text-text-muted">Deleted right away</Text>
          {REMOVED.map((line) => (
            <Text key={line} className="text-sm text-text-primary">
              • {line}
            </Text>
          ))}
          <Text className="mt-1 text-xs text-text-secondary">
            Records of deliveries you completed are kept as the law requires, without your name.
          </Text>
        </View>

        <PasswordInput
          label="Password"
          placeholder="Enter your password"
          returnKeyType="done"
          value={password}
          onChangeText={(v) => {
            setPassword(v);
            if (error) setError(null);
          }}
          onSubmitEditing={submit}
          error={error ?? undefined}
        />
      </View>
    </Sheet>
  );
}

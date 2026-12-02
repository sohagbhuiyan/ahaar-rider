import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';

import { Button } from '@/components/ui';
import { useResendEmailCode, useVerifyEmail } from '@/lib/api/hooks/useRiderAuth';
import { failureInputFrom } from '@/lib/api/services/riderAuthService';
import { useAuthSheetRequest } from '@/lib/auth/authSheetRequest';
import {
  CODE_LENGTH,
  DEFAULT_EXPIRES_IN,
  describeResendFailure,
  describeVerifyFailure,
  formatClock,
  sanitizeCode,
  secondsUntil,
  toSeconds,
} from '@/lib/emailVerification';
import { cn } from '@/lib/utils';

type Notice = { tone: 'error' | 'info'; message: string } | null;

function firstParam(value: string | string[] | undefined): string {
  return (Array.isArray(value) ? value[0] : value) ?? '';
}

/**
 * Enter the 6-digit code mailed to a new rider account.
 *
 * Reached from the application form (201, no token) and from sign-in (403
 * `email_unverified`, once the password was right). Params: `email`, `resend`
 * (seconds until another code may be asked for), `expires` (code lifetime)
 * and `sent` (`0` when no new mail went out this time).
 *
 * A correct code is a sign-in: `useVerifyEmail` stores the session exactly like
 * `useLogin`, then this screen goes back to the gateway, which routes the rider
 * by approval status (application status / documents / home).
 *
 * No session guard here on purpose: the rider has none yet.
 */
export default function VerifyEmailScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ email?: string; resend?: string; expires?: string; sent?: string }>();
  const email = firstParam(params.email).trim();
  const notSentNow = firstParam(params.sent) === '0';
  const requestSheet = useAuthSheetRequest((s) => s.request);

  const inputRef = useRef<TextInput>(null);
  const [code, setCode] = useState('');
  const [notice, setNotice] = useState<Notice>(
    notSentNow
      ? {
          tone: 'info',
          message: 'No new email went out just now. Use the code we sent earlier, or ask for a new one when the timer ends.',
        }
      : null,
  );
  const [codeBurnt, setCodeBurnt] = useState(false);

  const [now, setNow] = useState(() => Date.now());
  const [resendAt, setResendAt] = useState(() => Date.now() + toSeconds(params.resend, 0) * 1000);
  const [expiresAt, setExpiresAt] = useState(
    () => Date.now() + toSeconds(params.expires, DEFAULT_EXPIRES_IN) * 1000,
  );

  const resendIn = secondsUntil(resendAt, now);
  const expiresIn = secondsUntil(expiresAt, now);
  const expired = expiresIn === 0;

  // One tick a second while either clock is still running.
  const ticking = resendIn > 0 || !expired;
  useEffect(() => {
    if (!ticking) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [ticking]);

  const verify = useVerifyEmail();
  const resend = useResendEmailCode();
  const needsNewCode = expired || codeBurnt;

  const leave = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  const submit = useCallback(
    (value: string) => {
      if (verify.isPending || value.length !== CODE_LENGTH || !email || needsNewCode) return;
      setNotice(null);
      verify.mutate(
        { email, code: value },
        {
          onSuccess: (data) => {
            toast.success(`Email verified. Welcome, ${data.user.name.split(' ')[0]}!`);
            // The session is stored; the gateway routes by approval status.
            leave();
          },
          onError: (err) => {
            const failure = describeVerifyFailure(failureInputFrom(err));
            setCode('');
            if (failure.needsNewCode) setCodeBurnt(true);
            setNotice({ tone: 'error', message: failure.message });
            inputRef.current?.focus();
          },
        },
      );
    },
    [email, leave, needsNewCode, verify],
  );

  const onChangeCode = (text: string) => {
    const digits = sanitizeCode(text);
    setCode(digits);
    if (notice?.tone === 'error' && digits.length > 0 && !needsNewCode) setNotice(null);
    if (digits.length === CODE_LENGTH) submit(digits);
  };

  const onResend = () => {
    if (resend.isPending || resendIn > 0 || !email) return;
    setNotice(null);
    resend.mutate(email, {
      onSuccess: (result) => {
        const at = Date.now();
        setNow(at);
        setResendAt(at + result.resend_available_in * 1000);
        setExpiresAt(at + result.expires_in * 1000);
        setCode('');
        setCodeBurnt(false);
        setNotice({ tone: 'info', message: `We sent a new code to ${email}.` });
        inputRef.current?.focus();
      },
      onError: (err) => {
        const failure = describeResendFailure(failureInputFrom(err));
        if (failure.retryAfter) {
          const at = Date.now();
          setNow(at);
          setResendAt(at + failure.retryAfter * 1000);
        }
        setNotice({ tone: 'error', message: failure.message });
      },
    });
  };

  // Back to the application form, which the gateway reopens.
  const changeEmail = () => {
    requestSheet('register');
    leave();
  };

  const canResend = resendIn === 0 && !resend.isPending && Boolean(email);

  return (
    <SafeAreaView className="flex-1 bg-surface">
      <KeyboardAvoidingView className="flex-1" behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 24, paddingVertical: 32 }}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View className="mb-8 items-center">
            <View className="h-20 w-20 items-center justify-center rounded-3xl border border-brand-200 bg-brand-50 shadow-sm">
              <Text className="text-4xl">✉️</Text>
            </View>
            <Text className="mt-6 text-center text-3xl font-black text-text-primary">Verify your email</Text>
            <Text className="mt-2 max-w-xs text-center text-base text-text-secondary">
              {notSentNow ? 'Enter the 6-digit code we emailed to' : 'We sent a 6-digit code to'}
            </Text>
            {/* An address reads left to right in every language. */}
            <Text
              className="mt-1 text-center text-base font-bold text-text-primary"
              style={{ writingDirection: 'ltr' }}
              testID="verify-email-address"
            >
              {email}
            </Text>
          </View>

          <Text className="mb-2 text-sm font-semibold text-text-primary">Verification code</Text>

          {/* One real field under six drawn boxes: autofill, paste and the keyboard
              all reach the same input; the boxes only draw it. Pinned LTR: a code
              is read left to right, in Arabic too. */}
          <Pressable
            onPress={() => inputRef.current?.focus()}
            accessible={false}
            style={{ direction: 'ltr' }}
            className="relative flex-row justify-between gap-2"
          >
            {Array.from({ length: CODE_LENGTH }, (_, i) => {
              const char = code[i] ?? '';
              const active = i === Math.min(code.length, CODE_LENGTH - 1) && !verify.isPending && !needsNewCode;
              const isError = notice?.tone === 'error';
              return (
                <View
                  key={i}
                  className={cn(
                    'h-14 flex-1 items-center justify-center rounded-2xl border bg-surface',
                    isError ? 'border-danger' : active ? 'border-brand-500' : 'border-border',
                  )}
                  style={active && !isError ? { borderWidth: 2 } : undefined}
                >
                  <Text className="text-2xl font-black text-text-primary">{char}</Text>
                </View>
              );
            })}

            <TextInput
              ref={inputRef}
              value={code}
              onChangeText={onChangeCode}
              autoFocus
              maxLength={CODE_LENGTH + 8 /* room for a pasted "123 456" */}
              keyboardType="number-pad"
              inputMode="numeric"
              textContentType="oneTimeCode"
              autoComplete={Platform.OS === 'android' ? 'sms-otp' : 'one-time-code'}
              importantForAutofill="yes"
              editable={!verify.isPending}
              caretHidden
              selectionColor="transparent"
              accessibilityLabel="Verification code"
              accessibilityHint="Enter the 6-digit code from the email"
              testID="verify-email-code"
              // Covers the boxes so a tap or long-press (paste) lands on it, while staying invisible.
              style={{
                position: 'absolute',
                top: 0,
                bottom: 0,
                left: 0,
                right: 0,
                opacity: 0.02,
                color: 'transparent',
                fontSize: 1,
              }}
            />
          </Pressable>

          <Text className="mt-2 text-xs text-text-muted" testID="verify-email-expiry">
            {expired
              ? 'This code has expired. Ask for a new one below.'
              : `Code expires in ${formatClock(expiresIn)}`}
          </Text>

          {notice ? (
            <View
              accessibilityLiveRegion="polite"
              className={cn(
                'mt-4 rounded-xl border p-3',
                notice.tone === 'error' ? 'border-danger/20 bg-danger-soft' : 'border-brand-200 bg-brand-50',
              )}
            >
              <Text
                className={cn(
                  'text-sm font-medium',
                  notice.tone === 'error' ? 'text-danger' : 'text-text-primary',
                )}
                testID="verify-email-notice"
              >
                {notice.message}
              </Text>
            </View>
          ) : null}

          <Button
            label="Verify & Continue"
            size="lg"
            className="mt-6"
            loading={verify.isPending}
            disabled={code.length !== CODE_LENGTH || needsNewCode || !email}
            onPress={() => submit(code)}
            testID="verify-email-submit"
          />

          <View className="mt-6 items-center gap-1">
            <Text className="text-sm text-text-secondary">Didn&apos;t get the email? Check spam, or</Text>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: !canResend, busy: resend.isPending }}
              disabled={!canResend}
              onPress={onResend}
              hitSlop={12}
              className="min-h-12 justify-center px-3"
              testID="verify-email-resend"
            >
              <Text className={cn('text-sm font-bold', canResend ? 'text-brand-500' : 'text-text-muted')}>
                {resend.isPending
                  ? 'Sending...'
                  : resendIn > 0
                    ? `Resend code in ${formatClock(resendIn)}`
                    : 'Resend code'}
              </Text>
            </Pressable>
          </View>

          <Button label="Use a different email" variant="ghost" className="mt-2" onPress={changeEmail} />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

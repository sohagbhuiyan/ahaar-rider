import { zodResolver } from '@hookform/resolvers/zod';
import { useRef, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { ActivityIndicator, Pressable, Text, View, type TextInput } from 'react-native';
import { toast } from 'sonner-native';
import { z } from 'zod';

import { Button, Input, PasswordInput, PhoneInput, Sheet } from '@/components/ui';
import { extractErrorMessage } from '@/lib/api/client';
import { useRegister } from '@/lib/api/hooks/useRiderAuth';
import { useBranches } from '@/lib/api/hooks/useRiderShift';
import type { EmailVerificationChallenge } from '@/lib/emailVerification';
import { normalizePhone } from '@/lib/phone';
import { colors } from '@/lib/theme';

const schema = z
  .object({
    name: z.string().min(2, 'Enter your full name').max(120),
    email: z.string().min(1, 'Email is required').email('Enter a valid email'),
    phone: z
      .string()
      .min(1, 'Phone number is required')
      .refine((v) => normalizePhone(v) !== null, 'Enter a valid phone number for the selected country'),
    branch_id: z.number().int().positive('Please select your delivery branch'),
    password: z.string().min(8, 'Password must be at least 8 characters'),
    password_confirmation: z.string().min(1, 'Confirm your password'),
  })
  .refine((data) => data.password === data.password_confirmation, {
    message: "Passwords don't match",
    path: ['password_confirmation'],
  });

type FormValues = z.infer<typeof schema>;

interface Props {
  open: boolean;
  onClose: () => void;
  onOpenLogin: () => void;
  /** 201: the application is in, but no session until the emailed code is entered. */
  onVerificationRequired: (challenge: EmailVerificationChallenge) => void;
}

export function RegisterSheet({ open, onClose, onOpenLogin, onVerificationRequired }: Props) {
  const emailRef = useRef<TextInput>(null);
  const phoneRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmRef = useRef<TextInput>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const registerMutation = useRegister();
  const branches = useBranches(open);

  const {
    control,
    handleSubmit,
    reset,
    setValue,
    formState: { errors },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      email: '',
      phone: '',
      branch_id: 0,
      password: '',
      password_confirmation: '',
    },
  });

  const selectedBranch = useWatch({ control, name: 'branch_id' });

  const handleClose = () => {
    reset();
    setErrorMsg(null);
    onClose();
  };

  const onSubmit = (values: FormValues) => {
    setErrorMsg(null);
    // PhoneInput already emits E.164; normalize once more so only E.164 is ever submitted.
    const payload = { ...values, phone: normalizePhone(values.phone) ?? values.phone };
    registerMutation.mutate(payload, {
      onSuccess: (challenge) => {
        toast.success('Almost there! Check your email for a 6-digit code.');
        handleClose();
        // No session yet: the verify-email screen signs the rider in, then the
        // gateway routes to the application status screen.
        onVerificationRequired(challenge);
      },
      onError: (err) => {
        const msg = extractErrorMessage(err) || 'Registration failed';
        setErrorMsg(msg);
        toast.error(msg);
      },
    });
  };

  return (
    <Sheet
      open={open}
      onClose={handleClose}
      title="Rider Application — Step 1"
      description="Enter your basic details to apply. Verification documents are collected after initial approval."
      footer={
        <View className="gap-3">
          <Button
            label="Submit Application"
            size="lg"
            loading={registerMutation.isPending}
            onPress={handleSubmit(onSubmit)}
          />

          <View className="flex-row items-center justify-center gap-1.5 pb-2">
            <Text className="text-sm text-text-secondary">Already applied?</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                handleClose();
                onOpenLogin();
              }}
            >
              <Text className="text-sm font-bold text-brand-500">Sign in to check status</Text>
            </Pressable>
          </View>
        </View>
      }
    >
      <View className="gap-4 py-2">
        {errorMsg ? (
          <View className="rounded-xl bg-danger-soft p-3 border border-danger/20">
            <Text className="text-sm font-medium text-danger">{errorMsg}</Text>
          </View>
        ) : null}

        <Controller
          control={control}
          name="name"
          render={({ field: { onChange, onBlur, value }, fieldState: { error } }) => (
            <Input
              label="Full Name"
              placeholder="e.g. Tariq Mansoor"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={error?.message}
              returnKeyType="next"
              onSubmitEditing={() => emailRef.current?.focus()}
            />
          )}
        />

        <Controller
          control={control}
          name="email"
          render={({ field: { onChange, onBlur, value }, fieldState: { error } }) => (
            <Input
              ref={emailRef}
              label="Email Address"
              placeholder="e.g. tariq@example.com"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={error?.message}
              autoCapitalize="none"
              keyboardType="email-address"
              returnKeyType="next"
              onSubmitEditing={() => phoneRef.current?.focus()}
            />
          )}
        />

        <Controller
          control={control}
          name="phone"
          render={({ field: { onChange, onBlur, value }, fieldState: { error } }) => (
            <PhoneInput
              ref={phoneRef}
              label="Phone Number"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={error?.message}
              returnKeyType="next"
              onSubmitEditing={() => passwordRef.current?.focus()}
            />
          )}
        />

        {/* Branch Selection */}
        <View className="gap-1.5">
          <Text className="text-sm font-semibold text-text-primary">Operating Branch Hub</Text>
          <View className="gap-2">
            {branches.isLoading ? (
              <View className="items-center rounded-2xl border border-border p-4">
                <ActivityIndicator color={colors.brand[500]} />
              </View>
            ) : branches.isError ? (
              <Pressable
                onPress={() => branches.refetch()}
                className="rounded-2xl border border-danger/30 bg-danger-soft p-3.5"
              >
                <Text className="text-sm font-semibold text-danger">
                  {extractErrorMessage(branches.error)}
                </Text>
                <Text className="text-xs font-bold text-danger mt-1">Tap to retry</Text>
              </Pressable>
            ) : (branches.data ?? []).length === 0 ? (
              <Text className="text-sm text-text-secondary">No branches are taking riders right now.</Text>
            ) : null}
            {(branches.data ?? []).map((b) => {
              const isSelected = selectedBranch === b.id;
              return (
                <Pressable
                  key={b.id}
                  onPress={() => setValue('branch_id', b.id, { shouldValidate: true })}
                  className={`flex-row items-center justify-between rounded-2xl border p-3.5 ${
                    isSelected
                      ? 'border-brand-500 bg-brand-50'
                      : 'border-border bg-surface'
                  }`}
                >
                  <View className="flex-1 mr-3">
                    <Text className={`font-bold text-sm ${isSelected ? 'text-brand-700' : 'text-text-primary'}`}>
                      {b.name}
                    </Text>
                    {b.address ? (
                      <Text className="text-xs text-text-secondary mt-0.5" numberOfLines={2}>{b.address}</Text>
                    ) : null}
                  </View>
                  <View
                    className={`h-5 w-5 rounded-full border items-center justify-center ${
                      isSelected ? 'border-brand-500 bg-brand-500' : 'border-border bg-white'
                    }`}
                  >
                    {isSelected ? <View className="h-2 w-2 rounded-full bg-white" /> : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
          {errors.branch_id ? (
            <Text className="text-xs font-medium text-danger">{errors.branch_id.message}</Text>
          ) : null}
        </View>

        <Controller
          control={control}
          name="password"
          render={({ field: { onChange, onBlur, value }, fieldState: { error } }) => (
            <PasswordInput
              ref={passwordRef}
              label="Create Password"
              placeholder="At least 8 characters"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={error?.message}
              returnKeyType="next"
              onSubmitEditing={() => confirmRef.current?.focus()}
            />
          )}
        />

        <Controller
          control={control}
          name="password_confirmation"
          render={({ field: { onChange, onBlur, value }, fieldState: { error } }) => (
            <PasswordInput
              ref={confirmRef}
              label="Confirm Password"
              placeholder="Re-enter password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              error={error?.message}
              returnKeyType="done"
              onSubmitEditing={handleSubmit(onSubmit)}
            />
          )}
        />
      </View>
    </Sheet>
  );
}

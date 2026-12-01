import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { toast } from 'sonner-native';

import { ChatButton } from '@/components/delivery/ChatButton';
import { DeliveryMap, mapsAvailable, type MapPin } from '@/components/delivery/DeliveryMap';
import { JobStepper } from '@/components/delivery/JobStepper';
import { LocationStatusBanner } from '@/components/delivery/LocationStatusBanner';
import { OfferSummary } from '@/components/delivery/OfferSummary';
import { RequireSession } from '@/components/session/RequireSession';
import { Badge, Button, Card, ErrorState, Input, LoadingSpinner, Sheet } from '@/components/ui';
import { errorReason, extractErrorMessage } from '@/lib/api/client';
import { useAcceptOffer, useDeclineOffer, useJobStep, useLogContact, useOrder } from '@/lib/api/hooks/useRiderDeliveries';
import { isJob } from '@/lib/api/services/riderDeliveryService';
import type { ContactChannel, FailReasonCode, Handoff, Job, Offer, PodType } from '@/lib/api/types';
import {
  actionErrorMessage,
  appendCoords,
  callPhone,
  currentCoords,
  DELIVERY_STATUS_LABEL,
  DELIVERY_STATUS_VARIANT,
  formatTime,
  jobTarget,
  knownCoords,
  openDirections,
  openLink,
  photoPart,
  POD_OPTIONS,
  takePhoto,
} from '@/lib/delivery';
import {
  callsMadeLabel,
  canReportUnreachable,
  contactMessage,
  contactUrl,
  formatClock,
  formatCountdown,
  issuePayload,
  issueReasons,
  unreachableChecklist,
  waitRemainingMs,
} from '@/lib/doorstep';
import { normalizePhone } from '@/lib/phone';
import { colors } from '@/lib/theme';
import { cn, displayCurrency, formatMoney } from '@/lib/utils';

const FINAL = ['delivered', 'failed', 'cancelled'];

/**
 * `Date.now()` for the door countdown: re-renders every second from "I've arrived"
 * until `ready_at`, then stops.
 */
function useDoorClock(handoff: Handoff | null | undefined, enabled = true): number {
  const readyMs = handoff?.arrived_at && handoff.ready_at ? Date.parse(handoff.ready_at) : NaN;
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!enabled || Number.isNaN(readyMs)) return;
    let interval: ReturnType<typeof setInterval> | undefined;
    const tick = () => {
      const n = Date.now();
      setNow(n);
      if (n >= readyMs && interval) clearInterval(interval);
    };
    const first = setTimeout(tick, 0);
    interval = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(interval);
    };
  }, [enabled, readyMs]);
  return now;
}

export default function OrderScreen() {
  return (
    <RequireSession>
      <OrderScreenContent />
    </RequireSession>
  );
}

function OrderScreenContent() {
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const orderId = Number(id);

  const { data, error, isLoading, refetch, isRefetching } = useOrder(orderId || null, { poll: true });
  const reason = errorReason(error);

  const goBack = () => (router.canGoBack() ? router.back() : router.replace('/(tabs)'));

  let body: React.ReactNode;
  if (isLoading) {
    body = <LoadingSpinner label="Loading order…" className="flex-1" />;
  } else if (reason === 'already_taken' || reason === 'not_yours') {
    body = (
      <GoneState
        title={reason === 'already_taken' ? 'Taken by another rider' : 'No longer assigned to you'}
        message={
          reason === 'already_taken'
            ? 'Another rider accepted this order first, or it was cancelled.'
            : 'Dispatch moved this order to another rider.'
        }
        onDone={() => router.replace('/(tabs)/orders')}
      />
    );
  } else if (error || !data) {
    body = <ErrorState message={actionErrorMessage(error)} onRetry={() => refetch()} className="flex-1" />;
  } else if (isJob(data)) {
    body = <JobView job={data} refreshing={isRefetching} onRefresh={refetch} />;
  } else {
    body = <OfferView offer={data} onGone={() => router.replace('/(tabs)/orders')} />;
  }

  return (
    <SafeAreaView className="flex-1 bg-surface-muted" edges={['top']}>
      <View className="px-5 pt-2 pb-3 bg-surface border-b border-border flex-row items-center gap-3">
        <Pressable
          onPress={goBack}
          accessibilityRole="button"
          accessibilityLabel="Back"
          className="h-9 w-9 items-center justify-center rounded-full bg-surface-muted border border-border"
        >
          <Text className="text-base font-bold text-text-primary">←</Text>
        </Pressable>
        <View className="flex-1">
          <Text className="text-xs font-bold uppercase tracking-wider text-brand-700">Instant order</Text>
          <Text className="text-lg font-black text-text-primary">Order #{data?.order_number ?? orderId}</Text>
        </View>
        {data ? (
          <Badge
            label={DELIVERY_STATUS_LABEL[data.delivery_status] ?? data.delivery_status}
            variant={DELIVERY_STATUS_VARIANT[data.delivery_status] ?? 'muted'}
          />
        ) : null}
      </View>
      {/* GPS off / location denied while a job is in hand */}
      <LocationStatusBanner className="mx-5 mt-3" />
      {body}
    </SafeAreaView>
  );
}

function GoneState({ title, message, onDone }: { title: string; message: string; onDone: () => void }) {
  return (
    <View className="flex-1 items-center justify-center p-8">
      <View className="mb-4 h-16 w-16 items-center justify-center rounded-full bg-surface border border-border">
        <Text className="text-2xl">🏁</Text>
      </View>
      <Text className="text-center text-lg font-bold text-text-primary">{title}</Text>
      <Text className="mt-1 text-center text-sm text-text-secondary">{message}</Text>
      <Button label="Back to orders" variant="outline" size="md" fullWidth={false} className="mt-5 px-6" onPress={onDone} />
    </View>
  );
}

// ===========================================================================
// OFFER: accept or decline
// ===========================================================================

function OfferView({ offer, onGone }: { offer: Offer; onGone: () => void }) {
  const accept = useAcceptOffer();
  const decline = useDeclineOffer();
  const [taken, setTaken] = useState(false);

  if (taken) {
    return (
      <GoneState
        title="Taken by another rider"
        message="Someone accepted this order a moment before you. New orders will keep coming."
        onDone={onGone}
      />
    );
  }

  const onAccept = () =>
    accept.mutate(offer.order_id, {
      // The cached order becomes a Job and this screen re-renders as the job.
      onSuccess: () => toast.success('Order accepted. Head to the kitchen.'),
      onError: (err) => {
        const r = errorReason(err);
        if (r === 'already_taken' || r === 'not_dispatchable') setTaken(true);
        else toast.error(actionErrorMessage(err));
      },
    });

  const onDecline = () =>
    decline.mutate(
      { orderId: offer.order_id },
      {
        onSuccess: () => {
          toast.info('Order declined.');
          onGone();
        },
        onError: (err) => toast.error(actionErrorMessage(err)),
      },
    );

  const pins: MapPin[] = [];
  if (offer.branch?.lat != null && offer.branch?.lng != null) {
    pins.push({ id: 'kitchen', lat: Number(offer.branch.lat), lng: Number(offer.branch.lng), title: offer.branch.name, label: 'K', tone: 'brand' });
  }
  if (offer.drop.lat != null && offer.drop.lng != null) {
    pins.push({ id: 'drop', lat: Number(offer.drop.lat), lng: Number(offer.drop.lng), title: offer.drop.area ?? 'Drop-off area', label: 'C', tone: 'info' });
  }

  return (
    <>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 40 }}>
        {offer.assigned_to_you ? (
          <Card className="bg-info-soft border-info/20">
            <Text className="text-sm font-bold text-info">Dispatch assigned this order to you</Text>
            <Text className="text-xs text-text-secondary mt-0.5">Accept to start, or decline so it goes to another rider.</Text>
          </Card>
        ) : null}
        <DeliveryMap pins={pins} />
        <Card>
          <OfferSummary offer={offer} />
        </Card>
        <Text className="text-xs text-center text-text-muted">
          The customer&apos;s name and exact address appear once you accept.
        </Text>
      </ScrollView>
      <View className="flex-row gap-3 border-t border-border bg-surface px-5 pt-3 pb-6">
        <Button
          label="Decline"
          variant="outline"
          size="lg"
          fullWidth={false}
          className="flex-1"
          isLoading={decline.isPending}
          disabled={accept.isPending}
          onPress={onDecline}
        />
        <Button
          label="Accept order"
          size="lg"
          fullWidth={false}
          className="flex-[2]"
          isLoading={accept.isPending}
          disabled={decline.isPending}
          onPress={onAccept}
        />
      </View>
    </>
  );
}

// ===========================================================================
// JOB: kitchen → customer
// ===========================================================================

function JobView({ job, refreshing, onRefresh }: { job: Job; refreshing: boolean; onRefresh: () => void }) {
  const router = useRouter();
  const step = useJobStep(job.order_id);
  const [completeOpen, setCompleteOpen] = useState(false);
  const [issueOpen, setIssueOpen] = useState(false);

  const actions = new Set(job.next_actions);
  const isFinal = FINAL.includes(job.delivery_status);
  const beforePickup = ['accepted', 'heading_to_pickup'].includes(job.delivery_status);
  const target = jobTarget(job);
  const cash = job.cash_to_collect != null && job.cash_to_collect > 0 ? job.cash_to_collect : null;
  const cashText = cash ? formatMoney(cash, job.currency) : null;
  const pending = step.isPending ? step.variables?.action : null;
  const handoff = isFinal ? null : (job.handoff ?? null);
  const now = useDoorClock(handoff);
  // The first of these the server offers is the big button; the rest are secondary.
  const primary = (['on_the_way', 'arrived', 'complete'] as const).find((a) => actions.has(a));

  // A position the phone already has, refreshed while at the door, so a contact
  // log goes out at once (never waits for GPS before the dialer opens).
  const coordsRef = useRef<{ lat?: number; lng?: number }>({});
  const atDoor = handoff != null;
  useEffect(() => {
    if (!atDoor) return;
    let alive = true;
    const load = () =>
      knownCoords().then((c) => {
        if (alive && c.lat != null) coordsRef.current = c;
      });
    void load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [atDoor]);

  // Bike jobs only: `chat` is null when there is no chat (car routes never have one).
  const openChat = job.chat ? () => router.push(`/order/${job.order_id}/chat`) : undefined;

  const logContact = useLogContact(job.order_id);
  const contact = (channel: ContactChannel) => {
    const raw = job.customer.phone;
    if (!raw) return;
    const phone = normalizePhone(raw) ?? raw;
    // Log first (fire-and-forget; offline it simply fails), then open the app.
    if (atDoor) logContact.mutate({ channel, coords: coordsRef.current });
    const message = channel === 'call' ? null : contactMessage(job.order_id, cashText);
    openLink(contactUrl(channel, phone, message, Platform.OS));
  };

  /** "I've arrived": tells the customer and starts the wait. Uses a known position only. */
  const arrive = async () => {
    const coords = await knownCoords();
    step.mutate(
      { action: 'arrived', coords },
      {
        onSuccess: () => toast.success('The customer has been told you are at the door.'),
        onError: (err) => toast.error(actionErrorMessage(err)),
      },
    );
  };

  const pins: MapPin[] = [];
  if (job.branch?.lat != null && job.branch?.lng != null) {
    pins.push({ id: 'kitchen', lat: Number(job.branch.lat), lng: Number(job.branch.lng), title: job.branch.name, label: 'K', tone: beforePickup ? 'brand' : 'muted', highlighted: beforePickup });
  }
  if (job.address.lat != null && job.address.lng != null) {
    pins.push({ id: 'customer', lat: Number(job.address.lat), lng: Number(job.address.lng), title: job.customer.name ?? 'Customer', description: job.address.line1 ?? undefined, label: 'C', tone: beforePickup ? 'muted' : 'info', highlighted: !beforePickup });
  }

  const advance = async (action: 'heading_to_pickup' | 'on_the_way') => {
    const coords = await currentCoords();
    step.mutate(
      { action, coords },
      {
        onSuccess: () => toast.success(action === 'on_the_way' ? 'On the way to the customer.' : 'Heading to the kitchen.'),
        onError: (err) => toast.error(actionErrorMessage(err)),
      },
    );
  };

  /** Instant orders carry no code: one tap once the bag is in hand. */
  const confirmPickup = async () => {
    const coords = await currentCoords();
    step.mutate(
      { action: 'pickup', coords },
      {
        onSuccess: () => toast.success('Pickup confirmed.'),
        onError: (err) => toast.error(actionErrorMessage(err)),
      },
    );
  };

  return (
    <>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ padding: 20, gap: 16, paddingBottom: 48 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.brand[500]} />}
      >
        <Card>
          <JobStepper status={job.delivery_status} />
        </Card>

        {isFinal ? <FinalCard job={job} onDone={() => router.replace('/(tabs)')} onChat={openChat} /> : null}

        {!isFinal ? (
          <DeliveryMap
            pins={pins}
            route={job.route}
            routeTo={
              beforePickup
                ? job.branch?.lat != null && job.branch?.lng != null
                  ? { lat: Number(job.branch.lat), lng: Number(job.branch.lng) }
                  : null
                : job.address.lat != null && job.address.lng != null
                  ? { lat: Number(job.address.lat), lng: Number(job.address.lng) }
                  : null
            }
          />
        ) : null}

        {/* Current target */}
        {!isFinal ? (
          beforePickup ? (
            <Card className="gap-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-xs font-bold uppercase tracking-wider text-text-muted">Pick up from</Text>
                <Badge label="KITCHEN" variant="brand" />
              </View>
              <View>
                <Text className="text-lg font-black text-text-primary">{job.branch?.name ?? 'Kitchen'}</Text>
                {job.branch?.address ? <Text className="text-sm text-text-secondary mt-0.5">{job.branch.address}</Text> : null}
              </View>
              <View className="flex-row gap-2">
                <Button
                  label="Navigate"
                  size="md"
                  fullWidth={false}
                  className="flex-1"
                  left={<Text>🧭</Text>}
                  onPress={() => openDirections({ lat: target?.lat, lng: target?.lng, query: job.branch?.address })}
                />
                {job.branch?.phone ? (
                  <Button label="Call" variant="outline" size="md" fullWidth={false} className="px-5" onPress={() => callPhone(job.branch?.phone)} />
                ) : null}
              </View>
            </Card>
          ) : (
            <CustomerCard
              job={job}
              handoff={handoff}
              onContact={contact}
              onChat={openChat}
              onNavigate={() => openDirections({ lat: target?.lat, lng: target?.lng, query: job.address.line1 })}
            />
          )
        ) : null}

        {handoff ? <DoorCard handoff={handoff} now={now} /> : null}

        {!mapsAvailable() && !isFinal ? (
          <Text className="text-[11px] text-center text-text-muted">This build can&apos;t draw maps. Navigate opens Google Maps.</Text>
        ) : null}

        {/* Cash */}
        {cashText && !isFinal ? (
          <Card className="gap-1 bg-warning-soft border-2 border-warning">
            <Text className="text-xs font-bold uppercase tracking-wider text-warning">💵 Cash on delivery</Text>
            <Text className="text-2xl font-black text-text-primary" accessibilityRole="header">
              Collect {cashText} cash
            </Text>
            <Text className="text-xs text-text-secondary">Count the cash before you hand over the bag.</Text>
          </Card>
        ) : null}

        {/* Pickup: no code, no QR (bike orders). */}
        {actions.has('pickup') ? (
          <Card className="gap-3 border-brand-200">
            <View>
              <Text className="text-base font-black text-text-primary">Got the bag?</Text>
              <Text className="text-xs text-text-secondary mt-0.5">
                Check the order number on the bag with the kitchen, then confirm. The kitchen may also confirm the handover for you.
              </Text>
            </View>
            <Button
              label="Confirm pickup"
              size="lg"
              left={<Text>🛍️</Text>}
              isLoading={pending === 'pickup'}
              disabled={step.isPending}
              onPress={confirmPickup}
            />
          </Card>
        ) : null}

        {/* Order items */}
        <Card className="gap-2">
          <Text className="text-xs font-bold uppercase tracking-wider text-text-muted">
            Items ({job.items_count})
          </Text>
          {job.items.map((item, i) => (
            <View key={`${item.name}-${i}`} className="flex-row items-center justify-between rounded-xl bg-surface-muted border border-border px-3 py-2">
              <Text className="flex-1 text-sm font-semibold text-text-primary" numberOfLines={2}>
                {item.name}
                {item.kind === 'package' ? <Text className="text-xs font-normal text-text-muted">  · meal box</Text> : null}
              </Text>
              <Text className="text-xs font-black text-brand-700">×{item.quantity}</Text>
            </View>
          ))}
        </Card>

        {job.notes ? (
          <Card className="gap-1">
            <Text className="text-xs font-bold uppercase tracking-wider text-text-muted">Customer note</Text>
            <Text className="text-sm text-text-primary">{job.notes}</Text>
          </Card>
        ) : null}

        {beforePickup && !isFinal ? <CustomerCard job={job} compact onChat={openChat} /> : null}
      </ScrollView>

      {/* Step buttons: only what the server allows next. */}
      {!isFinal && job.next_actions.length > 0 ? (
        <View className="gap-2 border-t border-border bg-surface px-5 pt-3 pb-6">
          {/* The amount stays in sight right above "Mark as delivered". */}
          {cashText && actions.has('complete') ? (
            <View className="flex-row items-center justify-center gap-2 rounded-2xl bg-warning-soft border border-warning px-4 py-2">
              <Text>💵</Text>
              <Text className="text-base font-black text-text-primary">Collect {cashText} cash</Text>
            </View>
          ) : null}
          {actions.has('heading_to_pickup') ? (
            <Button
              label="I'm heading to the kitchen"
              variant="secondary"
              size="md"
              isLoading={pending === 'heading_to_pickup'}
              disabled={step.isPending}
              onPress={() => advance('heading_to_pickup')}
            />
          ) : null}
          {actions.has('on_the_way') ? (
            <Button
              label="Start trip to customer"
              size="lg"
              isLoading={pending === 'on_the_way'}
              disabled={step.isPending}
              onPress={() => advance('on_the_way')}
            />
          ) : null}
          {actions.has('arrived') ? (
            <Button
              label="I've arrived"
              left={<Text>📍</Text>}
              variant={primary === 'arrived' ? 'primary' : 'secondary'}
              size={primary === 'arrived' ? 'lg' : 'md'}
              isLoading={pending === 'arrived'}
              disabled={step.isPending}
              onPress={arrive}
            />
          ) : null}
          {actions.has('complete') ? (
            <Button
              label="Mark as delivered"
              variant={primary === 'complete' ? 'primary' : 'secondary'}
              size={primary === 'complete' ? 'lg' : 'md'}
              disabled={step.isPending}
              onPress={() => setCompleteOpen(true)}
            />
          ) : null}
          {actions.has('report_issue') ? (
            <Button label="Report a problem" variant="ghost" size="sm" disabled={step.isPending} textClassName="text-danger" onPress={() => setIssueOpen(true)} />
          ) : null}
        </View>
      ) : null}

      <CompleteSheet job={job} open={completeOpen} onClose={() => setCompleteOpen(false)} step={step} />
      <IssueSheet job={job} open={issueOpen} onClose={() => setIssueOpen(false)} step={step} />
    </>
  );
}

function CustomerCard({
  job,
  compact = false,
  handoff = null,
  onNavigate,
  onContact,
  onChat,
}: {
  job: Job;
  compact?: boolean;
  handoff?: Handoff | null;
  onNavigate?: () => void;
  /** Logs the attempt (at the door) and opens the dialer / WhatsApp / SMS. */
  onContact?: (channel: ContactChannel) => void;
  /** Opens the customer chat; only passed when the job has one. */
  onChat?: () => void;
}) {
  const noPhone = !job.customer.phone;
  const contact = (channel: ContactChannel) => {
    if (onContact) onContact(channel);
    else if (channel === 'call') callPhone(job.customer.phone);
  };
  const a = job.address;
  const detail = [a.building_number && `Building ${a.building_number}`, a.line2, a.area, a.city].filter(Boolean).join(' · ');
  return (
    <Card className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-xs font-bold uppercase tracking-wider text-text-muted">{compact ? 'Then deliver to' : 'Deliver to'}</Text>
        <Badge label="CUSTOMER" variant="info" />
      </View>
      <View>
        <Text className="text-lg font-black text-text-primary">{job.customer.name ?? 'Customer'}</Text>
        <Text className="text-sm font-semibold text-text-primary mt-0.5">{a.line1 ?? job.drop.area ?? '—'}</Text>
        {detail ? <Text className="text-xs text-text-secondary mt-0.5">{detail}</Text> : null}
        {a.short_address ? <Text className="text-xs font-mono text-text-muted mt-0.5">{a.short_address}</Text> : null}
      </View>
      {a.instructions && !compact ? (
        <View className="rounded-xl bg-surface-muted border border-border p-3">
          <Text className="text-xs font-bold text-text-primary">Note from customer</Text>
          <Text className="text-xs text-text-secondary mt-0.5">{a.instructions}</Text>
        </View>
      ) : null}
      {!compact && onNavigate ? (
        <Button label="Navigate" size="md" left={<Text>🧭</Text>} onPress={onNavigate} />
      ) : null}
      {job.chat && onChat ? <ChatButton chat={job.chat} onPress={onChat} /> : null}
      {!compact ? (
        <View className="gap-1.5">
          <View className="flex-row gap-2">
            <Button label="Call" variant="outline" size="md" fullWidth={false} className="flex-1 px-2" left={<Text>📞</Text>} disabled={noPhone} onPress={() => contact('call')} />
            {onContact ? (
              <Button label="WhatsApp" variant="outline" size="md" fullWidth={false} className="flex-1 px-2" left={<Text>💬</Text>} disabled={noPhone} onPress={() => contact('whatsapp')} />
            ) : null}
            {onContact ? (
              <Button label="SMS" variant="outline" size="md" fullWidth={false} className="flex-1 px-2" left={<Text>✉️</Text>} disabled={noPhone} onPress={() => contact('sms')} />
            ) : null}
          </View>
          {handoff && handoff.min_calls > 0 ? (
            <Text className={cn('text-xs font-semibold', handoff.calls >= handoff.min_calls ? 'text-success' : 'text-text-secondary')}>
              {callsMadeLabel(handoff)}
              <Text className="font-normal text-text-muted">  · only calls from this screen count</Text>
            </Text>
          ) : null}
        </View>
      ) : null}
    </Card>
  );
}

/** At the customer's address: when "I've arrived" was pressed and how long is left to wait. */
function DoorCard({ handoff, now }: { handoff: Handoff; now: number }) {
  if (!handoff.arrived_at) {
    return (
      <Card className="gap-1 bg-info-soft border-info/20">
        <Text className="text-sm font-bold text-info">At the address?</Text>
        <Text className="text-xs text-text-secondary">
          Tap &quot;I&apos;ve arrived&quot; below. The customer is told you are at the door.
        </Text>
      </Card>
    );
  }
  const since = formatClock(handoff.arrived_at);
  const left = waitRemainingMs(handoff.ready_at, now);
  return (
    <Card className="gap-1 border-info/30">
      <View className="flex-row items-center justify-between">
        <Text className="text-base font-black text-text-primary">📍 At the door{since ? ` since ${since}` : ''}</Text>
        {left != null && left > 0 ? (
          <Text className="text-lg font-black text-info" style={{ fontVariant: ['tabular-nums'] }} accessibilityLabel={`Wait ${formatCountdown(left)}`}>
            {formatCountdown(left)}
          </Text>
        ) : null}
      </View>
      <Text className="text-xs text-text-secondary">
        {left != null && left > 0
          ? 'The customer has been told. Call them if they do not come out.'
          : canReportUnreachable(handoff, now)
            ? 'Still no answer? You can now report the customer unreachable.'
            : 'Still no answer? Call the customer from this screen first.'}
      </Text>
    </Card>
  );
}

function FinalCard({ job, onDone, onChat }: { job: Job; onDone: () => void; onChat?: () => void }) {
  const delivered = job.delivery_status === 'delivered';
  const failed = job.delivery_status === 'failed';
  return (
    <Card className={cn('gap-2', delivered ? 'bg-success-soft border-success/30' : failed ? 'bg-danger-soft border-danger/30' : 'bg-surface')}>
      <Text className={cn('text-lg font-black', delivered ? 'text-success' : failed ? 'text-danger' : 'text-text-primary')}>
        {delivered ? 'Delivered' : failed ? 'Delivery failed' : 'Order cancelled'}
      </Text>
      {delivered ? (
        <Text className="text-xs text-text-secondary">
          {formatTime(job.pod.delivered_at) ? `At ${formatTime(job.pod.delivered_at)}` : 'Just now'}
          {job.pod.pod_type ? ` · ${POD_OPTIONS.find((p) => p.id === job.pod.pod_type)?.label ?? job.pod.pod_type}` : ''}
          {job.pod.cash_collected != null ? ` · Cash ${formatMoney(job.pod.cash_collected, job.currency)}` : ''}
        </Text>
      ) : null}
      {failed && job.failed_reason ? <Text className="text-xs text-text-secondary">Reason: {job.failed_reason}</Text> : null}
      {job.pod.pod_photo_url ? (
        <Image source={{ uri: job.pod.pod_photo_url }} style={{ height: 160, borderRadius: 12 }} contentFit="cover" />
      ) : null}
      {/* Read-only for a while after the end (the server drops `chat` once it closes). */}
      {job.chat && onChat ? <ChatButton chat={job.chat} onPress={onChat} className="mt-2" /> : null}
      <Button label="Back to home" variant="outline" size="md" className="mt-2 bg-surface" onPress={onDone} />
    </Card>
  );
}

type StepMutation = ReturnType<typeof useJobStep>;

function PhotoPicker({ uri, onChange }: { uri: string | null; onChange: (uri: string | null) => void }) {
  const pick = async () => {
    try {
      const picked = await takePhoto();
      if (picked) onChange(picked);
    } catch {
      toast.error('Could not open the camera.');
    }
  };
  if (uri) {
    return (
      <View className="overflow-hidden rounded-2xl border border-border">
        <Image source={{ uri }} style={{ height: 160 }} contentFit="cover" />
        <Pressable onPress={() => onChange(null)} className="absolute right-2 top-2 rounded-full bg-black/60 px-3 py-1">
          <Text className="text-xs font-bold text-white">Remove</Text>
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      onPress={pick}
      accessibilityRole="button"
      className="h-24 items-center justify-center rounded-2xl border-2 border-dashed border-border bg-surface-muted active:opacity-75"
    >
      <Text className="text-xl">📷</Text>
      <Text className="text-xs font-bold text-text-primary mt-1">Add a photo (optional)</Text>
    </Pressable>
  );
}

function CompleteSheet({ job, open, onClose, step }: { job: Job; open: boolean; onClose: () => void; step: StepMutation }) {
  const cashDue = job.cash_to_collect != null && job.cash_to_collect > 0 ? job.cash_to_collect : null;
  const [pod, setPod] = useState<PodType>('handed_to_customer');
  const [photo, setPhoto] = useState<string | null>(null);
  // Prefilled with the amount due until the rider edits it.
  const [cashInput, setCash] = useState<string | null>(null);
  const cash = cashInput ?? (cashDue != null ? String(cashDue) : '');

  const submit = async () => {
    const form = new FormData();
    form.append('pod_type', pod);
    if (photo) form.append('photo', photoPart(photo));
    if (cashDue != null && cash.trim() !== '') form.append('cash_collected', cash.trim());
    appendCoords(form, await currentCoords());
    step.mutate(
      { action: 'complete', formData: form },
      {
        onSuccess: () => {
          onClose();
          setPhoto(null);
          setCash(null);
          toast.success('Order delivered. Great job!');
        },
        onError: (err) => toast.error(actionErrorMessage(err)),
      },
    );
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Confirm delivery"
      description="How was the order handed over?"
      footer={
        <Button
          label="Confirm delivered"
          size="lg"
          variant="success"
          isLoading={step.isPending && step.variables?.action === 'complete'}
          onPress={submit}
        />
      }
    >
      <View className="gap-4 py-2">
        <View className="flex-row flex-wrap gap-2">
          {POD_OPTIONS.map((o) => (
            <Pressable
              key={o.id}
              onPress={() => setPod(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ selected: pod === o.id }}
              className={cn(
                'w-[48%] flex-row items-center gap-2 rounded-xl border px-3 py-3',
                pod === o.id ? 'border-brand-500 bg-brand-50' : 'border-border bg-surface',
              )}
            >
              <Text>{o.icon}</Text>
              <Text className={cn('flex-1 text-xs font-bold', pod === o.id ? 'text-brand-700' : 'text-text-secondary')}>{o.label}</Text>
            </Pressable>
          ))}
        </View>

        {cashDue != null ? (
          <Input
            label={`Cash collected (${displayCurrency(job.currency)})`}
            value={cash}
            onChangeText={(v) => setCash(v.replace(/[^\d.]/g, ''))}
            keyboardType="decimal-pad"
            hint={`Due: ${formatMoney(cashDue, job.currency)}`}
          />
        ) : null}

        <PhotoPicker uri={photo} onChange={setPhoto} />
      </View>
    </Sheet>
  );
}

/** What is still missing before "customer not reachable" can be reported. */
function UnreachableChecklist({ handoff, now }: { handoff: Handoff; now: number }) {
  return (
    <View className="gap-1 rounded-xl bg-surface-muted border border-border px-3 py-2">
      <Text className="text-[11px] font-bold uppercase tracking-wider text-text-muted">Before you can report this</Text>
      {unreachableChecklist(handoff, now).map((item) => (
        <View key={item.key} className="flex-row items-center gap-2">
          <Text className={cn('text-xs font-black', item.done ? 'text-success' : 'text-text-muted')}>{item.done ? '✓' : '○'}</Text>
          <Text
            className={cn('text-xs', item.done ? 'text-text-muted line-through' : 'font-semibold text-text-primary')}
            style={item.key === 'wait' ? { fontVariant: ['tabular-nums'] } : undefined}
          >
            {item.label}
          </Text>
        </View>
      ))}
    </View>
  );
}

function IssueSheet({ job, open, onClose, step }: { job: Job; open: boolean; onClose: () => void; step: StepMutation }) {
  const reasons = useMemo(() => issueReasons(job.issue_reasons), [job.issue_reasons]);
  const [picked, setPicked] = useState<FailReasonCode | null>(null);
  const [notes, setNotes] = useState('');
  const [photo, setPhoto] = useState<string | null>(null);

  const handoff = FINAL.includes(job.delivery_status) ? null : (job.handoff ?? null);
  const now = useDoorClock(handoff, open);
  const unreachableOk = canReportUnreachable(handoff, now);
  const hasCash = job.cash_to_collect != null && job.cash_to_collect > 0;
  // A choice that is no longer allowed (the server refused it) is dropped.
  const code = picked === 'customer_unreachable' && !unreachableOk ? null : picked;
  const selected = reasons.find((r) => r.code === code) ?? null;

  const submit = () => {
    const built = issuePayload(selected, notes);
    if (!built.ok) {
      toast.error(built.error);
      return;
    }
    const form = new FormData();
    form.append('reason_code', built.payload.reason_code);
    if (built.payload.reason) form.append('reason', built.payload.reason);
    if (photo) form.append('photo', photoPart(photo));
    step.mutate(
      { action: 'report_issue', formData: form },
      {
        onSuccess: () => {
          onClose();
          setPicked(null);
          setNotes('');
          setPhoto(null);
          toast.warning('Problem reported. Dispatch has been told.');
        },
        // `unreachable_too_soon`: the server's own message; useJobStep refreshes the job.
        onError: (err) =>
          toast.error(errorReason(err) === 'unreachable_too_soon' ? extractErrorMessage(err) : actionErrorMessage(err)),
      },
    );
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Report a problem"
      description="This ends the delivery and alerts dispatch."
      footer={
        <Button
          label="Report and end delivery"
          size="lg"
          variant="destructive"
          isLoading={step.isPending && step.variables?.action === 'report_issue'}
          disabled={!selected || (selected.code === 'other' && !notes.trim())}
          onPress={submit}
        />
      }
    >
      <View className="gap-2 py-2">
        {reasons.map((r) => {
          const isUnreachable = r.code === 'customer_unreachable';
          const blocked = isUnreachable && !unreachableOk;
          const on = code === r.code;
          return (
            <View key={r.code} className="gap-1.5">
              <Pressable
                onPress={() => setPicked(r.code)}
                disabled={blocked}
                accessibilityRole="radio"
                accessibilityState={{ selected: on, disabled: blocked }}
                className={cn(
                  'rounded-xl border p-3',
                  on ? 'border-danger bg-danger-soft' : 'border-border bg-surface',
                  blocked && 'opacity-50',
                )}
              >
                <Text className={cn('text-sm font-bold', on ? 'text-danger' : 'text-text-primary')}>{r.label}</Text>
              </Pressable>
              {isUnreachable && blocked && handoff ? <UnreachableChecklist handoff={handoff} now={now} /> : null}
              {isUnreachable && hasCash ? (
                <Text className="px-1 text-[11px] text-text-muted">
                  On a cash order, every &quot;customer not reachable&quot; report is reviewed by the team.
                </Text>
              ) : null}
            </View>
          );
        })}
        <Input
          label={code === 'other' ? 'What happened? (required)' : 'Details (optional)'}
          value={notes}
          onChangeText={setNotes}
          multiline
          maxLength={200}
          containerClassName="mt-2"
        />
        <View className="mt-2">
          <PhotoPicker uri={photo} onChange={setPhoto} />
        </View>
      </View>
    </Sheet>
  );
}

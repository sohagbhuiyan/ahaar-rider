export interface RiderUser {
  id: number;
  name: string;
  email: string;
  phone: string;
  roles: string[];
  /** False only on an account whose emailed code was never entered (such an account gets no session). */
  email_verified?: boolean;
}

export type ApprovalStatus =
  | 'pending_initial_approval'
  | 'approved_for_documents'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'suspended'
  | 'expired_documents';

export type VehicleType = 'car' | 'bike';

export interface DriverProfileState {
  id: number;
  branch_id?: number | null;
  branch_name?: string | null;
  vehicle_type?: VehicleType | null;
  vehicle_plate?: string | null;
  vehicle_model?: string | null;
  vehicle_status?: 'not_submitted' | 'submitted' | 'approved' | 'rejected';
  approval_status: ApprovalStatus;
  rejection_reason?: string | null;
  /** Stage 2 passed (may collect documents) — NOT the same as fully_verified. */
  registration_approved?: boolean;
  /** Stage 5 passed (activated by admin). */
  fully_verified?: boolean;
  initial_approved_at?: string | null;
  submitted_for_review_at?: string | null;
  /** An admin rejected a document or the vehicle; the rider must replace it. */
  action_required?: boolean;
  is_active: boolean;
  is_busy: boolean;
  can_go_online?: boolean;
}

export type DocumentType = 'iqama' | 'driving_license' | 'vehicle_registration';

export type ItemStatus =
  | 'not_submitted'
  | 'submitted'
  | 'under_review'
  | 'approved'
  | 'rejected'
  | 'expired';

export interface ChecklistItem {
  id: number | null;
  document_type: DocumentType;
  title: string;
  is_mandatory: boolean;
  number_required: boolean;
  status: ItemStatus;
  document_number: string | null;
  expiry_date: string | null;
  file_url: string | null;
  file_is_pdf: boolean;
  rejection_reason: string | null;
  is_expired: boolean;
  uploaded_at: string | null;
  /** Whole days left (0 = expires today, negative = expired). */
  days_until_expiry: number | null;
  /** Expires within 30 days. */
  expires_soon: boolean;
  /** Active riders renew approved (or expired) documents: POST /rider/documents/renewal. */
  can_renew: boolean;
  /** A renewed copy waiting for review beside this document, or the last one refused. */
  renewal: DocumentRenewal | null;
}

export interface DocumentRenewal {
  status: 'submitted' | 'rejected';
  document_number: string | null;
  expiry_date: string | null;
  file_url: string | null;
  file_is_pdf: boolean;
  rejection_reason: string | null;
  submitted_at: string | null;
}

export interface VehicleInfo {
  vehicle_type: VehicleType | null;
  vehicle_plate: string | null;
  vehicle_model: string | null;
  status: Exclude<ItemStatus, 'expired'>;
  rejection_reason: string | null;
  is_submitted: boolean;
}

/** GET /rider/documents (also returned by POST /rider/documents). */
export interface DocumentsResponse {
  approval_status: ApprovalStatus;
  rejection_reason: string | null;
  can_edit: boolean;
  /** Activated (or taken offline by expiry): documents are renewed, not edited. */
  can_renew: boolean;
  submit_blockers: string[];
  vehicle_info: VehicleInfo;
  checklist: ChecklistItem[];
  can_go_online: boolean;
}

// ---------------------------------------------------------------------------
// Delivery contract (ahaar-backend docs/delivery-api.md)
// ---------------------------------------------------------------------------

/** Stable error `reason`s from dispatch actions: `{ message, reason, errors }`. */
export type DispatchReason =
  /** Car stop of a cash plan: `cash_collected` missing or below `cash_to_collect`. */
  | 'cash_required'
  | 'already_taken'
  | 'busy'
  | 'invalid_transition'
  | 'not_dispatchable'
  | 'not_yours'
  | 'not_eligible'
  | 'wrong_vehicle'
  | 'offline'
  | 'rider_unavailable'
  /** A required document expired: renew it to take deliveries again. */
  | 'documents_expired'
  | 'already_dispatched'
  // Car routes: box QR tokens (docs/delivery-api.md, "Box labels").
  | 'invalid_token'
  | 'token_expired'
  | 'token_revoked'
  | 'wrong_run'
  | 'wrong_package'
  | 'load_incomplete'
  | 'run_not_ready'
  | 'app_update_required'
  // Bike doorstep: "customer unreachable" before arrive + calls + wait (data = the handoff).
  | 'unreachable_too_soon'
  // Delivery chat (docs/chat-api.md).
  | ChatReason;

/** GET /rider/branches (public, registration form). */
export interface PublicBranch {
  id: number;
  name: string;
  code: string | null;
  address: string | null;
}

export interface JobBranch {
  id: number;
  name: string;
  address: string | null;
  phone: string | null;
  lat: number | null;
  lng: number | null;
}

export interface Slot {
  id: number;
  name: string;
  start_time: string;
  end_time: string;
}

export type DeliveryStatus =
  | 'searching_rider'
  | 'assigned'
  | 'accepted'
  | 'heading_to_pickup'
  | 'picked_up'
  | 'on_the_way'
  | 'delivered'
  | 'failed'
  | 'cancelled';

export type JobAction =
  | 'accept'
  | 'decline'
  | 'heading_to_pickup'
  | 'pickup'
  | 'on_the_way'
  | 'arrived'
  | 'complete'
  | 'report_issue';

export type PodType = 'handed_to_customer' | 'doorstep' | 'reception' | 'security_gate';

/** An instant order open to this rider (no customer identity). */
export interface Offer {
  order_id: number;
  /** YYMMDD-NNN — the number on the bag and the kitchen ticket (e.g. 261201-001). */
  order_number?: string | null;
  delivery_status: DeliveryStatus;
  assigned_to_you: boolean;
  branch: JobBranch | null;
  /** lat/lng rounded to ~1 km. */
  drop: { area: string | null; city: string | null; lat: number | null; lng: number | null };
  distance_km: number | null;
  items_count: number;
  total_amount: number;
  currency: string;
  /** COD amount to collect at the door. */
  cash_to_collect: number | null;
  slot: Slot | null;
  delivery_date: string | null;
  offered_at: string | null;
}

/** An instant order this rider holds. */
export interface Job extends Offer {
  kind: 'order';
  /** orders.status: the money/lifecycle field, not the delivery step. */
  status: string;
  customer: { name: string | null; phone: string | null };
  /** Finished over 2 h ago: the customer phone and door are withheld (area and city kept). */
  is_redacted?: boolean;
  address: {
    line1: string | null;
    line2: string | null;
    area: string | null;
    city: string | null;
    building_number: string | null;
    short_address: string | null;
    instructions: string | null;
    lat: number | null;
    lng: number | null;
  };
  /** `kind` is sent by newer APIs: a meal box is one line the kitchen packs. */
  items: { name: string; quantity: number; unit_price: number; kind?: 'item' | 'package' }[];
  /** The customer's note for the kitchen / rider (null once the job is redacted). */
  notes?: string | null;
  next_actions: JobAction[];
  pod: {
    pod_type: PodType | null;
    pod_photo_url: string | null;
    cash_collected: number | null;
    delivered_at: string | null;
  };
  timeline: { status: string; at: string | null }[];
  accepted_at: string | null;
  picked_up_at: string | null;
  failed_reason: string | null;
  /** When "I've arrived" was pressed (newer APIs). */
  arrived_at?: string | null;
  failed_reason_code?: FailReasonCode | null;
  /** The report-issue choices, in display order (newer APIs). */
  issue_reasons?: IssueReason[];
  /** Doorstep progress while picked_up / on_the_way, else null. */
  handoff?: Handoff | null;
  /** Customer chat badge (newer APIs). `null`: no chat on this order, hide the button. */
  chat?: ChatSummary | null;
  /** The road to the kitchen (until pickup) or the customer, with ETA. Null without a fresh position. */
  route?: RiderRoute | null;
}

/**
 * The road from the rider's last reported position to where they're heading,
 * computed on the server (Google Routes with the server key, else a
 * straight-line estimate with `polyline: null`).
 */
export interface RiderRoute {
  towards: 'pickup' | 'destination';
  /** Where the line starts: the rider's last reported position. */
  from?: { lat: number; lng: number } | null;
  /** Google encoded polyline (precision 5); null = draw a dashed straight line. */
  polyline: string | null;
  distance_m: number | null;
  duration_s: number | null;
  /** ISO time of arrival. */
  eta: string | null;
  source?: string;
}

// ---------------------------------------------------------------------------
// Delivery chat (ahaar-backend docs/chat-api.md)
// ---------------------------------------------------------------------------

/** `unavailable` → `open` → `read_only` (15 min after the end, until `closes_at`) → `closed`. */
export type ChatState = 'unavailable' | 'open' | 'read_only' | 'closed';

/** Stable chat error `reason`s (backend App\Services\Chat\ChatException). */
export type ChatReason =
  | 'not_participant'
  | 'chat_unavailable'
  | 'chat_read_only'
  | 'chat_closed'
  | 'rate_limited'
  | 'invalid_message';

/** `data.chat` on GET /rider/orders/{id}: the badge, without opening the thread. */
export interface ChatSummary {
  state: ChatState;
  can_send: boolean;
  unread: number;
  closes_at: string | null;
  poll_seconds: number;
}

export interface ChatMessage {
  id: number;
  mine: boolean;
  sender_role: 'customer' | 'rider';
  kind: 'text' | 'template';
  /** Ready to show: a quick reply is already in the reader's language. */
  text: string;
  template_code: string | null;
  client_id: string | null;
  created_at: string | null;
}

export interface ChatTemplate {
  code: string;
  text: string;
}

export interface ChatMeta {
  state: ChatState;
  can_send: boolean;
  closes_at: string | null;
  poll_seconds: number;
  max_length: number;
  my_role: 'customer' | 'rider';
  /** Every message of mine with `id <= other_last_read_id` has been read. */
  other_last_read_id: number | null;
  counterpart: { role: 'customer' | 'rider'; name: string | null };
  /** This rider's own quick replies, already translated. */
  templates: ChatTemplate[];
}

/** GET /rider/orders/{id}/chat: messages oldest first (after `after_id`), capped at 100. */
export interface ChatThread {
  messages: ChatMessage[];
  meta: ChatMeta;
}

/** POST /rider/orders/{id}/chat: free text or a quick reply, always with a `client_id`. */
export type ChatSendPayload =
  | { body: string; client_id: string }
  | { template_code: string; client_id: string };

/** POST /rider/orders/{id}/report-issue `reason_code` (backend App\Services\Cod\FailReason). */
export type FailReasonCode =
  | 'customer_unreachable'
  | 'customer_refused'
  | 'wrong_address'
  | 'order_damaged'
  | 'kitchen_not_ready'
  | 'vehicle_problem'
  | 'other';

export interface IssueReason {
  code: FailReasonCode;
  label: string;
}

export type ContactChannel = 'call' | 'whatsapp' | 'sms';

/** What the rider still has to do before "customer unreachable" is accepted (backend CodHandoff). */
export interface Handoff {
  arrived_at: string | null;
  /** Logged in-app calls (WhatsApp / SMS don't count). */
  calls: number;
  min_calls: number;
  wait_minutes: number;
  /** arrived_at + wait_minutes. */
  ready_at: string | null;
  can_report_unreachable: boolean;
  missing: ('arrive' | 'calls' | 'wait')[];
}

export interface DeliveryAddress {
  line1: string | null;
  line2?: string | null;
  area?: string | null;
  city?: string | null;
  building_number?: string | null;
  short_address?: string | null;
  instructions?: string | null;
  lat?: number | null;
  lng?: number | null;
}

export interface MealItem {
  id: number;
  name: string;
  quantity: number;
  was_swapped?: boolean;
  swapped_from?: string | null;
  /** Bought on top of the plan; also listed in the stop's `extras`. */
  is_extra?: boolean;
}

/** One paid order of extra items riding on a plan meal. */
export interface StopExtra {
  order_id: number;
  order_number: string;
  payment_state: 'paid' | 'cash_due' | 'cash_collected' | 'refund_due' | 'refunded' | 'unpaid' | 'awaiting_payment' | 'awaiting_transfer';
  total_amount: number;
  cash_to_collect: number | null;
  items: { name: string; quantity: number }[];
}

export type StopStatus =
  | 'scheduled'
  | 'locked'
  | 'packed'
  | 'out_for_delivery'
  | 'delivered'
  | 'failed_attempt'
  | 'paused'
  | 'skipped'
  | 'returned';

/** The district the delivery charge is set on. `name` is null when the address is in none we know. */
export interface DistrictRef {
  key: string;
  id: number | null;
  name: string | null;
  name_ar: string | null;
  city: string | null;
}

/** An order is one customer's plan; each of its meals is one box. */
export interface BoxCounts {
  boxes: number;
  orders: number;
  delivered: number;
  failed: number;
  remaining: number;
}

export type DistrictStop = CarRunStop & { run_id: number };

export interface DistrictLocation extends BoxCounts {
  key: string;
  /** Place in the suggested order, 1 first; finished places keep the lowest numbers. */
  position: number;
  address: DeliveryAddress;
  stops: DistrictStop[];
}

export interface RouteDistrict extends DistrictRef, BoxCounts {
  /** Where to go first (or next) in this district; null when nothing is left. */
  next_location_key: string | null;
  /** What is left here in the suggested order, in a straight line from pin to pin. */
  distance_km: number;
  /** In the order to drive them. */
  locations: DistrictLocation[];
}

export interface DistrictMeal extends BoxCounts {
  slot_id: number | null;
  slot_name: string | null;
  slot_window: string | null;
  runs: { run_id: number; run_code: string; status: RunStatus; total_stops: number }[];
  /** The district of the next stop, over the whole meal. */
  next_district_key: string | null;
  starts_from: 'kitchen' | 'last_stop';
  districts: RouteDistrict[];
}

/** GET /rider/districts: everything the driver carries today, meal by meal. */
export interface DistrictDay extends BoxCounts {
  date: string;
  meals: DistrictMeal[];
}

export interface CarRunStop {
  delivery_id: number;
  stop_sequence: number;
  /** The box was scanned into the car. */
  is_loaded: boolean;
  loaded_at: string | null;
  status: StopStatus;
  /** The plan's number on the sticker, e.g. 261201-001 (newer APIs). */
  order_number?: string | null;
  plan_name?: string | null;
  district?: DistrictRef;
  customer_name: string | null;
  customer_phone?: string | null;
  /** Finished over 2 h ago: the customer phone and door are withheld (area and city kept). */
  is_redacted?: boolean;
  address: DeliveryAddress;
  /** The meal box to hand over; null on an older plan of single dishes. */
  box_name?: string | null;
  /** Everything to take before handing over: an unpaid cash plan plus cash extras. Null when nothing is due. */
  cash_to_collect?: number | null;
  plan_cash_to_collect?: number | null;
  extras_cash_to_collect?: number | null;
  /** Paid food going out with this meal. */
  extras?: StopExtra[];
  /** What was taken with this meal. */
  cash_collected?: number | null;
  items: MealItem[];
  pod?: {
    pod_type?: string | null;
    pod_photo_url?: string | null;
    delivered_at?: string | null;
  };
  failed_reason?: string | null;
  run_code?: string | null;
  slot_name?: string | null;
}

/** Loading scan progress of a route. */
export interface LoadProgress {
  total: number;
  loaded: number;
  missing: { delivery_id: number; stop_sequence: number }[];
  is_complete: boolean;
  /** An admin allowed the start without every box (audit-logged). */
  override: boolean;
}

export type RunStatus = 'draft' | 'ready' | 'loading' | 'dispatched' | 'completed';

export interface CarRun {
  kind: 'run';
  run_id: number;
  run_code: string;
  slot_name: string | null;
  slot_window: string | null;
  delivery_date: string | null;
  status: RunStatus;
  branch: JobBranch | null;
  total_stops: number;
  completed_stops: number;
  started_at: string | null;
  ready_at: string | null;
  loading: LoadProgress | null;
  can_start: boolean;
  stops: CarRunStop[];
  /** On the road: the way to the next stop, and which stop that is. */
  route?: RiderRoute | null;
  route_stop_id?: number | null;
}

/** POST /rider/runs/{id}/load. */
export interface LoadResult {
  result: 'loaded' | 'duplicate';
  delivery_id: number;
  stop_sequence: number;
  progress: LoadProgress;
}

/** GET /rider/delivery/scan/{token}: the stop behind a box on your own route. */
export interface QuickScan extends CarRunStop {
  run_id: number;
  run_status: RunStatus;
  next_action: 'load' | 'deliver' | 'none';
  maps_url: string | null;
}

/** 422 `wrong_run` data: where the box belongs. Never customer details. */
export interface WrongRunHint {
  run_code?: string | null;
  slot_name?: string | null;
  branch_name?: string | null;
  delivery_date?: string | null;
}

/** GET /rider/jobs/active: a bike Job, a car Run, or nothing. */
export type ActiveJob = Job | CarRun | null;

export interface RiderStats {
  vehicle_type: VehicleType | null;
  today: { completed: number; failed: number; cash_collected: number };
  week: { completed: number; cash_collected: number };
  total_completed: number;
  runs_completed?: number;
  currency: string;
  recent: {
    kind: 'order' | 'delivery';
    id: number;
    /** YYMMDD-NNN for an order. */
    order_number?: string | null;
    status: string;
    area: string | null;
    branch: string | null;
    cash_collected: number | null;
    currency: string | null;
    at: string | null;
  }[];
}

export type DeliveryState = 'completed' | 'pending' | 'failed' | 'delayed';
export type DeliveryKind = 'instant' | 'plan';

/** Every delivery is completed, pending or failed; `delayed` overlaps with those. */
export interface DeliveryCounts {
  total: number;
  completed: number;
  pending: number;
  failed: number;
  /** delivered_late + overdue */
  delayed: number;
  delivered_late: number;
  overdue: number;
  /** Percent of the completed ones; null when none is completed. */
  on_time_rate: number | null;
  cash_collected: number;
}

export interface DeliverySummary extends DeliveryCounts {
  instant: DeliveryCounts;
  plan: DeliveryCounts;
}

/** GET /rider/reports */
export interface DeliveryReport {
  period: { from: string; to: string };
  currency: string;
  instant_target_minutes: number;
  totals: DeliverySummary;
  daily: (DeliverySummary & { date: string })[];
}

/** One line of GET /rider/reports/history */
export interface DeliveryRecord {
  kind: DeliveryKind;
  id: number;
  reference: string | null;
  date: string;
  state: Exclude<DeliveryState, 'delayed'>;
  due_at: string | null;
  ended_at: string | null;
  is_delayed: boolean;
  late_minutes: number;
  area: string | null;
  branch: string | null;
  meal: string | null;
  route: string | null;
  box: string | null;
  items: { name: string; quantity: number }[];
  payment_method: string | null;
  total_amount: number | null;
  cash_collected: number | null;
  currency: string | null;
  failed_reason: string | null;
}

export interface LocationPoint {
  lat: number;
  lng: number;
  heading?: number | null;
  speed?: number | null;
  accuracy?: number | null;
  recorded_at?: string;
}

// ---------------------------------------------------------------------------
// Inbox (GET /notifications): the same messages that went out as pushes.
// ---------------------------------------------------------------------------

export interface AppNotification {
  id: string;
  type: string | null;
  title: string | null;
  body: string | null;
  order_id: number | null;
  order_number?: string | null;
  delivery_id: number | null;
  run_id: number | null;
  status: string | null;
  read_at: string | null;
  created_at: string | null;
}

export interface NotificationsPage {
  data: AppNotification[];
  meta: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
    unread_count: number;
  };
}

# AHAAR Rider: first Play Store launch

Everything needed to publish `store.ahaarrider` for the first time. Written 2026-12-01 from the repo at commit `1bea610` and the live EAS project. Answers in the compliance sections follow what the code does, not what we would like it to do; where the two differ it is called out.

| | |
| --- | --- |
| Package | `store.ahaarrider` (permanent once uploaded) |
| Version | `1.0.0` |
| versionCode | EAS-managed. Counter reads `1`, so the first production build is `2` (see 6.2) |
| EAS project | `f293ccf3-0d21-46c5-ba30-9813072fd282` |
| API | `https://api.ahaar.store/api/v1` (default in `src/lib/api/client.ts`) |
| Stack | Expo SDK 57, React Native 0.86 |
| App language | English only (no Arabic UI yet) |

---

## 1. Fix before the production build

These need code or content changes. 1.2 and 1.3 were done on 2026-12-02; the rest are open.

### 1.1 Launcher name is `ahaar-rider`

`app.json` → `expo.name` is `"ahaar-rider"`, and that string is the label under the icon on the phone. Change it to `"AHAAR Rider"` (leave `slug` alone).

### 1.2 The live rider privacy policy contradicts the app (done 2026-12-02)

**Fixed.** The policy at `/rider-privacy-policy` was rewritten in English, Arabic and Bangla to match the app: package `store.ahaarrider`, background location during deliveries, documents, photos, chat, push token, 7-day GPS retention, and the real service providers. What it replaced, for the record:

`https://www.ahaar.store/en/rider-privacy-policy` is live, but (source: `ahaar/src/locales/*/legal.json` → `riderPrivacy`):

| Policy says | App does |
| --- | --- |
| Package `com.sohagexpo.ahaarrider` (and `store.ahaar-rider` in the meta description) | `store.ahaarrider` |
| "Foreground Location ... No background tracking when app is closed" | Requests `ACCESS_BACKGROUND_LOCATION`, runs a foreground service, and keeps sending while a job is in hand even if the app is swiped away (`killServiceOnDestroy: false`) |
| Location "while online on an active shift" | Location is sent from accepting an order until it ends, not for the whole shift |

Google compares the policy with the background-location declaration. A policy that says "no background tracking" next to a manifest that requests it is a standard rejection. Rewrite the policy to say: location is collected **in the background, including when the app is closed or not in use, only while the rider has an accepted delivery**, and is shown to the kitchen, dispatch and that order's customer. Also list: ID/licence/vehicle document photos, proof-of-delivery photos, chat messages, push token.

### 1.3 No account deletion path inside the app (done 2026-12-02)

**Fixed.** Profile → Delete account asks for the password and calls `POST /rider/me/delete`, which deletes the account on the server at once (documents and files, vehicle details, GPS points, push tokens, sessions; name, email and phone anonymised). It is refused while a delivery or route is in hand. The web page for Play is `https://www.ahaar.store/rider-delete-account`. This needs a new app build to reach riders. The original finding:

Riders create their account in the app (`RegisterSheet`), so Play's account-deletion rule applies: a way to request deletion must be reachable **from inside the app** and from a web URL. The web portal exists (`https://www.ahaar.store/rider-delete-account`), but the Profile tab only has "Sign Out". Add a "Delete account" row in Profile that opens the portal, and confirm the portal and backend actually handle rider accounts.

### 1.4 Tighten the background-location disclosure wording

`src/app/location-permission.tsx` is the prominent disclosure and it is shown before the system prompt, which is right. Google reviewers look for a sentence in this shape. Add it as the screen's body text:

> AHAAR Rider collects location data to share your live position with the kitchen and the customer during a delivery, even when the app is closed or not in use.

Current text says "even when your phone is in your pocket or another app is open", which is the same idea without the words reviewers match on.

### 1.5 Strip permissions the app does not use

`app.json` has no `android.blockedPermissions`. Libraries and the Expo template add extras to the merged manifest. Add:

```json
"blockedPermissions": [
  "android.permission.RECORD_AUDIO",
  "android.permission.SYSTEM_ALERT_WINDOW",
  "android.permission.READ_MEDIA_IMAGES",
  "android.permission.READ_MEDIA_VIDEO",
  "android.permission.READ_MEDIA_AUDIO"
]
```

`READ_MEDIA_*` in a manifest triggers Play's Photo and Video Permissions declaration; the document picker uses the system photo picker and does not need them. After the first upload, check **App bundle explorer → Permissions** against the table in 4.1.

### 1.6 `eas.json` production profile

It works as is (store distribution and AAB are the defaults, `environment: "production"` is set). Make the output explicit:

```jsonc
"production": {
  "autoIncrement": true,
  "environment": "production",
  "android": { "buildType": "app-bundle" }   // add
}
```

Optional: an explicit `"env": { "EXPO_PUBLIC_API_URL": "https://api.ahaar.store/api/v1" }` so the build never depends on the fallback constant.

### 1.7 Decide: English-only launch

The UI has no Arabic. That does not block review, but most riders in Saudi Arabia will expect Arabic, Urdu, Hindi or Bangla. If you publish the Arabic listing below, say in it that the app is currently in English (the Arabic copy does).

---

## 2. Store listing

Play limits: title 30, short description 80, full description 4000. Counts below were measured.

### 2.1 English (`en-US`, default)

**App title** (11)

```
AHAAR Rider
```

Alternative with a keyword (26): `AHAAR Rider: Delivery App`

**Short description** (73)

```
Deliver AHAAR food orders and meal plans. For approved AHAAR riders only.
```

**Full description** (2,282)

```
AHAAR Rider is the delivery app for riders and drivers who deliver for AHAAR, the food and meal-plan service in Saudi Arabia.

This app is for AHAAR delivery partners only. To order food, download the "Ahaar" customer app instead.

HOW IT WORKS

1. Apply in the app with your name, phone, email and your AHAAR branch.
2. After the first approval, upload your documents: Iqama, driving licence and vehicle registration, plus your vehicle details.
3. Once the AHAAR team verifies and activates your account, go online and start delivering.

BIKE RIDERS: INSTANT ORDERS
• Get a loud alert when a new order is available near your branch
• See the pickup branch, drop-off area, distance and cash to collect before you accept
• First rider to accept gets the order
• Follow clear steps: head to the kitchen, pick up, on the way, arrived, delivered

CAR DRIVERS: MEAL-PLAN ROUTES
• Receive your delivery run for the time slot
• Scan the QR sticker on every box while loading, so nothing is left behind
• Quick Scan at each stop shows the right customer and address for the box in your hand
• Deliver stop by stop

BUILT FOR THE ROAD
• Map with the road route and estimated arrival time
• One tap to open turn-by-turn navigation
• Call or message the customer, or use in-app chat with ready-made quick replies
• Cash on delivery: the app shows the exact amount to collect
• Proof of delivery: record how the order was handed over and add a photo
• Report a problem in a few taps if the customer cannot be reached

STAY IN CONTROL
• Go online and offline whenever your shift starts and ends
• See your completed deliveries and performance
• Notification inbox so you never miss an update
• Track your document status and replace an expired or rejected document from your phone

LOCATION
While you have an accepted delivery, AHAAR Rider shares your location with the kitchen, AHAAR dispatch and the customer you are delivering to, including when the app is in the background or closed. A notification stays visible the whole time. Sharing stops when the delivery ends. Location is not shared when you have no active delivery.

CAMERA
The camera is used to scan box QR stickers, take proof-of-delivery photos and photograph your documents for verification.

Need help? Contact info@ahaar.store
```

### 2.2 Arabic (`ar`)

Have a native speaker review before publishing.

**App title** (14)

```
أهار للمندوبين
```

Or keep `AHAAR Rider` so riders searching the Latin name find it.

**Short description** (69)

```
وصّل طلبات أهار وخطط الوجبات. التطبيق خاص بمندوبي أهار المعتمدين فقط.
```

**Full description** (1,951)

```
تطبيق AHAAR Rider هو تطبيق التوصيل الخاص بالمندوبين والسائقين الذين يوصّلون طلبات أهار، خدمة الطعام وخطط الوجبات في المملكة العربية السعودية.

هذا التطبيق لشركاء التوصيل لدى أهار فقط. لطلب الطعام حمّل تطبيق العملاء "Ahaar".

ملاحظة: واجهة التطبيق متوفرة حالياً باللغة الإنجليزية.

كيف يعمل

1. قدّم طلبك من داخل التطبيق باسمك ورقم جوالك وبريدك الإلكتروني وفرع أهار الذي تتبعه.
2. بعد الموافقة الأولية ارفع مستنداتك: الإقامة، رخصة القيادة، استمارة المركبة، مع بيانات مركبتك.
3. بعد أن يتحقق فريق أهار من حسابك ويفعّله، فعّل وضع "متصل" وابدأ التوصيل.

مندوبو الدراجات: الطلبات الفورية
• تنبيه صوتي واضح عند توفر طلب جديد قرب فرعك
• اعرف فرع الاستلام ومنطقة التسليم والمسافة والمبلغ النقدي قبل القبول
• أول مندوب يقبل الطلب يحصل عليه
• خطوات واضحة: التوجه إلى المطبخ، الاستلام، في الطريق، الوصول، التسليم

سائقو السيارات: مسارات خطط الوجبات
• استلم مسار التوصيل الخاص بالفترة الزمنية
• امسح رمز QR على كل صندوق أثناء التحميل حتى لا يُنسى أي صندوق
• المسح السريع عند كل محطة يعرض العميل والعنوان الصحيحين للصندوق
• سلّم محطة بعد محطة

مصمم للطريق
• خريطة تعرض مسار الطريق ووقت الوصول المتوقع
• افتح الملاحة بضغطة واحدة
• اتصل بالعميل أو راسله، أو استخدم المحادثة داخل التطبيق مع ردود جاهزة
• الدفع عند الاستلام: يعرض التطبيق المبلغ المطلوب تحصيله بدقة
• إثبات التسليم: سجّل طريقة التسليم وأضف صورة
• بلّغ عن مشكلة بسهولة إذا تعذّر الوصول إلى العميل

تحكم كامل
• فعّل وضع "متصل" أو "غير متصل" مع بداية ونهاية دوامك
• اطّلع على توصيلاتك المكتملة وأدائك
• صندوق إشعارات حتى لا يفوتك أي تحديث
• تابع حالة مستنداتك واستبدل المستند المنتهي أو المرفوض من جوالك

الموقع
أثناء وجود توصيل مقبول لديك، يشارك التطبيق موقعك مع المطبخ وفريق التوزيع في أهار والعميل الذي توصّل له، حتى عندما يكون التطبيق في الخلفية أو مغلقاً. يبقى إشعار ظاهراً طوال الوقت. تتوقف المشاركة عند انتهاء التوصيل، ولا يُشارك موقعك عندما لا يكون لديك توصيل نشط.

الكاميرا
تُستخدم الكاميرا لمسح رموز QR على الصناديق، والتقاط صور إثبات التسليم، وتصوير مستنداتك للتحقق.

للمساعدة: info@ahaar.store
```

### 2.3 Category, tags, contact

| Field | Value |
| --- | --- |
| App or game | App |
| Category | **Business** (alternative: Maps & Navigation) |
| Tags | Pick from Play's list the closest to: Delivery, Business, Productivity. Do not pick "Food delivery"; that describes the customer app |
| Email | `info@ahaar.store` (the address the app and policy already use) |
| Phone | `<+966 ...>` optional, shown publicly |
| Website | `https://www.ahaar.store` |
| Privacy policy | `https://www.ahaar.store/rider-privacy-policy` |
| Account deletion URL | `https://www.ahaar.store/rider-delete-account` |
| Countries | Saudi Arabia. Add Bangladesh only if testers there install from Play |
| Price | Free, no ads, no in-app purchases |

### 2.4 Graphics

| Asset | Spec | Status |
| --- | --- | --- |
| App icon | **512 × 512** PNG, 32-bit, max 1024 KB | `assets/images/brand/icon-512.png` exists. Use a full-bleed square with no transparent corners; Play applies its own rounding |
| Feature graphic | **1024 × 500** JPG or 24-bit PNG, no alpha | To make. Rider mark on brand orange `#FF7A00`, one line such as "Deliver with AHAAR". Keep text in the centre |
| Phone screenshots | 2 to 8, PNG/JPG, 9:16, each side 320–3840 px. Use **1080 × 1920** | To capture |
| 7" / 10" tablet screenshots | Optional | Skip; phone-only layout |
| Promo video | Optional YouTube URL | Skip |

Suggested screenshots, in order, taken from a release build with realistic data:

| # | Screen | Caption |
| --- | --- | --- |
| 1 | Home tab, online, incoming order card | New orders, the moment they are ready |
| 2 | Order screen with map, route and ETA chip | The fastest road to the customer |
| 3 | Job stepper mid-delivery | One clear step at a time |
| 4 | Box QR scanner (car route) | Scan every box. Nothing left behind |
| 5 | Cash to collect + proof of delivery | Cash and proof of delivery, sorted |
| 6 | Customer chat with quick replies | Reach the customer in one tap |
| 7 | Earnings / performance tab | See what you have delivered |
| 8 | Document checklist | Get verified from your phone |

Blur or fake any real customer name, phone number and address.

---

## 3. App access (reviewer instructions)

App content → App access → **"All or some functionality is restricted"** → add instructions.

The whole app sits behind a login, and a new account cannot reach the delivery screens until AHAAR staff approve it twice (registration, then documents). A reviewer who registers a fresh account sees only "application pending" and the submission is rejected as "unable to review". So give Google a **pre-approved** account.

### Prepare before submitting

- [ ] Create a rider in the admin panel, or register in the app and approve it through every stage until it is fully verified and can go online. Vehicle type: **bike** (the simplest flow; no QR boxes needed).
- [ ] Use an email and a password. The login field accepts email or phone.
- [ ] Reviewers are not in Riyadh, so they will never be "near" a branch and may not receive automatic offers. **Manually assign a test order to this rider from the admin panel** so it is waiting in the Orders tab, and keep a fresh one assigned for the whole review (reviews can take 7+ days; re-assign daily, or exempt this account from offer expiry).
- [ ] Use a test customer and a test address on that order. Mark it cash on delivery so the cash screen shows.
- [ ] Make sure staff do not suspend, reassign or clean up this account during review.
- [ ] Record a 60–90 second screen video of the full flow on a real phone (needed for 4.2 and 4.3 anyway) and put the unlisted YouTube link in the notes.

### Paste into Play Console

```
Username: <reviewer-rider@ahaar.store>
Password: <password>

AHAAR Rider is an internal work app for delivery riders employed or contracted by AHAAR (food delivery, Saudi Arabia). New riders apply in the app and are approved by AHAAR staff before they can deliver, so a newly registered account only shows an "application under review" screen. The account above is already fully approved.

Steps:
1. Open the app, tap "Sign in", enter the credentials above.
2. Allow notifications when asked.
3. On Home, switch the toggle to go online. The app explains location sharing and then asks for location permission. Choose "Allow all the time" to test background tracking, or "Only while the app is open".
4. Open the Orders tab. A test delivery is already assigned to this account (we assign it manually because live offers only go to riders near our branches in Saudi Arabia).
5. Open the order and follow the steps: Heading to pickup > Picked up > On the way > Arrived > Delivered. While the order is active a "Delivering order…" notification is shown and location is shared, including with the app in the background. It stops when the order is delivered.
6. At delivery the app asks how the order was handed over and optionally takes a photo with the camera.
7. The QR box scanner is used only by car drivers on meal-plan routes and is shown in the video below.

Demo video (full flow incl. background location and QR scanning): <YouTube link>

No payment is taken in the app. Cash on delivery is collected in person for food, so Google Play Billing does not apply.
Contact during review: info@ahaar.store, <phone>
```

---

## 4. Compliance declarations

### 4.1 Permissions in the build

| Permission | Source | Used for | Console form |
| --- | --- | --- | --- |
| `ACCESS_FINE_LOCATION`, `ACCESS_COARSE_LOCATION` | `app.json` | Rider position during a delivery, distance to orders | Location declaration (4.2) |
| `ACCESS_BACKGROUND_LOCATION` | `app.json` | Keep sharing position with the screen off or app closed while a job is in hand | **Location declaration + video (4.2)** |
| `FOREGROUND_SERVICE`, `FOREGROUND_SERVICE_LOCATION` | `app.json` | The persistent "Delivering order…" service | **Foreground service declaration + video (4.3)** |
| `POST_NOTIFICATIONS` | `app.json` | New-order alerts, order updates, chat | None |
| `CAMERA` | `app.json`, expo-camera, expo-image-picker | QR box scanning, proof-of-delivery photo, document photos | None (covered by Data safety) |
| `VIBRATE` | expo-haptics | New-order ring, scan feedback | None |
| `MODIFY_AUDIO_SETTINGS` | expo-audio | Play the new-order sound | None |
| `RECEIVE_BOOT_COMPLETED`, `WAKE_LOCK` | expo-notifications / Firebase | Push delivery | None |
| `READ/WRITE_EXTERNAL_STORAGE` (max SDK 32) | expo-image-picker | Gallery pick on Android 12 and older | None |
| `INTERNET`, `ACCESS_NETWORK_STATE` | default | API | None |

Not used and must not appear: `RECORD_AUDIO`, `READ_MEDIA_*`, `SYSTEM_ALERT_WINDOW`, SMS/call-log permissions. Calling and messaging the customer open the phone's dialer, SMS app or WhatsApp through links; the app holds no telephony permission.

### 4.2 Location permissions declaration (background location)

App content → Sensitive app permissions → **Location permissions**.

**Does your app access location in the background?** Yes.

**What is the main purpose of your app?**

```
AHAAR Rider is the work app for AHAAR's food delivery riders. Its core purpose is to let a rider accept a delivery and carry it out while the kitchen, AHAAR dispatch and the customer follow the rider's live position.
```

**Describe one location-based feature that needs background access** (field limit 500 characters)

```
Live delivery tracking. From the moment a rider accepts an order until it is delivered, the app sends the rider's position to AHAAR so the customer, kitchen and dispatch can follow the delivery and see the arrival time. Riders keep the phone in a pocket or mount with the screen off, or switch to a navigation app, so tracking must continue in the background. A persistent notification is shown throughout, and tracking stops automatically when the delivery ends or the rider signs out.
```

**Video instructions**: an unlisted YouTube link, about 30–60 seconds, recorded on a real device with the release build, showing in this order:

1. The in-app disclosure screen ("Share your location while you deliver").
2. The Android permission dialogs, choosing "Allow all the time".
3. Accepting an order; the "Delivering order…" notification appears.
4. Pressing Home or opening Google Maps; the notification stays.
5. The customer app (or admin map) showing the rider moving.
6. Completing the delivery; the notification disappears.

Facts from the code you can state if asked:

- Starts at accept (bike) or route departure (car), stops at delivered/failed/sign-out, or when the server answers that no job is in hand (`src/lib/location/backgroundLocation.ts`).
- Being online without an active delivery does not run the background service.
- Sends every 30 s heading to the kitchen, 15 s on the road, 8 s within 500 m of the customer.
- The rider may decline background access ("Only while the app is open") and still deliver; tracking then works with the app open.

### 4.3 Foreground service declaration

App content → **Foreground service permissions** (asked because the app targets Android 14+ and declares `FOREGROUND_SERVICE_LOCATION`).

- Type: **Location**
- Use case: choose the option closest to delivery tracking. If the list offers "User-initiated location sharing", take it; otherwise "Other" with the text below. (Option labels change; pick by meaning.)

```
While a rider has an accepted delivery, a foreground service with a visible notification ("Delivering order… AHAAR is sharing your location with the kitchen and the customer") keeps sending the rider's position so the customer can track the order. The rider starts it by accepting the order. It stops when the order is delivered, fails, or the rider signs out. Deferring or interrupting it would freeze the customer's tracking map mid-delivery.
```

- Video: the same link as 4.2.

### 4.4 Data safety form

**Collects or shares user data?** Yes. **Encrypted in transit?** Yes (HTTPS only). **Can users request deletion?** Yes, URL in 2.3. **Account creation:** username/password inside the app.

| Play data type | Collected | Shared | Required? | Purposes | What it is in the app |
| --- | --- | --- | --- | --- | --- |
| Location → Precise location | Yes | No¹ | Required | App functionality | GPS during an active delivery, foreground and background |
| Location → Approximate location | Yes | No¹ | Required | App functionality | Same stream at lower accuracy on the way to the kitchen |
| Personal info → Name | Yes | No | Required | App functionality, Account management | Registration |
| Personal info → Email address | Yes | No | Required | App functionality, Account management | Registration, login |
| Personal info → Phone number | Yes | No | Required | App functionality, Account management | Registration, login, customer contact |
| Personal info → User IDs | Yes | No | Required | App functionality, Account management | Rider ID |
| Personal info → Other info | Yes | No | Required | App functionality, Fraud prevention/security/compliance | Iqama number, driving licence number, expiry dates, vehicle type, plate, model, branch |
| Photos and videos → Photos | Yes | No | Required | App functionality, Fraud prevention/security/compliance | Photos of Iqama, licence, vehicle registration; proof-of-delivery photo (optional per delivery) |
| Messages → Other in-app messages | Yes | No | Optional | App functionality | Chat with the customer on an active order |
| Device or other IDs | Yes | No | Required | App functionality | Firebase push token sent to `/device-tokens` |

¹ The position is shown to the customer and AHAAR staff. That is the service the rider is performing, disclosed in-app before the permission prompt, and goes to no third-party company, so it is answered "not shared". If you prefer the cautious reading, mark Location as shared for "App functionality"; either answer passes review as long as the privacy policy says the same thing.

Everything is processed non-ephemerally (stored on the server).

**Not collected:** financial or payment info (no payments in the app; cash amounts belong to the order), health, contacts, calendar, audio, files, web history, app activity analytics, crash logs or diagnostics (the rider app has no Sentry or analytics SDK), advertising ID.

**Not declared because it is not the rider's data:** customer name, phone, address and order contents shown to the rider. They are withheld again 2 hours after the delivery ends.

Third-party SDKs that process data as service providers: Google Maps SDK (map tiles), Firebase Cloud Messaging (push). Name both in the privacy policy.

### 4.5 Camera

No Console form. Requirements already met in code:

- Permission is requested at the moment of use (opening the scanner, taking a photo), not at launch.
- Rationale string: "AHAAR Rider uses the camera to scan the QR sticker on subscription boxes and to take proof-of-delivery photos."
- No audio is recorded (`recordAudioAndroid: false`, `microphonePermission: false`).
- QR frames are decoded on the device; only the decoded token is sent. Photos are uploaded only when the rider attaches one.

Extend the rationale string to mention document photos, since `document-upload.tsx` uses the camera for those too.

### 4.6 Notifications

No Console form. The Android 13+ prompt is requested after sign-in (`registerDevicePush`). Used for new-order offers (custom `new_order.wav` channel), order updates and chat. No marketing notifications; state that if asked.

### 4.7 Content rating (IARC questionnaire)

Category: **Utility, Productivity, Communication or Other**.

| Question | Answer |
| --- | --- |
| Violence, fear, sexuality, language, drugs, gambling | No to all |
| Users can interact or exchange content (chat) | **Yes**: one-to-one text chat between rider and the customer of an active order |
| Shares the user's current physical location with other users | **Yes**: the customer of the active order sees the rider's position |
| Allows purchase of digital goods | No |
| Shares personal info with third parties | No |
| Unrestricted internet / browser | No |

Expected rating: Everyone / PEGI 3 / IARC 3+, possibly with a "Users interact" and "Shares location" descriptor.

### 4.8 Remaining App content items

| Item | Answer |
| --- | --- |
| Target audience | **18 and over** only. Not appealing to children |
| Ads | No ads |
| News app | No |
| Government app | No |
| Financial features | None |
| Health | None |
| Advertising ID | Not used. If Console flags `com.google.android.gms.permission.AD_ID` in the bundle, answer "No" and block that permission |

---

## 5. Play Console account notes

- **Personal developer accounts created after November 2023** must run a closed test with at least 12 testers for 14 continuous days before each new app gets production access. That applies to this app even though Ahaar is already published. Organisation accounts are exempt. Check which you have before planning a date.
- This is a staff tool. If you do not want it in public search at all, the alternative is Managed Google Play (private app for an organisation). A public listing limited to Saudi Arabia is simpler and is what this guide assumes.
- Expect a longer first review (often 3–7 days, more with a background-location declaration).

---

## 6. First EAS production build

### 6.1 Already in place

- [x] EAS project linked; `eas.json` has a `production` profile with `environment: "production"` and `autoIncrement`
- [x] `GOOGLE_MAPS_ANDROID_API_KEY` is set in the EAS `production` environment (also `preview`)
- [x] `google-services.json` contains the `store.ahaarrider` client (push)
- [x] Android keystore exists on EAS (preview builds are signed with it)

### 6.2 Version

- `version` stays `1.0.0`.
- versionCode: the EAS counter reads `1` and `autoIncrement` adds one before a build, so the first AAB will be **2**. Play has no minimum, so 2 is fine as a first upload. If you want it to be 1, there is no need; do not fight the counter.
- Preview and development builds do not increment the counter.

### 6.3 Before building

- [ ] Section 1 fixes merged: app name, blocked permissions, disclosure wording, delete-account link, camera rationale
- [ ] `pnpm typecheck && pnpm lint && pnpm test` pass
- [ ] `npx expo-doctor` clean
- [ ] Confirm the maps key: `eas env:list --environment production`
- [ ] Backend live with rider endpoints, FCM credentials, and `/geo` route key
- [ ] Reviewer rider account prepared (section 3)
- [ ] Privacy policy rewritten and deployed (1.2)

### 6.4 Build

```bash
cd ahaar-rider
eas build --platform android --profile production
```

Check in the log: production environment loaded with `GOOGLE_MAPS_ANDROID_API_KEY`, version `1.0.0`, an `.aab` artifact.

### 6.5 Create the app and upload

1. Play Console → **Create app** → name `AHAAR Rider`, default language English (US), App, Free.
2. Test and release → **Internal testing** → Create new release → accept **Play App Signing** → upload the `.aab`. The package name `store.ahaarrider` is locked from this moment.
3. Add testers (email list) and install from the opt-in link.

### 6.6 Add the Play signing SHA-1 to the Maps key (do not skip)

Play re-signs the app with a key that only exists after step 6.5.

1. Play Console → Test and release → Setup → **App signing** → copy the "App signing key certificate" SHA-1.
2. `eas credentials -p android` → production → copy the upload keystore SHA-1.
3. Google Cloud Console → Credentials → the rider's Android Maps key → Android apps → both entries present:
   - `store.ahaarrider` + EAS upload SHA-1
   - `store.ahaarrider` + Play App Signing SHA-1
4. API restriction: Maps SDK for Android only.

No rebuild is needed; the restriction is server-side. Without the second fingerprint the map is grey for every rider who installs from Play, and the OpenStreetMap fallback does not kick in because the key is present.

### 6.7 Test the Play-installed build on a real phone

- [ ] Sign in, notification prompt, go online
- [ ] Location disclosure → "Allow all the time" → accept an order → notification shows → lock the phone for 5 minutes → customer tracking keeps moving
- [ ] Swipe the app away mid-delivery: tracking continues; complete the order: notification goes
- [ ] Map draws with route and ETA
- [ ] New-order push rings with the app closed
- [ ] QR box scan and load scan on a car route
- [ ] Proof-of-delivery photo uploads; document photo uploads
- [ ] Call, SMS, WhatsApp and Navigate buttons open the right apps
- [ ] Fresh registration reaches "application under review"

### 6.8 Finish the listing and submit

- [ ] Store listing (section 2), graphics uploaded
- [ ] App access (3), Location (4.2), Foreground service (4.3), Data safety (4.4), Content rating (4.7), Target audience, Ads, Privacy policy URL, Data deletion URL
- [ ] Countries: Saudi Arabia
- [ ] Closed test for 14 days if the account type requires it (section 5)
- [ ] Production → Create release → add the tested bundle from the library → release notes → send for review

First release notes:

```
First release of AHAAR Rider: accept deliveries, navigate, scan boxes, chat with customers and record proof of delivery.
```

# AHAAR Rider: new release (1.0.0 → 1.1.0)

Release guide for the next build of `store.ahaarrider`. Rewritten 2026-12-30, checked against the EAS build list. First-launch material (listing, declarations, reviewer account, Maps key) stays in `playstore.md`.

**This release needs a new build.** 1.0.0 cannot receive updates over the air. After this release, small fixes can be sent that way.

## 1. Version numbers

| | Previous store build | This release |
| --- | --- | --- |
| `version` (versionName) | `1.0.0` | **`1.1.0`**, already set in `app.json` and `package.json` |
| `android.versionCode` | `4` | **`5`**, assigned by EAS; a failed build can use one up |
| Commit | `96493c8` (2026-12-03) | the "Release 1.1.0" guide commit or later |

- The version stays `1.1.0`, because no `.aab` for Play was ever built with it.
- **The 1.1.0 test APK of 2026-12-29 is older than this release.** It was built from `251f37c` and does not have deliveries by district. Drivers who use it need the new build too.
- If 1.0.0 was never published on Play, this is the first upload: follow `playstore.md` section 6, and where it says `1.0.0` read `1.1.0`.

## 2. What changed since 1.0.0

### New

| Area | Change |
| --- | --- |
| Deliveries by district | Plan boxes are grouped by meal, district, location and order, with counts and progress |
| Map and order of stops | Numbered pins and a suggested order. Navigate opens Google Maps at the exact saved pin, then the app shows the next location |
| Two addresses per plan | Lunch and dinner of one customer can be at different addresses. Each box shows the right one; the driver does nothing extra |
| Delivery reports | Deliveries per day and month, with history, on the Earnings tab |
| Extra food | Dishes a customer added to a plan meal are listed at the stop |
| "No internet" notice | A strip on top of every screen. Screens catch up when the connection is back |
| Crash screen | A screen that fails shows "Try again" instead of closing the app |
| Crash reports | Sentry, only when a DSN is set. No screenshots or customer data are sent |
| Over-the-air updates | `expo-updates`, with the channels development, preview and production |

### Fixed

| Area | Before | Now |
| --- | --- | --- |
| Location on bad mobile data | One hanging request stopped all later positions | Given up after 20 seconds; the next position tries again |
| Positions without internet | Lost when Android closed the app | Kept on the phone (45 minutes, 60 points) and sent later |
| Busy server | Every phone retried at once | Retries are spread out |
| Backup map | The provider now asks for a paid key | OpenStreetMap |
| Opening picture | 568 kB | 117 kB |

No permission changed.

## 3. Before you build

- [x] Backend with district delivery and two addresses is live (2026-12-30)
- [x] `GOOGLE_MAPS_ANDROID_API_KEY` is in the EAS production environment (checked 2026-12-30)
- [ ] The same key is in the **preview** environment, if you build the test APK: `eas env:list --environment preview`
- [ ] Optional, recommended: a Sentry project, then `eas env:create --name EXPO_PUBLIC_SENTRY_DSN --environment production`
- [x] Type check clean, 125 tests pass (2026-12-30)
- [ ] Working tree clean and pushed; build from the release commit

## 4. Build

```bash
cd ahaar-rider
eas build --platform android --profile preview      # an APK for a phone test first
eas build --platform android --profile production   # the .aab for Play
```

Check the result: version `1.1.0`, versionCode `5`, channel `production`.

**Do not build from the local `android` folder** (Android Studio or Gradle). It is old and still says version `1.0.0`, versionCode `1`. EAS does not use it.

The preview APK and the Play version can be signed with different keys. If Android refuses to install one over the other, finish open deliveries, uninstall the old one, then install and sign in again.

### Test on a real phone (not done yet)

- [ ] Go online, accept an order, lock the phone for 5 minutes: the customer's map keeps moving
- [ ] **District run:** staff mark a car route ready; the driver sees the districts, the map with numbered pins and the suggested order
- [ ] **Navigate** opens Google Maps at the right door; after a delivery the next location is shown
- [ ] **Two addresses:** a customer with lunch at the office and dinner at home shows up at the right place for each meal
- [ ] During a delivery, flight mode on for 3 minutes: the notice shows. Off again: it goes, and the position catches up
- [ ] The same, but swipe the app away while offline
- [ ] New-order push rings with the app closed
- [ ] Scan boxes, upload a proof photo, complete the delivery
- [ ] A plan meal with extra food shows the extras at the stop
- [ ] Earnings: today, this month and history open

## 5. Play Console

1. Internal testing → Create new release → upload the `.aab` → paste the notes below → roll out, then run the phone test.
2. Production → Add from library → staged rollout 20%, then 100% after 24–48 hours without crashes.
3. **Data safety:** with a Sentry DSN set, declare crash logs (Collected, App functionality, not shared). Other answers stay the same.

The rider app has no update popup. Tell the drivers yourself when the new version is on Google Play.

## 6. "What's new" release notes

Play limit: 500 characters per language. Have a native speaker read the `ar` block.

`en-US`

```
What's new in 1.1.0

• Meal deliveries grouped by district, with a map
• Suggested order of stops, and the next location after each delivery
• Navigation opens at the exact address
• See your deliveries per day and month
• Extra food ordered with a meal is shown at the stop
• Location sharing keeps working on weak internet
• A clear notice when you are offline
```

`ar`

```
الجديد في الإصدار 1.1.0

• توصيل الوجبات مرتب حسب الحي مع خريطة
• ترتيب مقترح للمحطات، وعرض الموقع التالي بعد كل توصيلة
• الملاحة تفتح عند العنوان الدقيق
• اطّلع على توصيلاتك لكل يوم وشهر
• تظهر الأطعمة الإضافية المطلوبة مع الوجبة عند نقطة التوصيل
• تستمر مشاركة الموقع حتى مع ضعف الإنترنت
• تنبيه واضح عند انقطاع الاتصال
```

## 7. After release

- [ ] Watch Android vitals and Sentry for 48 hours
- [ ] Tag the commit you built: `git tag v1.1.0-5`
- [ ] Later fixes without native changes: `eas update --channel production`. They reach 1.1.0 installs from Play only; test APKs listen to `preview`

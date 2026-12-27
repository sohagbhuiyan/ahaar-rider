# AHAAR Rider: new release (1.0.0 → 1.1.0)

Release guide for the next build of `store.ahaarrider`. Written 2026-12-27. First-launch material (listing, declarations, reviewer account, Maps key) stays in `playstore.md`.

**This release needs a new build.** It adds two native packages (`@sentry/react-native`, `expo-updates`), so it cannot be sent to installed apps. After it, small fixes can.

## 1. Version numbers

| | Previous build | This release |
| --- | --- | --- |
| `version` (versionName) | `1.0.0` | **`1.1.0`**, set in `app.json` and `package.json` |
| `android.versionCode` | `4` | **`5`**, assigned by EAS; a failed build can use one up |
| Commit | `96493c8` (2026-12-04) | the "Release 1.1.0" commit or later |

If 1.0.0 was never published on Play, this becomes the first upload: follow `playstore.md` section 6, where it still says `1.0.0` read `1.1.0`.

## 2. What changed since 1.0.0

### New

| Area | Change |
| --- | --- |
| Delivery reports | Deliveries per day and month, with history, on the Earnings tab |
| Extra food | Dishes a customer added to a plan meal are listed at the stop |
| "No internet" notice | A strip on top of every screen. Screens catch up by themselves when the connection is back |
| Crash screen | A screen that fails shows "Try again" instead of closing the app |
| Crash reports | Sentry, only when a DSN is set. No screenshots or customer data are sent |
| Over-the-air updates | `expo-updates`, with the channels development, preview and production |

### Fixed

| Area | Before | Now |
| --- | --- | --- |
| Location on bad mobile data | One hanging request stopped all later positions without a message | Given up after 20 seconds; the next position tries again |
| Positions without internet | Lost when Android closed the app | Kept on the phone (45 minutes, 60 points) and sent later |
| Busy server | Every phone retried at once, also after "too many requests" | Retries are spread out; none after "too many requests" |
| Opening picture | 568 kB | 117 kB |

No permission changed.

## 3. Before you build

- [ ] Backend released first, with `php artisan migrate`
- [ ] `GOOGLE_MAPS_ANDROID_API_KEY` is in the EAS production environment: `eas env:list --environment production`
- [ ] Optional, recommended: create a Sentry project for the rider app, then `eas env:create --name EXPO_PUBLIC_SENTRY_DSN --environment production`
- [ ] Working tree clean and pushed; build from the release commit
- [x] Type check and lint clean, 119 tests pass, Android bundle builds (2026-12-27)

## 4. Build

```bash
cd ahaar-rider
eas build --platform android --profile preview      # an APK for a phone test first
eas build --platform android --profile production   # the .aab for Play
```

Check the result: version `1.1.0`, versionCode `5`, channel `production`.

### Test on a real phone (not done yet)

- [ ] Update over the installed 1.0.0: still signed in
- [ ] Go online, accept an order, lock the phone for 5 minutes: the customer's map keeps moving
- [ ] During a delivery, flight mode on for 3 minutes: the notice shows. Off again: it goes, and the position catches up
- [ ] The same, but swipe the app away while offline
- [ ] New-order push rings with the app closed
- [ ] Scan boxes, upload a proof photo, complete the delivery
- [ ] A plan meal with extra food shows the extras at the stop
- [ ] Earnings: today, this month and history open
- [ ] Icon and opening screen look right

## 5. Play Console

1. Internal testing → Create new release → upload the `.aab` → paste the notes below → roll out, then run the phone test.
2. Production → Add from library → staged rollout 20%, then 100% after 24–48 hours without crashes.
3. **Data safety:** with a Sentry DSN set, declare crash logs (Collected, App functionality, not shared). Other answers stay the same.

## 6. "What's new" release notes

Play limit: 500 characters per language.

`en-US`

```
What's new in 1.1.0

• See your deliveries per day and month, with history
• Extra food ordered with a meal is shown at the stop
• Location sharing keeps working on weak internet
• A clear notice when you are offline
• Faster start and fewer interruptions
```

`ar`

```
الجديد في الإصدار 1.1.0

• اطّلع على توصيلاتك لكل يوم وشهر مع السجل
• تظهر الأطعمة الإضافية المطلوبة مع الوجبة عند نقطة التوصيل
• تستمر مشاركة الموقع حتى مع ضعف الإنترنت
• تنبيه واضح عند انقطاع الاتصال
• تشغيل أسرع وانقطاعات أقل
```

Have a native Arabic speaker read the `ar` block before publishing.

## 7. After release

- [ ] Watch Android vitals and Sentry for 48 hours.
- [ ] Tag the commit you built: `git tag v1.1.0-5`.
- [ ] Later fixes without native changes: `eas update --channel production`. They reach 1.1.0 installs only.

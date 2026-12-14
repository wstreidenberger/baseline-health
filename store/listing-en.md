# Play Store listing (English)

Listing for the Play Console, section "Store presence, main store listing". Limits in the Play Console: title 30, short description 80, full description 4000 characters. `node store/check-listings.mjs` counts all ten listings, `test/e2e/exvis.spec.mjs` checks de and en. Status: reviewed source for the translations, as of version 1.2 (3 Nov 2026). Rules for the texts: wellness and information, no diagnosis, cure or treatment promises (MDR boundary, `docs/ARCHITECTURE.md`); Aniva only as a labelled referral link.

## Title
Baseline: Longevity Tracker

## Short description
Blood work, training, sleep, longevity: local-first, your own AI, doctor report

## Full description
Baseline is your personal health log for biohacking and longevity: blood work, training, sleep, nutrition, supplements, well-being and measurements in one place. By default your data stays on your device: no account, no ads, no tracking.

START WITH THE BASELINE CHECK

The Baseline check guides you through your starting values: profile, a starter blood panel, fitness tests (VO2max estimate, grip strength, sit-rise test, one-leg stand), body measurements and a first training plan.

WHAT BASELINE DOES

Blood work: record lab reports, follow every marker over time, reference ranges, unit conversion, biological age.
Training: plans with rotation, sets, rest timer, records, animated movement sequences with a body map.
Sleep and recovery: sleep stages, resting heart rate, HRV, heart rate zones, a recovery score from your wearable.
Longevity: VO2max compared with a published reference table, grip strength, body composition, the daily glucose curve from your CGM with summary figures.
Intake and injections: daily packs to tick off, regularity over time, injection log with site rotation.
Well-being and experiments: a daily check-in; compare two periods of your measurement series (statistics only, no interpretation).
Nutrition: calories and protein, your own food database.

YOUR OWN AI

The coach runs with your own API key (Anthropic or a compatible provider). It enters meals, well-being, intake, measurements and training sets directly when you ask, and you can undo every entry for 24 hours. Changes and imports (lab reports, labels, plans) are shown as a proposal first. Without a key and consent the app sends nothing.

Optionally you connect Baseline to your own Claude or ChatGPT account: after your explicit consent the app uploads summaries to a server (Cloudflare, EU) that you can delete at any time. Claude and ChatGPT can only read and make proposals.

FOR YOUR DOCTOR'S APPOINTMENT

The doctor report compiles the data you recorded yourself (blood values, medication, vital signs, training, well-being, your questions) as a PDF or FHIR file. It contains no assessment. You decide who receives it.

PRIVACY

App lock with fingerprint or device PIN, export encrypted with your own password, several local profiles, no analytics SDKs. Ten languages, all but German and English machine-translated.

HEALTH CONNECT

If you allow it, Baseline reads steps, heart rate, resting heart rate, HRV, sleep, oxygen saturation, respiratory rate, weight, body fat, blood pressure, calories, VO2max, blood glucose and height. It writes nothing back; you can withdraw every permission at any time.

IMPORTANT NOTES

Baseline is not a medical device and serves information. The app makes no diagnoses and gives no treatment or dosing recommendations; reference ranges are for orientation. Reports and answers from the AI coach do not replace medical advice and can contain mistakes. In case of symptoms or an emergency contact a doctor or your local emergency number.

Advertising notice: in the blood work section and in the Baseline check, Baseline links to a blood test provider (Aniva). This is a referral link labelled as a recommendation; the developer may receive a commission on a purchase. The app works without it.

For Android 8.0 or newer. All features are free in this version.

## Screenshots
Required: at least 2, recommended 6, at most 8. PNG (24-bit, no alpha) or JPEG.

Size: 1080 x 1920 pixels (portrait 9:16). The Play Console requires that the longer side is at most twice the shorter side; 1080 x 2340 (ratio 2.17:1) would be rejected. 9:16 from 1080 pixels also meets the recommendation for promotion on large screens. Captured in the Playwright test with a 360 x 640 viewport at scale 3.

| No. | View (hash) | Content of the capture | Caption |
|---|---|---|---|
| 1 | `#uebersicht` | Today view with sample data | Your day at a glance |
| 2 | `#training` | Focus card with the "Ablauf" sheet open | Training with movement sequence |
| 3 | `#koerper` | Sleep, heart rate and recovery | Sleep and recovery |
| 4 | `#blutwerte` | Marker history with reference range | Blood work over time |
| 5 | `#coach` | Coach chat with an "Entered" card and the "Undo" button | Coach with your own key |
| 6 | `#longevity` | Longevity tiles (VO2max, grip strength, body composition, glucose) | Your longevity figures |
| 7 | `#report` | Doctor report: form and preview | Doctor report for your appointment |
| 8 | `#einstellungen` | Data section (export, import, delete) | Your data stays with you |

The captures come from the web build with the synthetic sample data (`test/fixtures/export-sample.json`), never with real data. Use the English captions when the app language for the listing is English. The list in `test/e2e/exvis.spec.mjs` (`BL_STORE_SHOTS=1`) covers six views so far; for 6 to 8 add `#longevity` and `#report`.

## Graphics
- App icon: 512 x 512 PNG (from `resources/`, 32-bit with alpha).
- Feature graphic: `store/feature-graphic-en.png`, 1024 x 500, 24-bit without alpha (source `store/feature-graphic-en.svg`).

## Category and contact
- Category: Health and Fitness.
- Privacy policy (public address): hosted copy of `privacypolicy-en.html`; with Baseline Cloud alternatively the server page `/privacy?lang=en`.
- Developer contact e-mail: from `store/owner.json` (not versioned).

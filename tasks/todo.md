# 1.0.0+28: Android to Play with no shops, iOS to TestFlight with every shop and nothing sold

Daniel 2026-11-30: deploy the recipe fixes, an Android store build with every grocer off and purchases on, and an iOS build for TestFlight review only, every grocer on and no subscriptions.

- [x] Deployed `saveHouseholdRecipe`, `deleteHouseholdRecipe` (recipes ADR-0012); lint, build, unit 3437/3437
- [x] `93bd7981`: every shop `onAndroid: off`, iOS stays `always`; 1.0.0+28
- [x] `tools/shorebird.sh release android`: Release 1.0.0+28, defines `NESTPREP_MAPS=on` only (sells); upload-key signed, no sign-in shortcut; `~/Documents/NullState/nestprep-store-review/nestprep-1.0.0-28.aab`
- [x] `tools/shorebird.sh release ios-testflight`: Release 1.0.0+28 with `NESTPREP_TESTFLIGHT=on` (sells nothing). First run refused "kernels from more than one IPA build" again; moved `.dart_tool/flutter_build` aside and the retry published
- [x] Uploaded via `xcodebuild -exportArchive` (destination upload, team UY92F2EKT8): Upload succeeded
- [ ] Daniel: upload the .aab to Play; add iOS build 28 to the external TestFlight group and submit it for beta review. Never send it to App Review
- [x] Play approved and live; `c36bbc24` every shop `always` on Android again, patch 1 to Android 1.0.0+28, staging then promoted to stable (no native or asset changes)
- Patches: `tools/shorebird.sh patch android 1.0.0+28`, `tools/shorebird.sh patch ios-testflight 1.0.0+28`

# iOS 1.0.0+27 for external TestFlight: everything on, nothing sold (subscriptions ADR-0014)

Daniel 2026-11-23: a tester build for frame buyers with every new feature, no subscriptions for sale.

- [x] `99b0d104` (TestFlight build mode) brought onto master as `387a2250` at +27 (+26 went out from the release branch); analyze clean, subscriptions tests green, the 4 `test/app` failures are the same on `021b8c00`
- [x] Every purchase path gated by `isTestFlightBuild` (offer bar, Restore/Manage, claims always offered); iOS shops `always` in source; `referralRewards` is off in appConfig/flags for everyone (left alone)
- [x] `tools/shorebird.sh release ios-testflight`: Release 1.0.0+27 published. First run refused "kernels from more than one IPA build"; moved this run's two `.dart_tool/flutter_build` iOS dirs aside and the retry made one
- [x] Uploaded 21:36 via `xcodebuild -exportArchive` (destination upload, Xcode's account, team UY92F2EKT8): Upload succeeded
- [ ] Daniel: add build 27 to the external group in App Store Connect (no ASC API key on this Mac)
- Patches for it: `tools/shorebird.sh patch ios-testflight 1.0.0+27`, never `patch ios`

# A frame refuses every tick on a task whose assignees were all removed

Daniel 2026-11-23: some frame tasks answer "Choose who did it in NestPrep." after a person is picked. "Make bed" in Terblanche is assigned only to a deleted member: the frame offers everyone, `tickFrameItem` credits nobody (`whoNeeded`).

- [x] Todos ADR-0008 (proposed): removing a profile takes it off every task's and routine's assignees; a chore with none left is anybody's
- [x] `tickFrameItem`: assignees no longer in the household fall back to everyone (`choreCreditable`), as the frame already shows
- [x] `removeMember` drops the member from `tasks.assigneeIds` and `routines.defaultAssigneeIds` (`forgetAssignee`, paged)
- [x] `backfill:removed-assignees` run on nestprep-643b7: 3 of 61 households, 6 tasks, 11 assignments cleaned; rerun finds 0
- [x] Tests: build clean; unit 3413/3413; lint clean; `forgetAssignee` (450 tasks, two pages) and the backfill (dry, confirm, rerun) on a Firestore-only emulator on isolated ports. The new `membership.test.ts` removeMember case is written but not run: it needs Storage and Daniel's dev suite is up
- [x] Committed `ed795492`, pushed; deployed `tickFrameItem` (rev 00016) and `removeMember` to nestprep-643b7 from the clean tree at `387a2250`


# Snap on build 26 fails, and a snap keeps no dish photo (recipes ADR-0011, proposed)

Daniel 2026-11-23: on iPhone 1.0.0 (26) the multi-image Snap "throws errors"; and it never took the recipe's own photo from the uploaded images.

- [x] Found: Vertex 400 "malformed or corrupted" on every multi-photo read from build 26 (Cloud Logging, six since 2026-11-22). Reproduced: `image` 4.10.1 writes an ICC profile without its sequence bytes
- [x] Measured the dish box on a 1170 x 7800 sample: lone image 4 px off; several images 150-350 px off; a part alone exact
- [x] Recipes ADR-0011 (proposed), before the code
- [x] Functions: `checkedListPhoto` drops APP1-APP15; the draft picks `photo: {photo, part, box}`; parts get one tight box alone; `draftRecipe` 90 s; tests
- [x] App: kept the in-flight ICC fix (another session's, uncommitted); `RecipeSnap.layout`; `RecipeSnapPictures.dishPhoto` grows across seams and cuts; reading parses `photo`; controller adds it to the draft; phone waits 100 s; tests
- [x] Eval against Vertex: long scroll and three screenshots crop 874 and 876 rows against a true 875, no text; one screenshot read whole 4 px off; the stripped ICC file reads
- [x] analyze 0; changed files formatted; Functions unit 3050/3050; `own_recipes` drafting emulator 6/6 (isolated ports, no Storage); app recipes 598 passed; full `flutter test` 22 failed = baseline, none mine
- [x] Godfather: ADR-0011 (proposed), recipes overview, Phase 6, lesson; lint 0 errors
- [x] Committed and pushed `61693ffb` (with the other session's ICC hunks)
- [x] Deployed `draftRecipe` and `readShoppingList` from a clean checkout; called live with ICC-laden parts: 200, recipe and dish photo
- [x] Shorebird iOS patch 1 to 1.0.0+26 (`ios-testflight`) on staging, from `release/testflight-1.0.0-26` + `02548cef`; shops `always`
- [x] Patch 1 promoted to stable (Daniel, 2026-11-23); post-deploy logs clean apart from scanner GETs
- [x] Snap says "Getting your photos ready…" while photos are picked and cut (uncommitted, not patched: Daniel said no push)
- [ ] Device pass on build 26; accept ADR-0011

## Review

- The failure was never in the app's logic: Vertex refused the JPEGs. The log kept only `http 400`, so the cause came from sending the same bytes by hand with and without the profile.
- Measuring changed the design twice. The draft's own box is 150-350 px off among several images, so parts get a second look alone. Neighbouring parts alone are no help: a part with only the top of the photo comes back null, and the advert's photo gets boxed. Seams are crossed by pixels on the phone instead.
- Found by a test, not on the samples: `img.compositeImage` misplaces a source drawn at a negative offset. Parts are cropped to the overlap first.
- Known limit: growing stops at a perfectly flat band inside a photo, losing only flat pixels.
- Not on a device.


# Groceries: no stray Add label, a tapped row stays put, and Find at becomes a stepper (groceries ADR-0010, proposed)

Daniel 2026-11-22. Plan: `~/.claude/plans/nifty-kindling-dijkstra-of-89d391e3-806c-4923-8c8e-26d05ca4e388.md`.

- [x] The "Add" label above the add field is gone (`NestTextField.isLabelShown`); grocery screenshots retaken
- [x] A row tapped below another row's open products stays where it was tapped (`_GroceryListState._holdTappedRowStill`, failing test first: the row went 740 px up, off the screen)
- [x] Groceries ADR-0010 (proposed), before the code
- [x] `ListMatchController` and its tests (14)
- [x] The page: step, grid, dock, summary; `ListMatchCopy`
- [x] `ShopCartsBar` opens it, applies removals and the cart push; `ProductFinder` takes a limit
- [x] `RecipeShopPurpose.match` removed
- [x] Page tests (11: dark, 200%, 360 wide; dock measured per state), screenshots looked at (`design-review/list-match-*.png`)
- [x] analyze 0, format on changed files only, full `flutter test`
- [x] Godfather: ADR-0010, groceries and add-to-checkers overviews, lint, session log
- [x] On the Android emulator against the local suite, with Checkers' real catalogue and Jev
- [ ] On a phone, and in dark on a device
- [ ] Commit, release (Dart only: a Shorebird patch can carry it), accept ADR-0010

## Review

- The row jump was reproduced before it was fixed: products open under a row above the tapped one closed and the list slid up by their height (740 px in the test). The list now gives that height back to the scroll position in the same frame. On the emulator the tapped row stayed at the same pixel.
- Full `flutter test`: 6704 passed, 22 failed, the same count as the baseline recorded below for `5d8a8626`. None name a file this change touches; the three I suspected (`errors_are_never_swallowed`, `one_home_for_copy`, `app_router` groceries) fail on other sessions' files (`notification_host.dart`, `HomeCareRoutineCopy`, a missing `HomeCareLibraryRepository` provider).
- Found on the device, fixed: tiles in one row ended at different heights; the progress row grew when the back arrow appeared; a per-kilogram price was counted in "one of each".
- Left alone: a best match sold by weight is marked but not selected for the member, as a cart cannot take it as it is. A row opened near the foot of the screen still shows its products under the tab bar (open question on the groceries overview).
- The emulator's demo data changed during the drive (one match, one item removed); the suite was not stopped with Ctrl+C, so nothing was exported.

# Snap a recipe from several photos or a long screenshot (recipes ADR-0010, proposed)

Daniel 2026-11-21: Snap "is not working that well for people because you can only upload 1 image, and recipes are often multiple images and page scrolls long". Plan: `~/.claude/plans/playful-wandering-sunbeam-of-5f0fbdb3-270a-47f2-9ca2-14867579f92c.md`.

- [x] Recipes ADR-0010 (proposed), written before the code and rewritten once the measurements changed the design
- [x] Functions: `draftRecipe` takes `photos: [{parts}]` (1 to 8 photos, 40 parts of 160 KB) beside `page` and the old `photo`; `SNAP_SYSTEM` prompt; each part checked as a JPEG before a call is spent
- [x] App: `RecipeSnapPictures` (cuts a photo into overlapping 1024 x 820 parts, keeps an ordinary one whole), `RecipeSnapPicker` (camera one, gallery several), the controller gathers then reads, the numbered strip with remove, new wording
- [x] One ordinary photo still goes whole as `photo`; several, or a long screenshot, go as parts (`photosOnWire`)
- [x] Measured on gemini-2.5-flash with a scored sample page: 0 wrong values from 13, 15 and 31 parts and from a dense page; the old path got 7 wrong on a 24-screen scroll; 1024 x 1280 parts misread a dense page and were dropped
- [x] Tests: Functions unit 3040 green, lint clean, `own_recipes` emulator 40 of 40; app analyze 0, recipe tests 588 green
- [x] Godfather: ADR-0010, recipes overview, Phase 6, a lesson on how Vertex reads one image against several
- [ ] Deploy `draftRecipe` alone (additive; Daniel or the orchestrator), then call it once live with `photos`
- [ ] On a phone, iOS and Android: two cookbook photos, four screenshots from the gallery, one long scrolling screenshot, remove one, reach eight. Not driven here: the system photo picker cannot be driven from this machine
- [ ] Release the app (Dart only: a Shorebird patch to 1.0.0+24 can carry it), commit, accept ADR-0010

## Review

- The plan assumed every photo should be cut into parts, from ADR-0009's "flat ~258 tokens an image". Measuring showed that holds only when several images are sent; a lone image is tiled and read finely. Cutting a single ordinary photo would have made today's best case worse, so it is still sent whole.
- Full `flutter test`: 22 failed of 6695, none in recipes. 20 fail the same on clean `5d8a8626`; the other 2 are `declared_packages_test`, which reads the frozen vault.
- A wide photo of an open book is cut into columns as well as rows. That is tested for geometry only, not against the model.
- The order the gallery returns several photos in was not checked on Android.

# Deep links: a frame's QR opens Link a frame, invites are one tap and a QR (household ADR-0012, proposed)

Daniel 2026-11-18: the frame QR scanned with the phone's camera opens NestPrep but not the linking screen; invites go out as "garbage text"; wants one-tap links and QR joining. Plan: `~/.claude/plans/crystalline-twirling-pizza.md`.

- [x] Household ADR-0012 (proposed): app.nestprep.io links, Universal + App Links for `/invite/*` and `/frame/*`, invite QR, frame link → *Link a frame*; frame QR stays the scheme for now
- [x] `AppLinkSite` (one list of hosts), `InviteLinks` and `FrameCode.fromLink` on it; `PendingFrameCode` + `FrameLinkHost` in the household shell; `/frames?code=` opens the sheet on details
- [x] Invite message leads with `https://app.nestprep.io/invite/<CODE>`; `NestQrCode` kit primitive (`qr` made direct); QR in the invite sheet and on the invite step's sent row
- [x] Android: `app.nestprep.io` + `/frame/` in the App Links filter, `nestprep://frame`; iOS: three `applinks:` entitlements (signed release build carries them)
- [x] Hosting: own AASA (`/invite/*`, `/frame/*`, webcredentials kept), assetlinks + upload key + the Firebase-registered key, `/frame/<code>` page, **`appAssociation: NONE`** — Hosting had always served its own well-known files (lesson written)
- [x] Tests: app photo_frames + household + QR 643 green; Functions unit 3012 green (site test +5)
- [x] Driven on the Android AVD against the emulator suite: cold frame link signed out → sign in → *Link a frame · Frame K7MQ9Z*; the AVD frame's live code by link → linked (`framePairings/8889CE` linked); invite QR decodes to the link; share sheet text; cold invite link → *Join The Oak Street Nest*
- [x] Godfather: ADR-0012, household overview + phase 2 next action, photo-frames overview, accounts overview (ADR-0013 was never live), package reference (`qr`), lesson; lint 0 errors
- [x] Deployed Hosting (Daniel asked, 2026-11-18 23:10; live site matched this tree except these four files first). Live on all three hosts: own AASA (`/invite/*`, `/frame/*`, webcredentials) and assetlinks; `/frame/<code>` 200. Apple's CDN served the new AASA within minutes; Google's statement cache still held the old file for two hosts right after
- [x] Release build 0.9.0+21 (demo logins, maps on, three `applinks:`) installed in place on Daniel's iPhone, reinstalled once Apple's CDN had the new AASA
- [ ] Daniel: confirm `29:00:15:3E…` is Play's app-signing key (Play Console → App integrity)
- [ ] Try on an iPhone and an Android phone: scan a frame with the camera; tap an invite link in Messages/WhatsApp
- [ ] NestPrep-Home: move the frame's QR to `https://app.nestprep.io/frame/<CODE>` once this app is what phones run
- [ ] Daniel: accept or change ADR-0012

## Review

- `declared_packages_test` reads the frozen vault's stack note (never written to since 2026-10-23), so it lists `qr` with the four packages it already flagged; the current list is the Godfather package reference. The test itself should move to read Godfather or be retired — not done here.
- Not seen in dark on a device; the screen tests pump dark at 200% on 360.

# Onboarding v2: five steps, a bar, a calendar step, animated Twig (onboarding ADR-0001, design-system ADR-0026)

Daniel 2026-11-18: onboarding is "OKAY"; gather more (connect a calendar), make it nicer, Twig in and animated, progress bars. He chose Twig as the general mascot, code motion + a wing rig, a tight flow. Plan: `~/.claude/plans/vectorized-mapping-pizza.md`.

- [x] Godfather: design-system ADR-0026 (supersedes ADR-0012), onboarding node + ADR-0001
- [x] Twig rig layers from the 1254 px master (`tools/twig-rig/`): 5 WebPs, 50.8 KB, $0 spent (cut by colour and outline, no fal)
- [x] `NestTwig` actions (arrive, hop, nod, wave, cheer) + rig painter + `NestMotion.twig*` tokens + tests
- [x] `features/onboarding`: steps model, `OnboardingHeader` (+ kit `NestSaying`), `SetupFlowScreen` (family, calendar, ready)
- [x] Shared `CalendarConnectList` extracted from the connected-calendars screen
- [x] Register, consent, gate, invite-welcome, join re-headed; waves on the way in
- [x] Push prompt held during setup
- [x] Tests, analyze, design-review pictures, driven on the Android emulator, frame numbers (profile)
- [x] Godfather: onboarding overview + index row, design-system/household/calendar docs, lint 0 errors, session log
- [ ] Daniel: run the way in on the iPhone (needs a store-style build: new assets, not a Shorebird patch)
- [ ] Daniel: commit when happy (nothing committed; other sessions' work shares this tree)

## Review

- `flutter analyze --fatal-infos` clean; `dart format` clean. Full suite 6619 pass / 22 fail; the 22 are the same test names that failed before this change (baseline 6591 / 22), none in onboarding files. New: Twig 25 → 38 (actions, rig budget), onboarding 11, push prompt +1; a looping-Twig mutation turned 11 red.
- Driven on emulator-5554 against the suite: register → *Step 2 of 5* promises → *Step 3 of 5* household → *Step 4 of 5* family (Lulu added, no phone, real `setChildProfile`) → *Step 5 of 5* calendar (a calendar link synced 8 events through `connectCalendarLink`) → payoff → Today; the OS notification prompt appeared only after *Open my week*. My own AVD would not come online (stuck offline, cold boot too), so I installed side by side on the running Pixel_10_Pro_XL and handed NestPrep-Home back to the front.
- Frames (profile, emulator, `integration_test/twig_frames_test.dart`): run 2 raster avg 2.5–4.2 ms, p90 3–9 ms per action; the rigged wave 0.45 ms build / 2.76 ms raster avg, 12.9 ms worst; one 215 ms first-ever frame (first texture upload / shader); no frames scheduled at rest. Run 1 had erratic 100 ms–2.5 s raster spikes on the cheapest actions that did not repeat: host contention with three emulators. Not yet measured on a phone.
- Seen on the way: the gate's *What should we call you?* is prefilled from the email (`jordan.onboard.…`), not the name typed at registration — not fixed here.

# The invited second parent gets a guided way in (household ADR-0011, proposed)

Daniel 2026-11-16: a parent who types an invite code before having an account got "a stupid banner" and had to work out they still needed an account. He chose to name the household before sign-up (a signed-out `previewInvite`). Plan: `~/.claude/plans/melodic-greeting-sunrise.md`.

- [x] Household ADR-0011 (proposed), narrowing ADR-0005 and ADR-0006
- [x] `previewInvite` answers a signed-out caller, rate limited per address (20 / 10 min) and overall (1000 / h), `tooManyAttempts`; signed in unchanged
- [x] `/invite`: step 1 of 3 names the household, refuses a dead code before sign-up, register or sign in in place, Google/Apple, *Not now*
- [x] Router: signed out with a held code → `/invite`; consent is step 2 and `/join` step 3 for an invitee; the sign-in banner gone
- [x] `RegisterForm` and `SignInOrDivider` shared with the register and sign-in screens
- [x] Tests: emulator `membership.test.ts` +4 (47/47 with `kid_accounts`), unit 2978 green; app 11 + 8 new, router, redirect and consent cases
- [x] Driven on the iOS Simulator against the emulator: refused code, step 1 (light, dark), account → step 2 → step 3 → Today as Jordan
- [x] Godfather: household overview, phase 2 next action, accounts overview, lesson on the Simulator's idle sign-up, lint 0 errors
- [x] Deployed `functions:previewInvite` alone (Daniel asked, 2026-11-16); live signed-out call answers `inviteNotFound` for a made-up code
- [x] Build 0.9.0+18 (demo logins, maps on) installed on Daniel's iPhone with devicectl
- [ ] Daniel: try the invite way in on the iPhone
- [x] Making an invite code says so (Daniel: "no feedback… just seems to hang"): the invite step shows the person at once with *Making their code…* until the code and share sheet arrive; a profile row's share button becomes a spinner with the same words. Household tests 334 green; reinstalled on the iPhone
- [ ] Daniel: accept or change ADR-0011
- [ ] Try one sign-up on an iPhone against the cloud after a minute on the sign-in screen (the lesson's open question)

## Review

- App: `flutter analyze --fatal-infos` clean; full suite 6565 passed, 22 failed — the same 16 fail on a clean checkout of `c8e90abd`, and the other 6 come from work in flight in this tree (`referralRewards` waiting to go live, `declared_packages`), none in files this change touches.
- On the Simulator, a sign-up after ~40 s signed out failed with *cannot reach the server* in a control run with no invite at all; written up as a lesson, cause unknown.

# Branded welcome email through Resend (accounts ADR-0015, proposed)

Daniel 2026-11-16: the registration email (Firebase's stock verify template from `noreply@nestprep-643b7.firebaseapp.com`) "looks shit"; a proper welcome through Resend and a real from address. He chose: everyone new gets a welcome, password accounts also get *Confirm my email*; deploy it. Plan: `~/.claude/plans/whimsical-forging-twilight.md`.

- [x] `account_email.ts`: the shared shell; reset email moved onto it, byte-identical output
- [x] `welcome_email.ts`, `welcome.ts`, `send_welcome_email.ts` (`sendWelcomeEmail`): once per account, confirm link only for an unverified password account
- [x] `/verify-email` page + script, `firebase.json` headers, `site-pages.mjs`, `site:build`
- [x] App: `sendEmailVerification` gone; `_welcome()` via `bestEffort` after registering and on a new Google/Apple sign-in
- [x] Tests: unit `welcome.test.ts` (19), site test, guard counts; emulator `welcome_email.test.ts` (3) + `password_reset` (4)
- [x] Deployed `functions:sendWelcomeEmail` and Hosting (live pages were identical to this tree first)
- [x] Live: throwaway account → `sent: true` then `sent: false`; real code on the live page → *done*, `emailVerified` true
- [x] Godfather: ADR-0015 (proposed), accounts overview rev 13, lesson on bare `getAuth()`
- [ ] Daniel: register once in a build carrying the app change and look at the email in a real inbox
- [ ] Daniel: register `admin@nestprep.io` with Apple's Private Email Relay (Hide my email)
- [ ] Daniel (optional): Firebase console → Auth → Templates: sender name + nestprep.io domain, for builds ≤ 0.9.0+16
- [ ] Daniel: accept or change ADR-0015

## Review

- Functions: 163 files / 3004 unit tests green, lint and prettier clean, `site:check` up to date. App: accounts + log suites (112) green, `flutter analyze` clean on the gateway. `errors_are_never_swallowed_test.dart` has 4 failures in files this change does not touch (notification_host, session_controller, firestore_account_repository and others).
- First live deploy failed `app/no-app` (bare `getAuth()`); fixed with `shared/auth.ts` `auth()`, redeployed, re-checked live.

# The Premium paywall as a full page (subscriptions ADR-0010, design-system ADR-0025, proposed)

Daniel 2026-11-15: the paywall "looks pretty lame"; the sign-in waves, more colour, great images, most of what Premium gives. He chose a full-screen page and pictures reused plus generated. Plan: `~/.claude/plans/temporal-imagining-floyd.md`. Client only; nothing to deploy.

- [x] Photos: `app/assets/premium/` (bobotie from the catalogue; shops, where we are, nanny hub, home care, two homes, documents generated with Gemini, each looked at; the hallway one redone because the backpack carried a badge)
- [x] `PremiumHighlight` (the twelve areas of ADR-0008) with copy and look; the plan screen's rows read it
- [x] `PaywallPage`: waves, gallery opened on the area reached for, coloured area cards, plans and Start Premium in a dock, the offer in the scroll above 130% text; welcome with one celebration
- [x] Kit: `NestDock`, `NestCard.tint`, both in the gallery
- [x] Free-plan card: *Room for four people* in place of *One child's profile*
- [x] Tests: `paywall_page_test.dart` (15), `referral_navigation_test.dart` adapted, 23 files renamed from `PaywallSheet`
- [x] Pictures: `app/design-review/paywall-*.png` (light, dark, nanny hub, scrolled, welcome, dark at 200%)
- [x] Godfather: both ADRs, both overviews
- [x] Release build with the demo logins installed in place on Daniel's iPhone (21:06)
- [x] Fix (Daniel, on the phone): with Premium not in the store the dock filled the screen and hid the close button. `NestDock` now is only as tall as its content; the failed-load state is a message over a full-width *Try again*; five tests measure the dock and tap the way out. Reinstalled.
- [ ] Daniel: look at it again on the phone
- [ ] Daniel: accept or change ADR-0010 and ADR-0025; retake the App Store paywall screenshot

## Review

- `flutter analyze --fatal-infos`: 0 diagnostics. Subscriptions, design, referral and one-thing-per-file suites: 567 pass. Whole suite: 6531 pass, 22 fail on the first full run; 3 were this change and are fixed, the other 19 are in files this change does not touch (app router, app version, store readiness, pantry, mental load, beta numbers, referral contract, handover, the copy, package, swallowed-error and flag guards).
- The copy of `PremiumFeature.additionalChild` still says the free plan keeps one child. Nothing opens the paywall on it; left because the name is the server's.

# Avatars — Nestlings, photos, Wardrobe, moments, AI creations, keepsakes, Nest portrait (avatars ADR-0001…0006, proposed)

Daniel 2026-11-12: every idea approved; this feature's decisions are the standard where earlier ones disagree. Premium 12 creations/month, free 1 ever; no parent approval; art from our own pipeline. Plan: `~/.claude/plans/fizzy-snacking-pearl.md`. Godfather: `avatars` feature node.

## Phase 0 — spikes and groundwork
- [x] Region: `gemini-3.1-flash-image` answers only on `global` (europe-west4/west1, us-central1 → 404), so drawings are processed on global infrastructure and the policy must say so
- [x] Filter spike (`tools/avatar-spike/spike.py`, Vertex `global`, `ALLOW_NONE`): creatures/pets → toys 9/9 (~12 s); every person drawing `IMAGE_SAFETY` 9/9, even asked for an animal 2/2; describe in words (gemini-2.5-flash EU) → draw a Nestling from words 3/3. ADR-0003 rev 2 + lesson written
- [x] Style sample: 4 Nestlings × egg + 3 stages + crown, party hat, football (`tools/avatar-pictures/sample.json`), consistent across stages; grown stages need a tighter head-and-shoulders framing for 28 px
- [ ] Daniel: approve the Nestling style (sample sheet) before the full batch
- [x] Tune the describe prompt to name hair and clothing colours (`referenceCheck` asks for both; server-ai review)
- [ ] Repeat the filter spike on 10+ real drawings from Daniel's kids
- [ ] Daniel: request a Vertex image quota increase for `gemini-3.1-flash-image` on nestprep-643b7 (`tasks/avatars-deploy.md`, step 4)
- [x] Godfather: `avatars` node, ADR-0001…0006, overview (lint 0 errors)
- [ ] Work-index row for avatars (with Phase 1's first commit)

Everything ticked below is **built and tested in the tree, not committed, not deployed, not seen on a device**.

## Phase 1 — looks for everyone (free)
- [x] `tools/avatar-pictures/`: catalogue.json, the whole library (151 assets), face anchors for all 96 Nestlings
- [ ] Daniel reviews the art (four redrawn pictures, the green glasses; `tasks/reviews/avatars-art.md`)
- [x] Functions: `onMemberAvatarWritten`, photo verification, member deletion/erasure/export, flag `avatars`
- [x] Rules: `avatars.rules` (Firestore + Storage), member `look` key, denied-case tests
- [x] App: `NestAvatar` picture + layers, `MemberAvatar`, call sites, map markers, Avatar Studio (Nestlings, Photo with circle crop), copy, tests, design-review pictures
- [x] Legal: privacy v6 + terms v4 text, `hosting/public` built; the four promises hold in code (`tasks/avatars-deploy.md`, step 7)

## Phase 2 — on the frame (C-0023 rev 18, rev 19)
- [x] `frame_reads`/`frame_day` avatar, `getFrameAvatar`, contract rev 18; rev 19 `base: {initial: true}`
- [x] NestPrep-Home: `AvatarArt`, avatars `PhotoCache`, `AvatarBitmaps`, every surface, fallback, tests
- [x] One golden fixture (`functions/test/fixtures/frame_avatars.json`) held by the server's, the frame's and the app's tests
- [ ] Release through the agent, both frames

## Phase 3 — stars and growth
- [x] Stage in `stageLine`, hatch celebration, Wardrobe + `onAvatarPurchase`, shop switch, moments (Dart + TS + fixtures)

## Phase 4 — AI creations
- [x] Image door, per-feature allowance + lifetime, `avatarCheck`, `onAvatarCreation`, three recipes, Create tab, Keepsakes, emulator canned replies
- [x] `sweepAvatarCreations`: hourly, ends creations a dead run left at `checking`/`drawing`, refunds, deletes the reference

## Phase 5 — portrait, push, seeds
- [x] Nest portrait into the frame album, *buddy hatched* push, emulator + cloud-demo seeds (cloud seed not run)
- [ ] Devices: a phone (crop, camera, hatch) and both frames

## To ship
- [ ] Daniel: commit, then `tasks/avatars-deploy.md` in order (rules and index, triggers, frame functions, flags, Hosting, frame release)
- [ ] Copy for a household out of tries rather than creations (`limitReached` says "all 12")

## Review (integration, 2026-11-13; `tasks/reviews/avatars-integration.md`)
- Functions: build and lint clean; unit 155 files, 2897 passed; rules 1316 passed; emulator `avatar_creations` 19, `avatars` 13, `photo_frames` 62, `chore_points` 9, all passed.
- App: `flutter analyze --fatal-infos lib test tool` clean; full `flutter test` 6061 passed, 4 skipped, 19 failed, the same 19 as `tasks/reviews/avatars-app.md` lists, none in avatar code.
- Frame: `:app:testDebugUnitTest` 132 passed, `assembleDebug` builds.
- End to end on the seeded emulator suite: seeded looks, a linked frame's `getFrameDay` and `getFrameAvatar`, a buddy and a drawing to `ready`, a kid's purchase and a keepsake delete all behaved.
- Added: the shared fixture and its three tests, the stuck-creation sweep with its index, and the frame's composed initial in each site's own typeface.

# Four app fixes — frame groceries at link, push prompt on first open, event notes, nanny photo feedback (2026-11-12)

Daniel 2026-11-12. All client-only; no rules, Functions or deploy. Plan: `~/.claude/plans/hazy-floating-clock.md`.

## Checklist
- [x] Frame groceries can be switched on while linking (`FrameGroceriesSection`, `FrameLinkController.setGroceries`, `PhotoFrameRepository.setGroceries`)
- [x] Permission prompt on the first open of a household (`FirstOpenPushPrompt`; notifications ADR-0006, accepted, narrows ADR-0003)
- [x] Event notes in the sheet, a preview on the row, a details sheet on tap; editing no longer wipes a note
- [x] Child photo sheet stays open with *Uploading photo…* until stored, keeps the photo on a refusal; `PhotoField` shows *Getting the photo ready…* while picking
- [x] Godfather: ADR-0006, ADR-0003 status restored to proposed, notifications, calendar and photo-frames overviews; lint 0 errors
- [ ] On a device (emulator backend): fresh-install prompt, an event with notes → details → edit keeps the note, child photo spinner, link a frame with groceries on (needs a frame code)
- [ ] Daniel: commit

## Review
- `flutter analyze --fatal-infos`: clean. Touched suites: photo frames + design 584, notifications + app, calendar + school letter 262, nanny hub 358 — all of mine green.
- Full `flutter test`: 5855 pass, 19 fail, none in code I touched: app router (missing HomeCareLibraryRepository provider), store readiness, lunch pantry, mental load, handover, beta numbers, referral and nanny v2 contracts, declared packages, swallowed errors (older notifications calls), feature flags, one home for copy (`HomeCareRoutineCopy.itemForReader`). In-flight work from other sessions.
- Found and fixed on the way: the event sheet dropped `note` on every save, so editing in the app wiped notes from the frame, assistants and school letters.
- Not on a device: no simulator or Android device was booted, and the paired iPhone is not reachable.

# Chore celebrations: ten random scenes for the app and the frame

Asked by Daniel 2026-11-12. All ten scenes are built on the frame and accepted by Daniel the same evening; the app port is not started.

Approach: cut-out sprites (a few bitmaps per scene, moved by translate/rotate/scale only) between the existing colour flood and the existing star, words and confetti. No Lottie, Rive or video. Art from `tools/chore-pictures` in the sticker style; Twig is not used (design-system ADR-0012).

- [x] Daniel: approve the approach and pick the scenes (all ten)
- [ ] HTML canvas prototype of all scenes with placeholder art, 30 fps cap, for choreography sign-off
- [ ] ADRs (proposed) before code: NestPrep-Home (scene stage, sprite assets, APK size) and design-system or todos (app side)
- [x] Frame: `CelebrationAct` seam + Kaboom (no art), in the NestPrep-Home working tree, uncommitted. Frame Pro (RSFM156, 1920x1080): median 7-10 ms, 90th 10-13 ms over ~210 frames a run; 108 unit tests pass
- [ ] Kaboom on an Android 6 frame (RSFM101 or WF-1009): not measured yet
- [ ] Put a normal build back on the Frame Pro 241f09c5dbf42a2: it runs a preview build of the working tree at versionCode 12
- [x] NestPrep-Home ADR-0020 (celebration acts) accepted by Daniel 2026-11-12. The remote-ADB session planned to use that number and will get the next one
- [x] Art: `tools/chore-pictures/characters.json` + `characters.py`; 15 sprites at 512 px, 376 KB, reviewed on blue and lilac only
- [x] Frame: all ten scenes, shuffle bag, next scene decoded ahead of the tap. Frame Pro: every scene median 7-10 ms, 90th 10-14 ms; 111 unit tests pass; APK 2.97 MB -> 3.35 MB
- [ ] Not checked: portrait, an Android 6 frame, a guava or butter child colour, "All done" with each scene
- [ ] App: the same scenes in `NestCelebration` (reduced motion keeps today's card)
- [ ] Tests, devices in light and dark, Godfather overviews, frame release through the agent

# Add Your Own Recipe — builder, link import, snap (recipes ADR-0007, ADR-0008; photo-frames ADR-0018; all proposed)

Daniel 2026-11-09. In v1: subscriptions ADR-0006, Premium, due by launch. Full plan:
`~/.claude/plans/humble-greeting-otter.md`. Test on simulators against the emulator before anything reaches prod.

## Checklist
- [x] Phase 0: ADRs written as proposed, ids read back
- [x] Phase 1: rules partials, index, Storage partial, denied-case tests
- [x] Phase 2: `saveHouseholdRecipe`, `deleteHouseholdRecipe`, flag, Premium trigger, meta-tests
- [x] Phase 3: model and parser, builder, photos, discovery, recipe page
- [x] Phase 4: meal `householdRecipeId`, Add to week, Add to grocer, edits reach the meal
- [x] Phase 5: own recipes on the frame, C-0023 next revision
- [x] Phase 6: `draftRecipe`, canned replies, live switch, eval over 20 real pages
- [x] Phase 7: link import and Snap in the app
- [x] Phase 8: share sheet
- [x] Phase 9: privacy v5, terms v3, `site:build`; Godfather write-back, `lint`, session log
- [x] iPhone Simulator, emulator, real model: share → builder → save → Our recipes → recipe page
- [ ] Daniel by hand: iOS and Android, both share entries, Snap, Helper, kid device, light and dark
- [ ] Daniel reads privacy v5, terms v3 and the flagged copy; commit; deploy in order

## Review (2026-11-09)
- Functions unit 2600 passed; rules 1264 passed; emulator 715/797 (the 82 also fail on clean HEAD).
- App analyze 0 issues; `flutter test` 5789 passed, 19 failed, none in recipes (15 also fail on clean
  HEAD; 4 are meta-tests on other sessions' files).
- `integration_test/own_recipe_repository_test.dart`: 3 passed on the iPhone 17 Simulator.
- Live eval: 16 of 20 drafted, 0 RECITATION; first run truncated long methods at 20 steps, fixed in the
  prompt plus a `cutShort` banner. Phone's own client read 14/14 public recipe pages (curl got 402/403 on 4).
- Found on the Simulator: a live call under the emulator hung on the admin SDK's token request; fixed with
  a gcloud subprocess for the emulator only (Godfather lesson).
- Not shown by the harness: whether an already-open list updates the moment Save lands (a fresh open does,
  and the controller updates live in a probe). Daniel's hands-on pass checks it.

# Sign in with Apple — iOS only (accounts ADR-0014, proposed)

Daniel 2026-11-07: first blocker from the store-readiness dive. iOS only for now; I configure the Firebase
provider once he hands over Peak's Sign in with Apple key. In v1 (App Store submission). Blast radius:
accounts sign-in and account deletion on the client; Firebase Auth config; Runner entitlements. No rules,
Functions or contracts change (`caller_emails.ts` already counts `apple.com` as proving an email).

## Checklist
- [x] ADR-0014 (proposed) before code
- [x] `AuthGateway.signInWithApple` / `revokeAppleSignIn`; Firebase impl via `signInWithProvider(AppleAuthProvider())`
- [x] `canceled` → `SignInProblem.cancelled`; `AccountDataProblem.appleNotConfirmed` + copy
- [x] `SessionController.signInWithApple`; Apple mark only on iOS; coming-soon sheet and copy gone
- [x] Delete account: revoke Apple before `deleteAccount`; a cancelled confirmation stops it
- [x] `com.apple.developer.applesignin` on Runner.entitlements
- [x] Tests: fake gateway, sign-in screen (iOS shows / Android hides / tap signs in), session, deletion
- [x] analyze --fatal-infos, format, the accounts + account_data tests
- [x] Firebase: enable `apple.com` with bundle id + code-flow key (needs Daniel's .p8, Key ID)
- [x] Device: Apple sign-in on an iPhone (devicectl): Daniel confirmed 2026-11-08 that it works
- [x] Godfather: accounts overview constraints + ledger, work index row 46, outside-asks (key row), lint 0 errors
- [x] Session log

# People — household and family profiles on one screen (design-system ADR, proposed)

Daniel 2026-11-06: family profiles and household should merge into the same screen, maybe split by tab.

Contradicts design-system ADR-0005 §3 (Family profiles is its own tile on More) and §5 / household
overview constraint ("the people screen holds people only"). Superseded by a new design-system ADR,
not silently. In v1 (both V1 core). App only: no rules, Functions, contracts or area keys change.

## Shape
- One **People** screen, a `NestSegmentedControl` under the title: *Household* | *Profiles*.
  Route-owned like Meals: `/household` is the Household tab, `/family` the Profiles tab; switching
  `go`es (replaces), so back leaves for More.
- The control shows only when `FamilyAccess.isVisible`; without the grant it is the people screen as
  today. A deep link to `/family` stays gated by the redirect.
- The household route moves into family's ShellRoute so both tabs share the one lazy
  `FamilyController` (created only when Profiles is first read, kept across switches).
- More: the Family profiles tile goes; the People card is the one way in. The welcome tour's
  `moreFamily` stop folds into `morePeople`.
- Lunch, Today and the share screen still push `/family`, and land on Profiles.

## Checklist
- [x] ADR (proposed): design-system ADR-0022; household, family-profiles and design-system overviews
- [x] `PeopleView` + `PeopleViewSwitch`; HouseholdScreen and FamilyScreen use it (title *People*)
- [x] Route: kept as two routes; the switch `replace`s, so no shell move was needed
- [x] More: tile dropped; tour `moreFamily` stop gone, People stop's admin text names Profiles
- [x] Tests: real-router tab test, family navigation (4), family screen, More, household, tour plan
- [x] analyze --fatal-infos + format on changed files only; people/family design-review pictures retaken
- [ ] Drive it on a device
- [x] Godfather lint (no new errors), session log

## Review
- Tab tests fail when the switch uses `go` (back loses More) and pass with `replace`: mutation-checked.
- Still failing, from other sessions' in-flight work and not this change: app_router groceries/meals/recipe pick
  (meals/recipes WIP), app_version, declared_packages, errors_are_never_swallowed, feature_flags (documents flags),
  one_home_for_copy (`HomeCareRoutineCopy.itemForReader`).
- Lint's one error is meal-planning's dangling `lunch-box:ADR-0035`, from another session.

# Password reset — branded email through Resend (accounts ADR-0012)

Daniel 2026-11-06: the reset flow is either not working or not hooked up; any email that goes out should be properly formatted, ideally Resend HTML.

Finding: it was hooked up, to Firebase's stock sender (`method: DEFAULT`, from `noreply@nestprep-643b7.firebaseapp.com`, raw-link template, bare handler on firebaseapp.com), which lands in spam or never arrives.

## Checklist
- [x] Resend sender moved to `functions/src/shared/email_sender.ts`, gains `html`; premium vouchers re-pointed
- [x] `sendPasswordReset` callable: zod body, limits per caller / email / overall, Admin SDK link, `sent` for unknown addresses, branded HTML + text email
- [x] `app.nestprep.io/reset-password` page + script + CSP header block; site rebuilt
- [x] App gateway calls the callable; `invalidEmail` / `resetUnavailable` problems + copy; success copy names admin@nestprep.io
- [x] `ACCOUNT_EMAIL_FROM` in `.env.nestprep-643b7` / `.env.local` and the functions CLAUDE.md table
- [x] Tests: unit 2510 green; emulator `password_reset.test.ts` 4/4 (isolated ports, no Storage); app accounts + failure copy 215 green; analyze clean on changed files
- [x] Godfather: ADR-0012 (proposed), accounts overview rev 8, lint 0 errors
- [ ] Deploy `functions:sendPasswordReset` + Hosting (Daniel's go) and one real reset seen in Gmail
- [ ] Drive it in the emulator app end to end

## Review
- Not verified: a real email in an inbox (needs deploy); the emulator app by hand.
- `premium_vouchers` emulator test: 23 failures on my isolated-port suite (`notYourVoucher`, premium web 404). The only change there is an import path, so this looks like the isolated setup or other in-flight work. Re-run `npm run test:emulator` once Daniel's suite is stopped.
- `test/app` and `errors_are_never_swallowed_test` failures come from other sessions' in-flight files (HomeCare provider, recipes, notification host), not from this change.

# Lunch board — one "Plan the week" button (lunch-box ADR-0022/ADR-0024 amended)

Daniel 2026-11-05: two ways to plan the week stacked in one card is confusing. One button, *Plan the week*, opens a chooser: *Let Twig plan it* at the shop (first when Premium, second when free, Premium-tagged), *Pick the boxes yourself* (Fill the week), and *Fill from the pantry* while the pantry switch is on.

## Checklist
- [x] `LunchPlanWay` model: which ways, in which order (premium Twig first; free Twig second; full week offers only Twig)
- [x] `PlanWeekEntry.shopFor/open` + `PlanWeekEntryCard` becomes the sheet's Twig option (logo, Premium tag)
- [x] `showLunchPlanWeekSheet`: titled with the week's name; one way skips the sheet
- [x] `LunchWeekPlanner`: title, one button, one caption, pantry switch (its fill button moves to the sheet), budget strip
- [x] Copy + tour (lunchPlanMyWeek anchors the button)
- [x] Tests: planner, entry card, fill-week way in, free tier, board-by-scope, tour; analyze; format changed files only
- [x] Godfather: ADR (proposed), overview, session log, lint

## Review
- Built: one *Plan the week* button; sheet *How should we plan this week?* with Twig (tinted, shop logo; first for Premium, second + Premium tag for free), *Pick the boxes yourself*, *Fill from the pantry* (switch on). One way skips the sheet. Card title dropped (section header names the week).
- Verified: analyze clean; lunch_box/plan_week/welcome_tour 670 pass, 1 fail (`lunch_pantry_screen_test` grocery add — not this change). Pictures: `app/design-review/plan-week-entry-*`, `plan-week-chooser-*`.
- Not done: device run; commit (shared tree, Daniel's call).

# Woolworths everywhere — every shop equal, like-for-like (add-to-woolworths phase 2)

Daniel 2026-11-05: Woolworths in the lunch builder and everywhere else Checkers and Pick n Pay are; people choose which shop they use. Discovery: three agents (lunch builder map, every shop surface, Woolworths lunchbox shelves — scratchpad `woolies-lunch/`).

## Decisions taken (mine, from the discovery)
- Plan my week is N-shop: no `isPnpOn`; the shops on offer are `planWeekShops` ∩ the switched-on shops, Checkers included (it follows `addToCheckers` like the others).
- Every shop gets the done-step and brief cart (`ShopCarts`, one shop-generic push shared with recipes). Checkers' push learns pack quantities (it was 1 per item, which is why ADR-0026 §6 left it out): add only what each product is short of, never lower — the same rule as PnP and Woolworths.
- Woolworths' default lunchbox shelves: 10 verified groups from its Kids School Lunches / Kids Snacks sections (no weighed top sellers), overridable as `appConfig/lunchAisle.woolworthsShelves`.
- Photo frames take Woolworths: the phone resolves the store and price zone (Cloudflare keeps `/server/*` off Functions) and saves them with the frame; the Function searches Constructor with them. Frame client (NestPrep-Home) learns the shop's name and logo.
- A shop whose switch is off is hidden, never "coming soon".
- *Your shops* in the account centre: each shop, linked or not, link/unlink, and the shop the family shops at by default.
- Download my data includes each shop link's non-secret fields (never the sealed session).

## Checklist
- [x] Daniel: Woolworths products with unknown contents are offered to allergic children with a caution ("Woolworths doesn't publish what's in this. Check the label."), the name still checked; Checkers/PnP unchanged — amends lunch-box ADR-0012 for Woolworths. Privacy policy v3: not now (outside ask)
- [x] App: lunch builder N-shop + Woolworths shelves + carts for every shop (agent)
- [x] Functions + app: Checkers pack quantities; data export shop links; hide switched-off shops; copy fixes (agent)
- [x] Frames: app, rules, Functions, NestPrep-Home (agent) — NestPrep-Home not built
- [x] App: *Your shops* in the account centre (agent)
- [x] Verify: analyze clean; Functions unit 2365/2365; app — every failure left (18) is another session's; agents' rules + emulator runs green. Not done: emulator drive, design-review pictures, account-export emulator test (needs Storage)
- [x] Deployed rules from the main tree (live == firestore.rules) + checkersPushToCart, exportAccountData, searchFrameProducts, addFrameGroceryItem, getFrameDay; iPhone build ready — [ ] install (phone was unavailable)
- [ ] Godfather: new ADRs amending add-to-woolworths ADR-0004 §3, lunch-box ADR-0026/0027, photo-frames ADR-0012, C-0023 revision; overviews; lint; session log

# People who have not joined yet are whole members; removing someone shows it happening (household)

Daniel 2026-11-05: a child invited through *Invite someone* is not in lunches until they join, and is not tagged a child; removing an invited person gives no sign it is happening, the row just vanishes.

## Root causes (from the code)

- **Lunches, Plan my week, the free-tier count, school letters and the assistants' household read go by `familyProfiles/{id}.isChild`**, not by the member's role. Inviting (or adding) a kid writes `role: kid` and the parent's consent, and never calls `setChildProfile`, so the child exists but is nobody's lunch. Nothing in the app or Functions sets `isChild` on joining either — the only way it gets set is the *Child* toggle on the family profile. Nanny hub and the to-dos already read `role == kid`, which is why the two disagree.
- **Removing** is one callable (`removeMember`, africa-south1, cold start seconds); the controller's `_isBusy` is set but the row shows nothing, and on success the listener just drops the row — no confirmation.

## Plan

- [x] Making a kid profile marks it a child in the same action (`NewChildMarking`, used by `InviteStepController.invite`, `HouseholdController.addMember`, a role change to kid in `updateMember`)
- [x] Free tier: a second child keeps the profile and invite; the paywall opens (`offerPremiumForNewChild`), marks them on upgrade
- [x] Removing: `removingMemberId`, *Removing…* row with spinner, other actions disabled, snackbar on success, banner on refusal
- [x] `removeMember` revokes the profile's unredeemed invites in its transaction
- [x] Tests: household controller +9, invite step controller +4, invite step screen +2, household screen +2, emulator membership +2
- [x] Verify: analyze clean (one info in another session's `notifications_providers.dart`); app 5199 pass / 19 fail (none household, same 19 on the tree before); functions unit 2330/2330; emulator 43/43; iOS Simulator against the emulator through the real callables; pictures `people-removing-*`, `people-removed-*` looked at, spinner and disabled buttons fixed after
- [x] Godfather: household ADR-0009 (accepted), overview (constraints, ledger, delivery, restamped e5e4ccd), phase 2 next action + session log, lint 0 errors
- [ ] Deploy `removeMember` — Daniel's call
- [ ] Seen on a phone (none attached; Android AVD offline)
- [ ] Commit — not asked for yet

## Review

Root cause was a second "who is a child" signal (`familyProfiles.isChild`) that only the family profile's toggle set; inviting wrote the role and never the flag. Fixed at creation rather than by reading the role, so the free-tier count stays honest. Mistakes: ran `dart format` over all of `lib test tool` in a tree shared with other sessions (whitespace only, but touched their files); first remove test asserted the wrong row; paywall test tapped the referral link under the fold. Lesson added.

# Snap a shopping list, premium (list-scan)

Daniel 2026-11-05: photo of a shopping list → items on the grocery list, or looked up at the chosen grocer and added so they are one tap from the cart. Plan approved: reuse the school-letter AI path and *Add to grocer*'s shop sheet; branch `feature/list-scan` in its own worktree.

- [x] ADR: list-scan ADR-0001 (proposed); feature node, overview, work-index row 58
- [x] Functions: `readShoppingList` (flag `snapShoppingList`, groceries edit, premium, photo check, `runAiCall` feature `listScan`); trigger `listScan`; emulator canned reply
- [x] App: scan button beside the grocery add field → `ensurePremium` → `…/groceries/scan`; review, edit, add by name, *Find at my shop* via `showRecipeShopSheet`
- [x] Tests: Functions unit 2267/2267, emulator list-scan 10/10 + school letter 13/13; app list-scan 31/31; full suite 5051 pass / 19 fail (same 19 on master)
- [x] Pictures `app/design-review/list-scan-*.png` looked at; 200% wrap and labels fixed
- [x] Committed `6b5645f`
- [ ] Merge, deploy `readShoppingList` + `recordPaywallOpened`/`verifyPurchase`/`rollupBetaNumbers`, set `snapShoppingList` — Daniel's call
- [ ] First real Gemini read; device run (needs the default emulator ports free, or the cloud)

## Review

Mostly glue over two proven seams, so little new surface: one callable, one screen. Mistake: a separate-port emulator suite that included Storage deleted the running LAN suite's blobs folder on exit; folder recreated, lesson updated.

# Add to Woolworths Dash — third shop, like-for-like with Checkers and Pick n Pay

Daniel 2026-11-05: Woolies Dash product search and add-to-cart, the same as Checkers. Discovery done (three agents); evidence in the session scratchpad `woolies-search/` (`verify.sh` replays every working call) and `woolies-auth/`. Nothing built yet.

## What discovery proved

- **Search, on the phone, no login (VERIFIED):** Constructor.io, the same index the site and the Dash app use — `wpkmgeuco-zone.cnstrc.com/v1/search/<q>?key=<public site key>&filters[stocked_at]=<store>`; shelves are `/browse/group_id/<cat>?sort_by=salerank` (best sellers). No headers, CORS `*`, ~200-call bucket refilling ~1 per 3 s per IP. The old `/server/searchCategory` (Endeca) is dead.
- **Place → store + price zone (VERIFIED):** `www.woolworths.co.za/server/validatePlace?latitude&longitude` → `<store>-<plist>`; plist picks the price field (`p10`/`p30`/`p60`, `_wp` = was-price). `/server/*` needs only a woolworths.co.za `Referer`; it sits behind Cloudflare + F5, so it stays on the phone.
- **Product id:** for food `data.id` = SKU = the cart's `catalogRefId`. Contents for the lunch-box allergen gate from `/server/getProductInfo` (ingredients, allergens, nutrition). Pack size only in the name; variable-weight ids start `25…`.
- **Account (REPORTED — a MITM-verified open-source Dash v10.11 client):** AWS Cognito `eu-west-1`, public app client, `USER_PASSWORD_AUTH` (email + password) → IdToken (24 h) + RefreshToken (months), refreshed with `REFRESH_TOKEN_AUTH`. No hosted login page, so the PnP web-view pattern does not apply.
- **Cart (REPORTED):** Dash app server `wfs-appserver.wigroup.co/wfs/app/v4` (AWS ALB, no WAF seen): `GET /cartV2`, `POST /cart/OnDemand/itemV2` `[{catalogRefId, productId, quantity, substitutionSelection}]` — additive. Needs the IdToken as `Sessiontoken` plus app headers (`Apiid`, an APK-wide `Sha1password`, …) — the same class as Checkers' app keys, so Function config only, never the repo or the app.
- **Checkers' cart is not on the phone today.** Only search is; link, session and cart run in Functions (add-to-checkers ADR-0001/0003/0005). PnP is the same.

## Proposed shape (pending Daniel's two calls below)

1. Search + shelves + contents on the phone: `HttpWoolworthsCatalogue` (Constructor + `validatePlace` + `getProductInfo`) behind `RetailerCatalogue`; `ProductRetailer.woolworths` becomes connected.
2. Link: the phone signs in to Cognito itself, so the password goes phone → AWS and never to NestPrep; it relays only the refresh token to `woolworthsCompleteLink`, sealed under `WOOLWORTHS_SESSION_KEY` in deny-all `woolworthsLinks/{uid}`. A Cognito challenge (SMS/email code) is relayed like Checkers' OTP.
3. Cart push in Functions: `woolworthsPushToCart` re-reads the items, re-prices server-side, reads `/cartV2`, adds only what is missing (add or raise, never lower), cart only — never `confirmLocation`, slots, checkout or payment.
4. Make the two-shop code N-shop: `RetailerCatalogues`/`ShopCarts` as maps; the PnP-else-Checkers switches in `list_cart_push`/`recipe_cart_push`; `isSoldByWeight` per shop; failure types; `rankProductMatches` flags and the Jev prompt that names Checkers for every shop; frame `FRAME_GROCERY_SHOPS`/`SHOP_FLAGS`/`frameProductPick`; rules `groceriesIsProductMatch` + frame shop list; `erase_account`. Plan my week stays Checkers/PnP in v1.

## Checklist

- [x] Daniel: the phone signs in to Cognito; the cart push runs in Functions (2026-11-05)
- [ ] Daniel (outside ask): capture one sign-in and one add-to-cart from his own Dash app (HTTP Toolkit) to confirm current `Apiid`/app version, the `Sha1password`, whether sign-in raises a code challenge, and the cart reply shape
- [ ] Godfather: `add-to-woolworths` feature node, ADR-0001 (cart-only bridge, Cognito link, refresh held server-side), ADR-0002 (catalogue on the phone via Constructor), contract C-0xx, integration-map row, work-index row
- [x] Generalise two-shop code (list above) with the existing tests kept green
- [x] App: catalogue client + parser + fakes; link screen (email, password, code) talking to Cognito directly; providers, routes, copy, `WoolworthsFailure`
- [x] Functions: link status/complete/unlink, push, session with refresh + compare-and-swap, emulator stand-in, `addToWoolworths` flag (app + server parity), erasure, callable allow-list and timeouts
- [x] Rules: `root/woolworths_links.rules` deny-all, `groceriesIsWoolworthsPick`, frame shop list; denied-case tests; `rules:build`
- [ ] Verify: analyze, app + Functions + rules suites, emulator drive light + dark, one real push to Daniel's own Dash cart
- [ ] Godfather: overviews (add-to-checkers, add-to-pnp, groceries, photo-frames), next action, lint, session log

## Review

Built in both halves against one fixed contract (scratchpad `woolies_contract.md`); not committed, not on a phone. Functions: build clean, unit 2,330 green, rules 1,227 green (isolated ports), `woolworths.test.ts` emulator 9 green; 82 emulator failures in six unrelated files on isolated ports (calendar feed port, Hosting-routed tests, in-flight frames work). App: 1,018 shop tests green, 83 new; analyze clean of this change (the remaining infos are another session's child-profile edits). Reconciled after the agents: the emulator Cognito client id now passes the app's check, and the app sends `retailer` to `rankProductMatches`. Guessed and unverified until a real capture: where `/cartV2` keeps the delivery store (`deliveryStoreOf`), the cart line and session-expiry shapes.


# Chore pictures for children who can't read (todos ADR-0005)

Daniel 2026-11-05: a picture beside each chore, picked from ~200 generated, on-brand clipart stickers; app and frame.

- [x] Style test on Vertex `gemini-3.1-flash-image`; three anchors chosen; cut-out pipeline (`tools/chore-pictures/`)
- [x] ADR-0005 on todos (proposed)
- [x] Catalogue of 200 chores (agent)
- [x] Generate 200 + review + regenerate the weak ones (agent; 211 generations, 15 redone incl. rugby; 32 enclosed-white fixes in `holes.json`)
- [x] Rules: `picture` on tasks + denied cases; Functions: pass `picture` to the frame day (C-0023 rev 13); cloud demo seed pictures (agent)
- [x] App: picker sheet (suggestions + search + categories), task sheet field, picture on rows, kid tile (ticks now one trailing column), celebration, Today (agent)
- [x] Frame: assets, chore card, task card, celebration, To do rows (agent)
- [x] Verify (partial): app analyze 0, chore tests green vs the full library; Functions unit 2254; rules picture cases as a standalone check; frame 93 unit tests, release + debug build
- [ ] Full `test:rules` (Daniel's dev suite was up), emulator drive in light + dark, frame on a real device
- [ ] Deploy in order (Daniel's call): Firestore rules → `getFrameDay` → app build → frame APK sideload
- [x] Godfather: todos overview, photo-frames overview, C-0023 rev 13, NestPrep-Home overview, work-index row + lesson, lint 0 errors

## Review

Built end to end and green wherever it could be tested here; nothing has been on a device. Full-suite app failures are the pre-existing ones (copy ratchet `HomeCareRoutineCopy.itemForReader`, declared_packages, errors_are_never_swallowed, feature_flags, router, …) plus `nothing_identifies_anybody` from another session's Woolworths work. Not committed.

# Life360-style family location, premium (live-location phase 2)

Daniel 2026-11-02: full location tracking like Life360, premium only, cheap to store and fast to read. Plan approved: windows stay free; our own native engine (not Transistor); kid phones share; a `location` area grant.

- [x] ADRs: live-location 0003–0008 (0008 restates 0003 with fixed links), household 0008, accounts 0010
- [x] Rules: location grant, isOwnMember (kid devices), 24 h premium lease, 10 s pace; trails (day docs, 120/write, 30 s, 3,000, 30-day expiry); places; events; `places` notification category
- [x] Functions: `notifyPlaceEvent` (dedupe, alerts toggles, canSee location), trail erasure/export/removeMember, `familyLocation` trigger, TTL overrides
- [x] Android engine (agent): `:location` process, state machine, geofences, boot, heartbeat; 28 JVM tests
- [x] iOS engine (agent): significant-change/visits/regions, BG refresh, secondary FirebaseApp; XCTests
- [x] Dart: channel client, AlwaysSharing + guard, map (behind NESTPREP_MAPS) / list, disclosure, history + timeline, places + editor, kid sheet, LocationCopy
- [x] Tests: rules 1,195; Functions unit + 4; emulator location/membership/account; Flutter 101 location + kid
- [x] Cloud demo seed (`tools/cloud-demo/location.mjs`)
- [x] Godfather: overview rev 7, phase 2, work-index row, tech-stack row, outside asks; lint clean
- [ ] Commit, deploy (rules, indexes/TTL, `notifyPlaceEvent`) — Daniel's call
- [ ] Real Android phone, then iPhone; battery and write counts
- [ ] Maps key; Play background-location declaration; privacy policy; data-safety form

## Review

Built end to end and green everywhere it can be tested here; nothing has been on a phone. Rules suite 1,195 green on isolated emulator ports (Daniel's dev suite untouched). App: 101 location tests green, analyze clean; the full app suite's 20 failures are the pre-existing ones (router/home-care provider, version, flags count, notifications swallow list, …) plus `declared_packages`, which reads the frozen vault and was already failing. Not committed.

# Send feedback — what works, what doesn't (feedback ADR-0001)

Daniel 2026-11-02: a way in the app for people to say what works and what doesn't, kept in the database for admin tools to read later.

- [x] Godfather: feedback feature node, ADR-0001 (proposed), contract C-0002, overview, work-index row (via `godfather export`/`import`, one row)
- [x] Rules: `rules/firestore/root/feedback.rules` — create-only by the account itself, shape-checked, kid devices refused, no client reads; 14 rules tests, 3 mutants killed
- [x] Functions: erasure deletes the person's feedback; Download my data lists it; emulator deletion + export 18 green, erasure mutant killed
- [x] App: `features/feedback` — repository (8 s bounded wait → queued), controller, screen at `/account/feedback`; account sheet + account centre; copy; export/delete copy lines
- [x] Tests: 16 widget/controller (canSend mutant killed); analyze clean on every touched file; Functions unit 2,106 green
- [x] Device: iOS Simulator integration test against the emulator suite, light and dark — 3 green, both entries read back in the contract's shape
- [ ] Design-review pictures (`tool/account_data_design_review_test.dart` gained send-feedback; blocked while live-location's freezed files are stale in the shared tree)
- [x] Godfather write-back, lint (0 errors), session log

## Review

Feedback is one root `feedback` collection the app creates directly: rules check the whole shape, kid devices are refused, no client reads it, erasure deletes it and the export lists it. Rules 14, Functions emulator 18, unit 2,106, app 16 + 2 entry, Simulator 3 — all green, with mutants killed in rules, erasure and `canSend`. Waiting on Daniel: the privacy-policy line (raises its version), commit, and deploying the rules and Functions. Design pictures are waiting for the shared tree to compile.

# Healthy weeknight recipes, diet tags and calories (recipes ADR-0006)

Daniel 2026-10-29: put focus on Food → Meals. 50 new healthy family meals researched on the web (sub-agents), photos to the catalogue standard on the best image model; room in the recipe model for diet/eating-plan tags (vegetarian, banting, keto…); every recipe gets an estimated kcal per serving, deep-dived by sub-agents.

- [x] Schema: `dietTags` vocabulary (vegetarian vegan pescatarian glutenFree dairyFree banting keto) with consistency rules; `healthy` catalogue tag; `kcalPerServing` on every catalogue recipe; nutrition worksheets in `catalogue/nutrition/` checked by a test
- [x] App: `kcalPerServing` read and shown in the recipe facts; `healthy` tag; Healthy and diet facets; a healthy weeknights shelf
- [x] Research the 50 (sub-agent, evidence of popularity, varied)
- [x] Author the 50 (5 sub-agents × 10, several sources each, own words) + scenes
- [x] Photos: `gemini-3-pro-image` (still the top Vertex image tier — probed 2026-10-29), the shared set; contact sheets looked at
- [x] Independent review of the 50
- [x] Nutrition worksheets for all 158 (sub-agents) + diet/healthy audit applied; independent cross-check of a sample
- [x] Tests, analyze, goldens; Godfather (ADR, guide, overview, phase, work index), lint, session log
- [ ] Seed to the cloud — only when Daniel says so


## Review

158 recipes (100 SA + 50 new + 8 lunch-box), every one with `kcalPerServing` from a per-ingredient worksheet in `catalogue/nutrition/` (`recipe_nutrition.test.ts`, mutation-checked) and audited diet tags; `healthy` on 50 + 5 + 1. The 50: researcher → 5 authors → 2 reviewers (33 changed, 2 near-duplicates rewritten) → nutrition; 2 healthy mains trimmed under ~650 kcal. Photos: `gemini-3-pro-image` (still the best Vertex model — compared against `gemini-nano-banana-2.1`), all 50 looked at, 4 redone. App: `~kcal` (DM Sans has no `≈`), *Suits*, Healthy/diet chips, *Healthy weeknights* shelf. Functions unit 1,898 green; app analyze clean, recipes + meal planning 193 green; the full suite's 21 failures are other sessions' work (home-care provider for the grocery plan, version screen, home-care copy). Seed dry run: 100 photos, 158 recipes at a new version, boxes unchanged — **not seeded, Daniel's call**. Not committed. Godfather: ADR-0006 (proposed), guide rev 4, overview rev 10, phase 4; the work index row was not rewritten (no row-level edit on a 65k doc).

# Calendar in the foreground — the bar becomes Today · Calendar · Food · Lists · More

Daniel 2026-10-27: Today is far too lunch-focused; the family calendar is one of the most important things and needs its own main tab, with a month view.

- [x] Godfather: design-system ADR (supersedes ADR-0015 §1/§3, lunch-box ADR-0014's tab and Today's first block)
- [x] `HouseholdTab`: `food` groups Lunch and Meals (like Lists); Week is in the bar as *Calendar*; More loses its Week tile
- [x] Food switch on the lunch and meals screens (like `ListsSwitch`)
- [x] Calendar: Month | Week, opening on Month; month grid with member-coloured dots and the day's agenda; controller windows a month
- [x] Today: the day's calendar and what is coming up first, to-dos, compact lunches, groceries
- [x] Welcome tour: a Calendar stop; places follow the bar
- [x] Tests updated; analyze, format, tests green
- [x] Build to Daniel's iPhone (release + demo logins, devicectl install), light and dark
- [x] Godfather: calendar, design-system, lunch-box overviews; work index; lint; session log

## Review

The bar is Today · Calendar · Food · Lists · More (design-system ADR-0017, proposed). Calendar opens on a month grid (member dots, spoken count, Month | Week); Food is a bar name for Lunch and Meals like Lists; Today leads with the calendar and *Coming up this week*, lunches a compact row each. Found on the way: `MemberStripe` had never painted (childless `ColoredBox`, zero wide) — fixed. Analyze clean; 4,595 app tests pass; the 19 failures that remain also fail on a clean HEAD worktree (plus `declared_packages`, from another session's pubspec). Design-review pictures retaken (+ `calendar-month-*`), looked at in light, dark and 200%. Release + demo logins installed and launched on Daniel's iPhone. Not committed. Open: Daniel to confirm folding Lunch and Meals into Food; the bar's "Calendar" label shrinks at 200% text.


# Recipe photos from gemini-3-pro-image (recipes ADR-0003 §4)

Daniel 2026-10-23: the generated recipe photos looked poor — flash model, one dated kitchen, JPEG 70/62. Then: one uniform premium kitchen set in the app palette, for every recipe.

- [x] `catalogue/recipe_photo.sh`: `gemini-3-pro-image` at 2K, JPEG 85/80, owns the shared set; dish-only scene per id from `catalogue/recipe-photo-scenes.json`; several ids per call, 5 retries for 429s, failures listed at the end
- [x] Batch 1 (10) reviewed by Daniel, redone in the uniform set, approved
- [x] The other 90 (86 generated + the 4 Commons ones, so all match); 9 rate-limited ones rerun
- [x] The 4 former Commons recipes' `photo` set to generated, attribution null
- [x] All cards looked at on contact sheets; macaroni-cheese (hand), mogodu, souskluitjies, slap-chips rewritten and redone
- [x] Recipe + catalogue unit tests 57 green; cloud dry run: 200 photos, 100 recipes at a new version, lunch and boxes unchanged
- [x] Cloud: `npm --prefix functions run seed:catalogue -- --confirm` — run 2026-10-27 at Daniel's ask: 200 photos uploaded, 100 recipes at a new version; rerun all unchanged
- [x] Godfather: authoring guide rev 3, recipes overview rev 6, session log, lint clean

## Review

Every catalogue photo is `gemini-3-pro-image` at 2K in one cream/oak/sage kitchen set the script owns; scenes describe only the dish. The Pro model 429s above two calls at once — the script retries and lists failures instead of stopping.

# Basket comparison — Compare shops (basket-compare ADR-0001)

Daniel 2026-10-23: price the list at every shop switched on, cheapest like-for-like cart, and make plain what each shop lacks.

- [x] Godfather: feature node `basket-compare`, ADR-0001 (proposed)
- [x] Model `basket_compare/model/basket_comparison.dart` (the contract both halves code against)
- [x] Controller + route + router registration + redirect gate + model/controller tests
- [x] Screen, copy, grocery-list entry + widget tests incl. 360/200%/dark
- [x] `flutter analyze --fatal-infos` clean; format clean; 314 pass in basket-compare/add-to-checkers/groceries/redirect
- [x] Device: iOS Simulator, emulator backend, live Checkers + PnP catalogues, light and dark
- [x] Godfather: overview, work-index row, add-to-pnp open question repaired, lint clean on the feature, session log

## Review

- Full app suite: 20 failures, none in basket-compare (home-care, mental load, subscriptions, notifications, recipes, copy, packages — other work in flight).
- Not seen: Android; the cloud's real Jev deciding "not at <shop>" (emulator Jev says yes to all; the miss path was shown by canning low scores).
- Found on the way, not fixed: `_WelcomeTourLayerState._measure` calls `findRenderObject` on a defunct element when the route changes under the tour.

# Use up a pack before opening another (lunch-box ADR-0028, foundation ADR-0023)

Daniel 2026-10-23: a week with main + fruit bought a kg each of apples, naartjies and bananas.
All three fillers forced variety and none asked whether a pack being bought had room.

- [x] ADRs: foundation ADR-0023 (supersedes ADR-0022's three-day cap only), lunch-box ADR-0028 — both proposed
- [x] Server: `sameAllWeek` input with default; `assembleWeek` sticks / at most 3 kinds / pack-room bonus; merge swaps; packs for every kept product
- [x] Functions tests: week_assembly, part_filled_week, packing_choices; lint + unit + emulator jev_decisions
- [x] App: `LunchVariety` model, store, `LunchVarietyChoice` at the lunch shell
- [x] App: fallback follows variety; `LunchPackBoxes` weight estimate; packs for every kept product
- [x] App: `LunchAutoFill` follows variety; *Fill the week* and the pantry fill pass it
- [x] App UI: variety row in the brief and Fill the week review; basket *Covers N lunches · M planned*; swap *Every day this week* + per-lunch price
- [x] App tests; `flutter analyze --fatal-infos`, format, `flutter test`
- [ ] Device: AVD on the emulator suite, light and dark — **not done**, the only AVD was in use by another app's session
- [x] Godfather: overview, phase 13, work index row 53, foundation ledger, lint, session log

## Review

- **Root cause:** every filler forced variety and none asked whether a pack being bought had room — server `REPEAT_COST` 0.15 + `MAX_DAYS_PER_PRODUCT` 3; phone fallback `ideas[(day - 1) % n]` with a "1kg" bag counted as one box; *Fill the week* −3 a box.
- **Functions:** lint clean; unit 1603 pass, 4 fail (the same 4 as a clean HEAD: notification settings ×2, account-data inventory, premium cap); `plan_week` 115/115; emulator `jev_decisions` + `lunch_recipes` 11/11, run on ports 15001/18080/19099/19199 from a temporary copy of `firebase.json` because another dev suite held the default ports.
- **App:** `flutter analyze --fatal-infos` clean for this change (another session's `basket_compare` is mid-build and has errors of its own); lunch-box + plan-week 540 pass, 1 fails — `lunch_pantry_screen_test` "what is missing goes to the grocery list", which fails on a clean HEAD too. Full suite: 20 failures, none in a file of this change; 18 fail identically on HEAD, the rest are `basket_compare`'s and the `@typesafe-ai/sdk` package check.
- **Not done:** device run; deploy of `buildLunchWeek` (Daniel/orchestrator); commit (not asked).

# Jev decides, Gemini writes

Jev (TypeSafe `systemOne`, `jev-latest`) answers questions with a probability or a label. It cannot
write text or read pictures. So Jev takes every *decision* in NestPrep, and Gemini keeps only the
*generation*: lunch ideas, the school-letter reading, and the lunch photo.

## Where NestPrep decides today

| Decision | Today | After |
|---|---|---|
| Which store product goes in each compartment, and how many boxes a pack does (`buildLunchWeek`) | Gemini writes the whole week as JSON | Jev scores each product; NestPrep's own code builds the week |
| Which Checkers product a grocery line is (grocery list matches) | the shop's search order, and a member picks | Jev scores each match, the best one is marked, and a member picks |
| Lunch ideas, school letter, lunch photo | Gemini | Gemini (unchanged) |

## Plan

- [x] ADR (foundation, Godfather): decisions go to Jev and generation stays with Gemini. This
      amends foundation ADR-0015 (AI was Gemini only, Vertex in Europe). Jev gets product names,
      prices and packing lines, and nothing about a person.
- [x] functions: `@typesafe-ai/sdk` 0.6.0; `TYPESAFE_API_KEY` secret (the 28 Days key);
      `src/ai/decision_model.ts` + Jev and emulator implementations; `runDecisionCall` through the same
      switch, cap and ledger as `runAiCall`
- [x] `buildLunchWeek`: Jev asks whether each product fits its compartment under the packing lines,
      and how many boxes a pack does when the shop does not say. `week_assembly.ts` then builds the
      week: it shares boxes across children, uses a product at most three days, and swaps the
      priciest products for cheaper ones while over budget. The reply contract is unchanged, so this
      needs no app change.
- [x] `rankProductMatches` callable (grocery `canView`, at most 8 products): Jev's fit score for each
      product. The phone puts the best first and badges it *Best match*. If Jev fails, the shop's
      order stays as it is.
- [x] Tests: unit tests (questions, assembly, budget), emulator tests (both callables, canned
      decisions), app tests (ranker, panel), `flutter analyze`
- [x] Live check: one real Jev call per question shape, using the key
- [x] Deploy `buildLunchWeek` + `rankProductMatches` (functions only) and set the secret
- [x] AVD run against the cloud: grocery matches ranked (light and dark). *Plan my week* was built through the deployed callable over HTTPS, not yet on a device
- [x] Vault/Godfather: foundation, lunch-box and add-to-checkers ledgers; integration-map C-0xx
      TypeSafe; session log

## Review

- **ADR:** foundation ADR-0022 (Godfather) supersedes ADR-0021. The first wording was written before the build; the server refuses edits to an accepted ADR.
- **Functions unit tests:** 1361 pass. 4 fail, and the same 4 fail on a clean HEAD worktree: notification settings ×2, the account-data inventory, and the premium-cap callsLeft test.
- **Functions emulator tests:** 5/5 for Jev (`jev_decisions.test.ts`). The checkers 7/7 and school letter 13/13 suites still pass.
- **App:** `flutter analyze --fatal-infos` is clean. Add-to-checkers, groceries and copy tests: 224 pass, 1 fails (`HomeCareRoutineCopy.itemForReader`), which is not this change.
- **Live Jev (real key):**
  - Milk → full cream 0.92, chocolate 0.03.
  - With *ready-made*: raw chicken 0.01. With *no fridge*: yoghurt 0.28.
  - A week takes about 450 ms.
  - The fit floor was lowered from 0.5 to 0.4 because apples scored 0.51 and then 0.46 on identical calls.
  - The three-day cap was made soft after a week came back with empty Thursday and Friday mains.
- **Cloud:**
  - `rankProductMatches`: Sasko Brown 0.91, rolls 0.70, white 0.10.
  - `buildLunchWeek` in the demo household spent a call (72 left) and filled the only open compartment with Provita, not popcorn kernels.
- **Device:** on the AVD, *Brown bread* showed Albany Everyday Brown Bread first with *Best match*, in light and dark.
- **Not done:**
  - Nothing is committed (Daniel did not ask). The plan_week files also hold lunch-box ADR-0017's uncommitted work, which was deployed with this at Daniel's OK.
  - *Plan my week* has not been driven on a device with Jev.
  - A *Brown bread* line was added to the demo household's list during the device run.

# Today's digest on the first open of the day (notifications ADR-0005)

Daniel 2026-11-05: on the first open of the day, a morning digest button on top that opens what the notification opens; only the first open; apps live in memory for days; per device, not across devices.

- [x] ADR-0005 (proposed): an open is the shell's first frame or `onShow`; offered only while today's digest exists and is unread; the day is marked in secure storage per household and member; a day with nothing to offer is not used up
- [x] `DigestIds.of` spelled in Dart, checked against `morning_digest.ts` by the contract test
- [x] `DigestPromptStore` + secure-storage implementation, `DigestPromptController`, `DigestPromptBanner`, `DigestPromptHost` in the household shell
- [x] Tests: controller (8), host widget incl. dark 200% 360-wide (4), contract (1); shell tests given the new providers
- [x] On a device: iPhone 17 Simulator against the emulator, light and dark — first open, tap-through, same-day return, empty day not used up, onShow
- [x] Godfather: ADR, overview, phase, lint, session log

## Review

Pre-existing failures in the working tree (not this change, confirmed by running without the host): app_router groceries/meals/recipe pick, and 16 others from in-flight work.

# A Premium household is told so (subscriptions ADR-0007)

Daniel 2026-11-13: nothing in the app shows a household is on Premium; come up with something solid and put it on his iPhone.

- [x] ADR-0007 (proposed): Butter is Premium's colour; a seal beside the wordmark on Today, a card at the top of More, a hairline trim on the bar; free and lapsed households see none of it
- [x] Kit: `NestPremiumSeal`, `NestPremiumCard` (once-only sheen, `NestMotion.sheen`), `NestBottomBar.hasPremiumTrim`; Ink on Butter and Oat in the contrast test; gallery group
- [x] `PremiumLockup` on Today, `PremiumMembershipCard` on More (family: when it renews, opens Plan & billing; others: no date, not a control), trim from `HouseholdTabBar`
- [x] Tests: kit, lockup, More (family, helper, free, dark 200% at 360 wide); press `tool/premium_design_review_test.dart` → `app/design-review/premium-*.png`
- [x] Whole suite, then Daniel's iPhone
- [x] Godfather: overview, lint, session log

## Review

- `flutter analyze --fatal-infos` clean. Full suite: 6080 pass, 19 fail; none name these files, and they are the in-flight failures listed above (app_router, errors_are_never_swallowed, declared_packages, feature_flags and others).
- Pictures checked in light, dark and dark at 200%: `app/design-review/premium-*.png`.
- Release build with demo logins installed in place and launched on Daniel's iPhone (2), 2026-11-13 07:32. Not seen on the phone by me.
- Not committed. ADR-0007 stays proposed until Daniel has looked. Not built: the kid device's home, a one-time welcome to Premium.

# A new household starts with examples (household ADR-0010)

Daniel 2026-11-15: mock data on first registration that shows what each place is for and teaches the app; discovery agents first, then build, then his iPhone.

- [x] Discovery (5 agents): creation path, to-do/calendar/grocery shapes and gestures, every other area, Godfather constraints, starter-content practice
- [x] ADR-0010 (proposed): the app writes 4 to-dos, 4 events, 6 groceries and a planned dinner as the creator, in one unawaited batch through the rules, under fixed `starter-` ids; repeats end within four weeks; flag `starterContent`
- [x] `features/starter_content` (model, repository, `StarterExamplesBanner`), `StarterCopy`, `HouseholdDirectory.createHousehold` returns the member id, the gate controller seeds through `bestEffort`
- [x] The notice on To do, Calendar, Groceries and the Meals week, for an admin, clearing every example at once
- [x] Tests: content against the rules partials' key lists (5), notice (7), gate controller (+4), integration through the emulator's rules (1)
- [x] Release build with demo logins installed in place on Daniel's iPhone (2)
- [x] Godfather: ADR, household overview, work index synonyms, lint, session log

## Review

- `flutter analyze --fatal-infos` clean. Full suite 6528 pass, 20 fail; none are this change (app_router, errors_are_never_swallowed, feature_flags, declared_packages, one_home_for_copy and a temp picker test, all from other in-flight work). The guard no longer names the seed.
- `integration_test/starter_content_repository_test.dart` passed on the iPhone 17 Simulator against an in-memory suite (firestore, auth, functions): every example accepted, cleared by the admin, a real to-do left alone.
- Not seen on a screen by me: the sign-up flow was not driven by hand. The demo logins open the existing demo household, which has no examples; only a newly created household gets them.
- Not committed. Nothing to deploy. ADR-0010 stays proposed until Daniel has looked.

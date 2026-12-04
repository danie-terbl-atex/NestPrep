# functions — NullState app `nestprep` (Cloud Functions)

Cloud Functions for the NullState app **nestprep**: TypeScript, 2nd generation, holding only what
Firestore Security Rules cannot express (foundation ADR-0002 in Godfather; this repo is the
`nestprep` software node). Before any task call `route`; after any change update Godfather in the
same change. The root `CLAUDE.md` one level up has the full contract.

## Running this part

Node 22 is the deployed runtime (`engines` in `package.json`); Node 24 runs it locally without
complaint. Firebase CLI 15.

```sh
npm install
npm run build          # tsc -p tsconfig.build.json → lib/
npm run lint           # eslint (strictTypeChecked) + prettier --check
npm test               # vitest, pure functions only — needs nothing running
npm run rules:build    # firestore.rules and storage.rules from ../rules/ partials (foundation ADR-0012, ADR-0013)
npm run rules:check    # exit 1 if either committed rules file is out of date
npm run test:rules     # builds the rules, then firestore.rules *and* storage.rules, allowed and denied
npm run test:emulator  # the callables end to end, around the emulator
npm run test:all       # all three, in that order
npm run seed           # three fixed-uid users and the demo household, against a running suite (build first)
npm run seed:catalogue       # dry run; `-- --confirm` publishes recipes and starter boxes to the real project (build first)
npm run seed:premium-codes -- --shared THANDI30 --label "…" --days 30   # or --unique <n> --out <file.csv>; emulator unless --project nestprep-643b7 --yes (build first)
npm run premium:repoint-voucher -- --voucher <orderId_n> --email <address>   # the same targets; a waiting frame voucher only (build first)
npm run seed:cloud-demo      # the live demo family in the real project (build first; foundation ADR-0019)
npm run teardown:cloud-demo  # dry run; `-- --confirm` removes exactly what seed:cloud-demo made
npm run emulators      # build, start the suite importing/exporting ../emulator-data, then seed (foundation ADR-0018)
npm run emulators:lan  # the same on 0.0.0.0, through a generated ../firebase.lan.json
npm run serve          # build, then the functions emulator alone
npm run beta-numbers   # print the weekly beta numbers (after `npm run build`; `-- --recount` recounts first)
npm run grant-analytics-reader -- <email> [--revoke]   # who may open the Beta numbers screen
npm run deletion-requests [-- --erase <id> --confirm | --close <id>]   # the web page's deletion requests (after `npm run build`)
```

The two analytics tools (product-analytics ADR-0001) read `lib/`, so build first. Against the
real project they use Google application-default credentials (`gcloud auth
application-default login`); against the emulator set `FIRESTORE_EMULATOR_HOST=127.0.0.1:8080`
(and `FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099` for the grant). `NESTPREP_PROJECT` overrides the
project id; nothing else is configurable. They print counts and account uids only.

`firebase emulators:start --project nestprep-643b7` from the repo root runs Functions together
with Auth and Firestore. The project id is the real one (foundation ADR-0008); nothing reaches the
cloud because the client redirects every service.

## Shape

- `src/<feature>/` — one folder per feature (`ENG-04`); `src/index.ts` only re-exports and sets
  global options.
- `src/shared/admin_app.ts` is the one lazily-initialised admin app; `firestore.ts` and `auth.ts`
  are the two handles taken from it. `auth()` exists for three jobs: writing the `households` custom
  claim that Storage Security Rules read, because they cannot read Firestore (documents ADR-0001),
  opening and closing kid devices — their users, their `kidProfile` claim and the custom token
  that signs them in (accounts ADR-0003) — and a new account's welcome email with its confirm link
  (accounts ADR-0015). **Never a bare `getAuth()`**: the cloud has no default app until something
  initialises it, and the emulator always has one, so it passes every test and fails live.
  **`createCustomToken` on Cloud Functions needs the runtime service account to hold Service Account
  Token Creator on itself**; without it `redeemKidPairing`
  refuses with `signInUnavailable`. The emulator needs nothing.
- A callable parses its input with a zod schema at the edge and never casts (`ENG-09`). Errors go
  through `household/errors.ts`: one `refuse('<reason>')` that puts the reason in the error's
  `details`, because three different refusals share the gRPC code `already-exists` and the client
  has to tell them apart to choose copy (`BE-04`).
- Anything touching more than one document is a transaction (`BE-06`).
- `src/product_analytics/` holds the only non-callables: three Firestore triggers and one daily
  schedule. They take their region and limits from the same global options, and a Firestore
  trigger must run in the database's region or it never fires.
- Secrets are Functions parameters or secret bindings, never `.env` in git (`ENG-18`). Calendar sync
  (`src/calendar_sync/`, calendar ADR-0003 in Godfather) is the first to have any; the names are
  below and the values live nowhere in the repo or Godfather memory.
- Calendar sync talks to Google, Microsoft Graph and pasted ICS links only through
  `shared/http_client.ts` — a timeout, a size cap, no silent redirects — and every provider
  is an adapter tested against canned responses (`BE-09`). A pasted link is checked against
  private and loopback addresses on every hop (`link_guard.ts`); loopback is allowed only when
  `FUNCTIONS_EMULATOR` is `true`, which is how the emulator tests serve a calendar from this machine.
- Apple Calendar has no server API: the iPhone reads EventKit and calls `pushAppleCalendar`, which
  runs the same `applyOccurrences` as a fetched sync. Its connection (`apple_<memberId>`) has no
  secret document, so the scheduler never picks it up and `syncConnection` leaves it as it is;
  `link: false` refuses `connectionNotFound` once it is disconnected, so a phone cannot bring it back.
- `src/notifications/` is the one channel every reminder is delivered through (notifications
  ADR-0001 to ADR-0003 in Godfather): `composeMorningDigests` (every 15 min) and
  `deliverNotifications` (every 5 min) are schedules whose bodies — `runMorningDigest`,
  `runNotificationDelivery` — the emulator suite drives with a fixed clock and a recording
  `PushSender`; `notifyShiftHandover`, `notifyChoreCheck` and `notifyRewardRequest` are triggers;
  `sendTestNotification` is the callable. **Only `fcm_push_sender.ts` knows FCM exists**, and it
  never throws: an outage is an outcome. Every producer goes through `deliverDrafts`, which writes
  one `notificationInbox` item per person and dispatches at most once. FCM needs no parameter here:
  Android works with the project's own credentials; iOS needs an APNs auth key uploaded in the
  Firebase console. In the emulator a send reaches for the real FCM with whatever
  application-default credentials the machine has — none means a logged, retried, then `failed`
  push, and the inbox still has it.
- `tsconfig.json` covers `src/`, `test/` and the config files for the editor and ESLint;
  `tsconfig.build.json` is what `tsc` emits from, and it includes `src/` only.

## Configuration (`BE-16`)

| Name                                                                            | Kind                                                                                           | Used by                                                                                | Unset means                                                                                                                                                                                                                              |
| ------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CALENDAR_GOOGLE_CLIENT_ID`                                                     | string param, default empty                                                                    | calendar sync                                                                          | Google Calendar says _not set up yet_                                                                                                                                                                                                    |
| `CALENDAR_GOOGLE_OTHER_CALENDARS`                                               | boolean param, default false                                                                   | calendar sync                                                                          | Google reads the account's primary calendar only; `true` also asks for the calendar-list scope and reads every ticked calendar, shared ones included (calendar ADR-0007) — only after the consent screen and the privacy policy carry it |
| `CALENDAR_MICROSOFT_CLIENT_ID`                                                  | string param, default empty                                                                    | calendar sync                                                                          | Outlook says _not set up yet_                                                                                                                                                                                                            |
| `CALENDAR_GOOGLE_CLIENT_SECRET`                                                 | Secret Manager secret                                                                          | `calendarOAuthCallback`, `syncCalendarConnection`, `syncCalendarsOnSchedule`           | must exist to deploy; the value `unset` reads as not configured                                                                                                                                                                          |
| `CALENDAR_MICROSOFT_CLIENT_SECRET`                                              | Secret Manager secret                                                                          | the same three                                                                         | the same                                                                                                                                                                                                                                 |
| `CALENDAR_FUNCTIONS_BASE_URL`                                                   | string param, default empty                                                                    | the OAuth redirect and the feed link                                                   | derived: `https://europe-west1-<project>.cloudfunctions.net`                                                                                                                                                                             |
| `SUBSCRIPTIONS_MONTHLY_PRODUCT_ID`, `SUBSCRIPTIONS_YEARLY_PRODUCT_ID`           | string params, default empty                                                                   | subscriptions                                                                          | premium says _isn't available yet_                                                                                                                                                                                                       |
| `SUBSCRIPTIONS_PRICING_TEST`                                                    | string param, default `off`                                                                    | the paywall's offer                                                                    | everybody in cohort `a` (yearly first); `on` splits by household                                                                                                                                                                         |
| `SUBSCRIPTIONS_TEST_MONTHLY_PRODUCT_ID`, `SUBSCRIPTIONS_TEST_YEARLY_PRODUCT_ID` | string params, default empty                                                                   | cohort `b` of the pricing test                                                         | cohort `b` is offered cohort `a`'s products                                                                                                                                                                                              |
| `SUBSCRIPTIONS_ANDROID_PACKAGE`, `SUBSCRIPTIONS_IOS_BUNDLE_ID`                  | string params, default `io.nullstate.nestprep` (Android) and `io.nullstate.nestprep.app` (iOS) | verification                                                                           | the app's own ids                                                                                                                                                                                                                        |
| `SUBSCRIPTIONS_APPLE_APP_ID`                                                    | string param, default empty                                                                    | App Store notifications                                                                | a production notification's app id is not checked                                                                                                                                                                                        |
| `SUBSCRIPTIONS_APPLE_ISSUER_ID`, `SUBSCRIPTIONS_APPLE_KEY_ID`                   | string params, default empty                                                                   | the App Store Server API                                                               | renewal status comes only from notifications                                                                                                                                                                                             |
| `SUBSCRIPTIONS_APPLE_PRIVATE_KEY`                                               | Secret Manager secret                                                                          | `verifyPurchase`, `appStoreNotifications`, `reconcileSubscriptions`                    | must exist to deploy; the value `unset` reads as not configured                                                                                                                                                                          |
| `AI_MODEL`                                                                      | string param                                                                                   | every AI call (`src/ai/`)                                                              | `gemini-2.5-flash`                                                                                                                                                                                                                       |
| `AI_LOCATION`                                                                   | string param                                                                                   | every AI call — the Vertex region the request is processed in                          | `europe-west4` (Gemini is not offered in `africa-south1`)                                                                                                                                                                                |
| `AI_IMAGE_MODEL`                                                                | string param                                                                                   | `lunchPhoto` (`src/ai/gemini_image_model.ts`)                                          | `gemini-3.1-flash-image`                                                                                                                                                                                                                 |
| `AI_IMAGE_LOCATION`                                                             | string param                                                                                   | `lunchPhoto` — the Vertex region the picture is made in                                | `global` (the image model is served nowhere else)                                                                                                                                                                                        |
| `AI_DECISION_MODEL`                                                             | string param                                                                                   | every decision (`src/ai/run_decision_call.ts`)                                         | `jev-latest`                                                                                                                                                                                                                             |
| `TYPESAFE_API_KEY`                                                              | Secret Manager secret                                                                          | `buildLunchWeek`, `rankProductMatches` (Jev, foundation ADR-0022)                      | must exist to deploy; missing refuses with `aiUnavailable`, logged                                                                                                                                                                       |
| `CHECKERS_API_KEY`, `CHECKERS_PROFILE_TOKEN`                                    | string params, default empty                                                                   | Add to Checkers (`src/checkers/`)                                                      | every Checkers callable refuses with `checkers-down`, logged                                                                                                                                                                             |
| `CHECKERS_APP_VERSION`, `CHECKERS_APP_VERSION_CODE`                             | string params, default empty                                                                   | the same                                                                               | the same                                                                                                                                                                                                                                 |
| `CHECKERS_SESSION_KEY`                                                          | Secret Manager secret (32 bytes, base64)                                                       | `checkersRequestOtp`, `checkersVerifyOtp`, `checkersPushToCart`                        | must exist to deploy; missing or malformed refuses loudly                                                                                                                                                                                |
| `PNP_SESSION_KEY`                                                               | Secret Manager secret (32 bytes, base64)                                                       | `pnpStartLink`, `pnpCompleteLink`, `pnpPushToCart`                                     | must exist to deploy; missing or malformed refuses `pnp-down`, logged                                                                                                                                                                    |
| `WOOLWORTHS_SESSION_KEY`                                                        | Secret Manager secret (32 bytes, base64)                                                       | `woolworthsCompleteLink`, `woolworthsPushToCart`                                       | must exist to deploy; missing or malformed refuses `woolworths-unavailable`, logged                                                                                                                                                      |
| `WOOLWORTHS_COGNITO_CLIENT_ID`, `WOOLWORTHS_COGNITO_REGION`                     | string params, default empty                                                                   | Add to Woolworths (`src/woolworths/`); handed to the phone                             | every Woolworths callable but status and unlink refuses `woolworths-unavailable`, logged                                                                                                                                                 |
| `WOOLWORTHS_API_ID`, `WOOLWORTHS_SHA1_PASSWORD`                                 | string params, default empty                                                                   | `woolworthsPushToCart` — the Dash app's WFS headers                                    | the push refuses `woolworths-unavailable`, logged                                                                                                                                                                                        |
| `WOOLWORTHS_APP_VERSION`, `WOOLWORTHS_USER_AGENT`                               | string params, default empty                                                                   | the same                                                                               | the same                                                                                                                                                                                                                                 |
| `WOOLWORTHS_OS`, `WOOLWORTHS_OS_VERSION`                                        | string params, default empty                                                                   | the same                                                                               | the same                                                                                                                                                                                                                                 |
| `WOOLWORTHS_DEVICE_VERSION`, `WOOLWORTHS_DEVICE_MODEL`                          | string params, default empty                                                                   | the same                                                                               | the same                                                                                                                                                                                                                                 |
| `ASSISTANTS_ORIGIN`                                                             | string param                                                                                   | `assistantAuth`, `assistantMcp` (issuer; resource is `<origin>/mcp`)                   | `https://nestprep-643b7.web.app`                                                                                                                                                                                                         |
| `ASSISTANTS_ALLOW_LOOPBACK`                                                     | string param, default `false`                                                                  | `assistantAuth` — `http://localhost:*/callback` redirects (Claude Code)                | only Claude's and ChatGPT's own callbacks are accepted                                                                                                                                                                                   |
| `ASSISTANTS_TOKEN_KEY`                                                          | Secret Manager secret (32 bytes, base64)                                                       | `assistantAuth` — seals a refresh's pair for its one-minute retry window               | must exist to deploy; missing or malformed fails refreshes, logged                                                                                                                                                                       |
| `PREMIUM_EMAIL_PEPPER`                                                          | Secret Manager secret (long random string)                                                     | every Premium voucher Function and `seed:premium-codes`                                | must exist to deploy; missing refuses loudly (the emulator uses a fixed pepper); **never rotated without a re-hash**                                                                                                                     |
| `RESEND_API_KEY`                                                                | Secret Manager secret                                                                          | `sendVoucherEmailCode`, `sendPasswordReset`, `sendWelcomeEmail`                        | must exist to deploy; `unset` makes every send fail `unavailable`, logged                                                                                                                                                                |
| `PREMIUM_EMAIL_FROM`                                                            | string param, default empty                                                                    | `sendVoucherEmailCode` — the Resend sender, e.g. `NestPrep <hello@…>`                  | every send fails `unavailable`, logged                                                                                                                                                                                                   |
| `ACCOUNT_EMAIL_FROM`                                                            | string param, default empty                                                                    | `sendPasswordReset`, `sendWelcomeEmail` — the Resend sender for account emails         | every reset fails `unavailable`, logged                                                                                                                                                                                                  |
| `STORE_INVOKER_SERVICE_ACCOUNT`                                                 | string param, default empty                                                                    | `issuePremiumVouchers`, `voidFrameVoucher` — the store's runtime service account email | every store call is refused 403, logged                                                                                                                                                                                                  |
| `PREMIUM_TESTER_UIDS`                                                           | string param, comma-separated uids, default empty                                              | test-order vouchers                                                                    | nobody may see or claim a test voucher                                                                                                                                                                                                   |
| `FRAME_SERVICE_WIFI_SSID`, `FRAME_SERVICE_WIFI_PSK`                             | string params, default empty                                                                   | `checkFrameUpdate` — the service Wi-Fi a frame is told                                 | the check answers `serviceWifi: null`; so does an SSID past 32 bytes or a PSK not 8 to 63 long                                                                                                                                           |

Subscriptions (subscriptions ADR-0001 in Godfather) reach Google Play as **the Functions runtime
service account**, through application-default credentials — there is no key file. It works once
that account is invited into the Play Console with _View financial data_ and _Manage orders and
subscriptions_; until then the Play API answers 401/403, `verifyPurchase` refuses with
`storeUnreachable`, and the phone keeps the purchase to verify again. Real-time Developer
Notifications arrive on the Pub/Sub topic `play-billing` (deploying `playBillingNotifications`
creates it). App Store Server Notifications v2 go to
`https://africa-south1-nestprep-643b7.cloudfunctions.net/appStoreNotifications`, for production and
sandbox alike. Apple's signed transactions are verified against Apple Root CA - G3, pinned in
`src/subscriptions/apple/apple_root_certificate.ts`; the test chain in `test/fixtures/apple/` is
made for the tests and trusted by nothing else.

Home care's translation (home-care ADR-0006 in Godfather) reaches Google Cloud Translation v3 as
**the Functions runtime service account** too — no key, no parameter. It works once the Cloud
Translation API is enabled on the project and that account holds `roles/cloudtranslate.user`; until
then Google answers 403, `translateHomeCareTexts` refunds the month's characters and refuses with
`translationUnavailable`, and the helper reads English with the reason. Under the emulator the
`EmulatorTranslator` answers `[zu] …` and nothing reaches Google.

Add to Checkers (`src/checkers/`, the Checkers build contract in Godfather) links a member's own
Checkers Sixty60 account by SMS code and fills **their** cart — cart only, never a slot, checkout or
payment. The four string params are the Sixty60 Android app's public client identity (the same in
every install); their values live only in the git-ignored `.env.nestprep-643b7`, never here or in
Godfather memory. The session is an hour with no refresh; it and the three Checkers identifiers are sealed
with AES-256-GCM under `CHECKERS_SESSION_KEY` in `checkersLinks/{uid}`, which no client may read. Only
`http_checkers_login.ts` and `http_checkers_shop.ts` talk to Checkers, through `shared/http_client.ts`;
under the emulator `EmulatorCheckers` answers instead (code `123456`, no SMS, no real cart). Behind
the `addToCheckers` flag, except link status and unlink. Codes are limited to three per account and
three per number per fifteen minutes (`rateLimits`). Weighed (`KG`) products are skipped, not
guessed at. Rotating the key signs every member out of Checkers (their links stop opening).

Add to Pick n Pay (`src/pnp/`, add-to-pnp ADR-0001 to ADR-0005 in Godfather) links a member's own
pnp.co.za account and fills **their** cart from the lunch box's _Plan my week_ — cart only, never a
slot, fulfilment option, checkout or payment. The member signs in on PnP's own page in the app's web
view; the app relays only the code and the `state`. `pnpStartLink` keeps the PKCE verifier, state and
nonce sealed for 15 minutes; `pnpCompleteLink` swaps the code for tokens and seals the access and
refresh tokens under `PNP_SESSION_KEY` in `pnpLinks/{uid}`, which no client may read. **PnP's OIDC
client id and secret are not configuration**: they are read at runtime from PnP's own
`/pnphybris/v2/pnp-spa/config` (served to every browser), remembered an hour per instance, never
logged. Only `http_pnp_login.ts` and `http_pnp_shop.ts` talk to PnP, through `shared/http_client.ts`;
under the emulator `EmulatorPnp` answers instead (code `emulator-code`, nothing reaches PnP). A push
raises each product's line to at least the asked packs by entry guid (PnP's add increments), within
the cart's item cap and each product's order limit; weighed (`_KGM`, average-weight) products are
skipped, and a line PnP takes short (`noStock`, `lowStock`, `maxOrderQuantityExceeded`) or refuses with
a 4xx is that item's skip, never the whole push's. A cart with no store refuses
`pnp-no-delivery-address`. **A token refresh saves only by compare-and-swap** on the sealed session it
refreshed from, so an unlink or an erasure that lands mid-push stays done, and a rival refresh's rotated
token is adopted, never lost. Sealed values carry their purpose in the AAD (`pnp:pending:<uid>`,
`pnp:session:<uid>`); Checkers keeps its plain-uid AAD. Behind the `addToPnp`
flag, except link status and unlink. Rotating the key signs every member out of PnP. Shared with
Checkers: `shared/session_crypto.ts`, `shared/sealed_json.ts` and `src/cart_push/` (reading the list,
the push's answer shape).

Add to Woolworths (`src/woolworths/`) fills a member's own Woolworths Dash cart — cart only, never
`confirmLocation`, a slot, checkout or payment. **The phone signs in to Woolworths' Cognito itself**
with the client id and region `woolworthsStartLink` hands it, so the password never reaches NestPrep;
it relays only the refresh token to `woolworthsCompleteLink`, which proves it with
`REFRESH_TOKEN_AUTH`, keeps the IdToken's email masked, and seals `{refreshToken, idToken}` under
`WOOLWORTHS_SESSION_KEY` (AAD `woolworths:session:<uid>`) in deny-all `woolworthsLinks/{uid}`. The
Cognito client and the Dash app's WFS header values live only in the git-ignored
`.env.nestprep-643b7`. Only `http_woolworths_login.ts` and `http_woolworths_shop.ts` talk to
Woolworths; under the emulator `EmulatorWoolworths` answers (any `emulator-…` refresh token, an
in-memory cart per token). The IdToken is refreshed five minutes before its `exp` and once after a
401 (or a body `httpCode` 440), saved only by compare-and-swap as PnP's is; Cognito refusing the
refresh token is `woolworths-link-expired`. A push re-prices every product at `/productsV2`, reads
`/cartV2`, refuses `woolworths-no-delivery-address` when the cart names no fulfilment store, and adds
only `max(0, wanted − in the cart)` per SKU in one additive POST; a SKU the cart then holds none or
too few more of is that item's `out-of-stock` or `low-stock`. Weighed (`KG`, `Avg…`, 13-digit `2…`)
products are skipped. Behind `addToWoolworths`, except link status and unlink.

Assistants (`src/assistants/`, assistants ADR-0001 to ADR-0005 in Godfather) are NestPrep in Claude
and ChatGPT. `assistantAuth` is NestPrep's own OAuth 2.1 authorization server (europe-west1, behind
Hosting's `/oauth/**` and `/.well-known/oauth-*` rewrites): client metadata documents fetched through
an address check made at the socket (`auth/client_document_fetch.ts`), dynamic registration, PKCE S256
only, codes and opaque `npa_`/`npr_` tokens stored only as SHA-256 in deny-all root collections. Consent
writes only the code; **the grant is written when the code is redeemed**, so an abandoned sign-in leaves
no connection, and a redeemed code presented again ends that grant. A rotation seals the pair it issued
onto the spent refresh token under `ASSISTANTS_TOKEN_KEY` for 60 s: a retry in that minute gets the
same pair back, never a second chain; later, or once that pair has been rotated, it ends the grant.
Authorize and consent are counted per address — the hop left of the right-most `X-Forwarded-For`
one, because Hosting sends `client, proxy` from a rotating pool of Google proxies (measured
2026-10-29), and `req.ip` is the caller-written left-most hop under `trust proxy` — under overall
ceilings; the token endpoint per client and grant. The grant is
`households/{h}/assistantConnections/{grantId}`; deleting it disconnects. `assistantMcp`
(`mcp/assistant_mcp.ts`, behind `/mcp`) is `mcpHandler(authenticateBearer)` on the official
`@modelcontextprotocol/server` SDK: stateless Streamable HTTP, JSON answers only. `pruneAssistantConnections`
disconnects a member who leaves or stops being family; erasure, `endHousehold` and the export know the
collections. `test/emulator/assistants_end_to_end.test.ts` is the whole of Claude's flow — discovery,
consent, tokens, tools, refresh, the app's disconnect — through `firebase.json`'s rewrites, with the
official MCP client (`@modelcontextprotocol/client`, a devDependency).
Under the emulator a client document may be served from this machine over plain http only while
`assistantsEmulator/cimd.allowLoopback` is `true` (the emulator suite sets it) — a param cannot be set
by a committed test, because the emulator reads params only from git-ignored `.env` files.

Premium vouchers and codes (`src/premium_vouchers/`, subscriptions ADR-0003, ADR-0004, contract
C-0026) turn a frame bought on the store, or a Premium code typed on the web, into a `premiumGrants`
document of source `frame` or `code`, composed like a referral month. Emails, codes and one-time codes
are kept only as HMAC-SHA256 under `PREMIUM_EMAIL_PEPPER`; gift-link tokens only as SHA-256.
`issuePremiumVouchers` and `voidFrameVoucher` (africa-south1) take `STORE_INVOKER_SERVICE_ACCOUNT` as
their only invoker (`storeInvokers()`, read from `.env.<project>` at deploy discovery): Cloud Run IAM
decides who reaches them, and the handler also checks the bearer ID token's `email` against the same
account, audience the function's cloudfunctions.net URL. **Every deploy rewrites the `roles/run.invoker`
binding from that value**; with it empty they are `invoker: 'private'`, and a deploy empties the binding.
Never grant the store by hand: the next deploy takes a hand grant away (it did on 2026-11-09, and every
voucher push was refused 403 until it was restored). Under the emulator no Google ID token exists, so both refuse 403; the
emulator tests drive their bodies directly. `premiumWeb` (europe-west1, behind Hosting's `/api/premium/**`)
is the public gift and redeem pages' endpoint. Gift lookups and reassigns are limited per address
(`callerAddress`) only, and a reassign per new email too: a 256-bit token needs no shared budget, and one
would only be a way to close the page for everybody. Every redeem takes one of its address's 30 places
a quarter hour, inside the redemption's own transaction, and is refused before the code is looked up
once those, or the address's 10 misses a quarter hour, are spent; an address creates at most 10
vouchers an hour. Only a miss from an address under its own limits counts against the overall miss
budget (2,000 an hour), and that budget refuses misses alone, never a found code, with one error logged
a window. A repeat redemption answers `redeemed` like the first. A real code's refusal (paused,
ended, used up) counts against the email; a miss never does. A gift link moves its voucher at most
five times (`voucherReassignLimit`). A code-email challenge is stored only after Resend accepted the
email, under a daily cap per account and five sends an hour per address. An address's ten tries an hour
are spent, inside the attempt's own transaction, only by a wrong code for a live challenge sent to that
address. Under the emulator `sendVoucherEmailCode` sends nothing and the code is always `123456`.
`seed:premium-codes` writes codes straight to Firestore; a unique batch's plain codes go only to the
CSV named by `--out` (mode 600, never overwritten); the real project needs the pepper in the
environment as `PREMIUM_EMAIL_PEPPER`.

**Deploy it in two steps**, because a Function built before `GRANT_SOURCES` gained `frame` and `code`
cannot read those grants and drops them from any restatement it makes:

1. `firebase deploy --only firestore:rules,firestore:indexes,functions --project nestprep-643b7` with
   `STORE_INVOKER_SERVICE_ACCOUNT` still empty in `.env.nestprep-643b7`, no IAM grant and no codes
   seeded. The empty value has to be written out (`STORE_INVOKER_SERVICE_ACCOUNT=`): a
   `--non-interactive` deploy treats the empty default as missing and refuses. Every Function, the reconcile and the store notifications included, now reads every grant
   source. The new endpoints are deployed but inert: the store is refused 403, so no frame voucher can
   exist, and with no `premiumCodes` the redeem page creates none, so nothing can be claimed.
2. Only once step 1 is serving everywhere (`gcloud run revisions list --region africa-south1` shows
   no older revision taking traffic): set `STORE_INVOKER_SERVICE_ACCOUNT`, run
   `firebase deploy --only functions:issuePremiumVouchers,functions:voidFrameVoucher` (which grants the
   store `roles/run.invoker` on both services), seed codes, deploy Hosting, then
   switch on the store's push.

When a buyer says their gift went to the wrong person, or a forwarded link used up its five moves,
`premium:repoint-voucher` points a **waiting frame** voucher at the address they give and resets its
moves. It refuses a claimed or void voucher and a code voucher, prints only the masked address, and
needs `PREMIUM_EMAIL_PEPPER` in the environment for the real project, like `seed:premium-codes`.
Confirm the buyer from the store's order first: the voucher id is `<orderId>_<n>`.

The OAuth redirect URI to register with Google and Microsoft is
`<CALENDAR_FUNCTIONS_BASE_URL>/calendarOAuthCallback`. Production sets the base to a Hosting
custom domain on `nestprep.io`, because Google's verification refuses a `cloudfunctions.net`
redirect. Hosting rewrites `/calendarOAuthCallback` and `/calendarFeed`, so both run in
`europe-west1`.

## Account data, rate limits and App Check (accounts ADR-0006)

- `src/account_data/` is Delete my account, Download my data and the public deletion-request
  endpoint. Erasing reads the plan again on the server and refuses if the households it would end
  differ from the ones the person agreed to; the order is households → records outside them →
  `users/{uid}` → the Auth user last, and every step is safe to re-run. **A new collection that
  holds a person's data belongs in its inventory**: `personal_refs.ts` for a document keyed by the
  member id, `authored_records.ts` for a record stamped with its author —
  `test/unit/account_data_exports.test.ts` fails when a rules partial stamps authorship on a
  collection the export does not list.
- An export is written to Storage at `accountExports/{uid}/…`, readable by that account for one
  hour (`rules/storage/paths/account_exports.rules`) and swept hourly. It is the Functions' first
  server-side Storage use (`shared/storage.ts`); in the emulator the runtime is given no bucket, so
  it falls back to `<project>.firebasestorage.app`, and `npm run test:emulator` now starts Storage.
- Web deletion requests land in `accountDeletionRequests` and are dealt with by
  `tools/deletion-requests.mjs` after the address is confirmed by email.
- `shared/rate_limit.ts` counts attempts in `rateLimits/{hash}` — `redeemKidPairing` and the web
  request per address and overall, exports per account. Each document carries `expiresAt`; a
  Firestore **TTL policy on `rateLimits.expiresAt`** removes them (console, once — an outside ask).
- `shared/app_check.ts`: `APP_CHECK_ENFORCED` is `false`. Flipping it to `true` and deploying makes
  every callable refuse a request without a valid App Check token — only after the console's App
  Check metrics show nearly all requests verified (foundation's App Check ADR).

Runtime switches that are **documents, not parameters**, so they bite on the next call with no
deploy (foundation ADR-0014, ADR-0015), both set by hand in the console and unreadable by clients:

- `appConfig/flags` — one boolean per V2 capability (`snapSchoolLetter`, …). Absent means on under
  the emulator and **off in the cloud**.
- `appConfig/ai` — `enabled`, `features.schoolLetter`, `features.planMyWeek`, `features.lunchPhoto`,
  `features.listScan`, `features.recipeImport`, `features.productMatch` (Jev's grocery ranking, never counted),
  `features.avatarCheck` (never counted), `features.avatarCreate` and `features.avatarPortrait`,
  and `monthlyCalls.premium`. Absent means on and 100 calls a month for a Premium household. **A
  free household has no AI at all** (subscriptions ADR-0009): its allowance is zero, `monthlyCalls.free`
  and `freeLifetime` in the document are ignored, and the ledger refuses its claim with
  `premiumRequired` before any model is called. `enabled: false` (or any `enabled` that is not a boolean) stops every AI call before it
  costs anything. `features.avatarCreate` may instead be `{premiumMonthly}` (default
  12): creations and portraits share that allowance, counted in `aiUsage/{month}.byFeature`
  and `aiUsage/lifetime`, never against the monthly calls (avatars ADR-0003). Every call started
  for it, checks included, counts in `aiUsage/{month}.allowanceAttempts.avatarCreate` and never in
  `attempts`: nine a creation the tier may make (9 free, 108 premium a month), so refused photos
  close creations for the month and never the household's other AI.

## AI (`src/ai/`, foundation ADR-0015)

Every model call goes through `runAiCall` — never Vertex directly. It checks the kill switch, claims
one of the household's monthly calls in a transaction (`households/{h}/aiUsage/{YYYY-MM}`, a line
per call under `calls/`), asks the model with timeouts and retries, parses the JSON answer with zod,
and refunds the call if it failed. A feature supplies only a `ModelRequest` (system text, parts,
a `responseSchema`, a `feature` label) and a zod schema, and sends the model the minimum (the ADR's
POPIA section). Vertex is reached as the Functions' service account — **no API key exists**; the
runtime service account needs `roles/aiplatform.user`. Under the emulator the model is
`EmulatorModel`, which answers from `aiEmulator/{feature}.reply` (or fails with `failWith`), so no
test or local run reaches Vertex or bills anything. The one exception is a person's choice:
`live: true` on `aiEmulator/recipeImport`, and no other feature's document, asks the real model on
your own `gcloud` sign-in (recipes ADR-0008 §11); the seed clears it on every start.
`tools/recipe-import-eval.mjs [--dry] <url> …` runs the real prompt over real pages and writes nothing.

**A decision goes to Jev, not Gemini** (foundation ADR-0022 in Godfather): choosing or scoring
among options NestPrep already holds. A feature builds a `DecisionRequest` (`label`, `state`,
`questions` of `noul`/`choice`) and calls `runDecisionCall` (charged like `runAiCall`) or
`askDecisions` (switched, uncharged), with `deps = await decisionRuntime(db())`; it reads answers
with `noulOf`/`choiceOf` and decides in its own code. Jev is TypeSafe `systemOne`, keyed by the
`TYPESAFE_API_KEY` secret — the same TypeSafe account as the 28 Days app (integration-map C-021);
a callable that asks Jev declares `secrets: DECISION_SECRETS`. It never receives a person, a name,
an allergy or a household id. Under the emulator `EmulatorDecisionModel` answers from
`aiEmulator/{label}.answers` and otherwise says a sure yes or the first choice. `functions/.env.nestprep-643b7`
must name `AI_DECISION_MODEL`, or a non-interactive deploy stops asking for it.

A picture goes through `runImageCall` — the same switch, claim and refund, with an `ImageModel`
(Imagen in the cloud; under the emulator `EmulatorImageModel`, which returns
`assets/emulator_lunch_photo.jpg`, `emulator_avatar.jpg` or `emulator_portrait.jpg` by the asked
aspect unless `aiEmulator/{feature}.failWith` says otherwise). A canned text reply may be a `cycle`
of replies answered in turn; the seed cycles `avatarDrawingCheck` through a creature and a person.
`onAvatarCreation` (avatars ADR-0003) is the one trigger that spends AI: checks under `avatarCheck`,
the picture under `avatarCreate` or `avatarPortrait`. A run that dies leaves its request at `checking` or
`drawing`; `sweepAvatarCreations` (hourly, `europe-west1`; body `sweepStuckCreations`) ends any older
than an hour as `failed`/`unavailable` (or `ready` when the picture was already kept), settles the
creation claims still `claimed` on the ledger as failed, and deletes the inbox reference. It needs the
`avatarCreations` collection-group index (`status`, `requestedAt`) in `firestore.indexes.json`.
`test/fixtures/frame_avatars.json` is what `assembleFrameDay` sends the wall for a set of looks; the
frame's tests parse a byte-identical copy and the app's resolve the same looks
(`test/unit/frames/frame_avatars_fixture.test.ts` says how to write it again).
`lunchPhoto` (lunch-box ADR-0015) caches each box's picture by combination: catalogue-only boxes at
`lunchPhotos/{key}` (shared by every household), anything else at `households/{h}/lunchPhotos/{key}`
— a Firestore document no client reads, and a `.jpg` of the same name in Storage.

## Things that bite on this codebase

- `lib/` is build output and gitignored; deploy runs `lint` and `build` first via `firebase.json`.
- **The Functions emulator runs `lib/`, not `src/`.** Editing TypeScript changes nothing in a
  running suite until `npm run build`. This bites hardest when mutation-testing: break a rule in
  `src/`, run the integration tests, watch them all pass, and conclude the tests are weak — when in
  fact the mutation never reached the emulator. Build, wait a few seconds for the reload, then run.
- Three vitest configs, three `include` globs. A test file in the wrong folder runs in the wrong
  suite: `test/unit/` needs nothing, `test/rules/` and `test/emulator/` need the emulator around
  them.
- **The seed reads `lib/`** (`tools/demo-household.mjs` takes grants, claims, the entitlement and the
  flag list from the Functions' own code), so it writes the shapes the callables write. Change a
  household-level shape in `src/` and the seed follows on the next build — no second copy.
- **The catalogue** — `recipes/` and `lunchStarterBoxes/` (recipes ADR-0001, ADR-0003, lunch-box
  ADR-0018) — has one source: the lunch box's recipes and the starter boxes in `src/recipes/` and
  `src/lunch_starter_boxes/`, and the meal recipes as one JSON file each in the repo's
  `../catalogue/recipes/<id>.json` with their photos in `../catalogue/recipe-photos/<id>/{hero,card}.jpg`
  (outside `functions/`, so a deploy carries neither; the authoring guide is in Godfather). Published by
  `src/catalogue/publish_catalogue.ts`: photos first, to Storage at
  `recipes/<id>/<size>-<8 hex of SHA-256>.jpg`, skipped when already there; then fixed ids, `version`
  raised only when content changes, an entry removed from source retired, never deleted. A file
  that does not parse, is not named after its id, or misses a photo stops the seed. The emulator seed publishes it on every start;
  the cloud gets it from `seed:catalogue -- --confirm` after a change, never from
  `seed:cloud-demo`. A starter box copies names and allergen codes from its recipes and from
  `SEED_FOODS`, which `seed_foods.test.ts` holds to the app's `LunchSeedCatalogue`. Without
  application-default credentials, `GOOGLE_APPLICATION_CREDENTIALS` may point at gcloud's own
  `~/.config/gcloud/legacy_credentials/<account>/adc.json` for the run.
- **The cloud demo seed** (`tools/seed-cloud-demo.mjs`, one module per area in `tools/cloud-demo/`)
  writes five `demo-` accounts and the household `demo-oak-street` into the real project, through
  the same `lib/` code, around the current week; its password comes only from the gitignored
  `app/demo_logins.json`. It needs application-default credentials **with a quota project**
  (`GOOGLE_CLOUD_QUOTA_PROJECT=nestprep-643b7`), or Identity Toolkit refuses. A reseed never sets an
  existing account's password (that signs every phone out) unless passed `-- --reset-password`.
  It refuses an address another uid holds and any id not starting `demo-`. It leaves prod's switches
  in `appConfig/flags` as they are and adds `demo-oak-street` to `onForHouseholds` for flags still off
  for everyone (`perch`); it writes each child's routines (`cloud-demo/kid-routines.mjs`). A new feature's demo
  documents go in `tools/cloud-demo/` (foundation ADR-0019).
- `tools/` is plain Node, not part of the TypeScript program, so ESLint's type-aware rules are off
  for it — see `eslint.config.mjs`.
- **The emulator asks the real Secret Manager for a bound secret it has no local value for.** The
  calendar sync Functions bind two, so every emulator run logs _Unable to access secret
  environment variables from Google Cloud Secret Manager_ until the API is enabled. It is noise,
  not a failure: the value reads as empty and the provider as not set up, which is what the
  emulator tests assert.
  To silence it, put `CALENDAR_GOOGLE_CLIENT_SECRET=unset`,
  `CALENDAR_MICROSOFT_CLIENT_SECRET=unset`, `SUBSCRIPTIONS_APPLE_PRIVATE_KEY=unset` and
  `CHECKERS_SESSION_KEY=unset`, `PNP_SESSION_KEY=unset`, `WOOLWORTHS_SESSION_KEY=unset` and `ASSISTANTS_TOKEN_KEY=unset` (the emulator then seals with a fixed local key) in
  `functions/.secret.local` (git-ignored).
  **`PREMIUM_EMAIL_PEPPER` is the one that is not noise:** an account that may read it makes the
  emulator hash with the real pepper while the tests hash with `EMULATOR_PEPPER`, and 25 of
  `premium_vouchers.test.ts` fail with `notYourVoucher`. `PREMIUM_EMAIL_PEPPER=unset` in the same file
  fixes it.
- **Two emulator suites on one machine share project id `nestprep-643b7`.** The rules and emulator
  harnesses read `FIRESTORE_EMULATOR_HOST`, `FIREBASE_STORAGE_EMULATOR_HOST` and
  `FUNCTIONS_EMULATOR_HOST`; `emulators:exec` sets the first two but **not** the Functions one, so a
  test run on other ports beside a running dev suite calls the dev suite's Functions on 5001 and
  writes into its data. Pass `FUNCTIONS_EMULATOR_HOST=127.0.0.1:<port>` in the exec'd command.
- **Vertex refused a `responseSchema` carrying `maxItems`** (400, _invalid argument_, 2026-09-29).
  Bound lists where the answer is parsed instead.
- **`writes_are_atomic.test.ts` reads every `.set(`, `.update(`, `.delete(` in `src/` as a
  Firestore write.** A `Map`, a `Hash` or a `URLSearchParams` written that way fails it; calendar
  sync uses records, `crypto.hash()` and `new URLSearchParams({...})` for that reason.

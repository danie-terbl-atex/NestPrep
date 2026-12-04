import { describe, expect, it } from 'vitest';

import * as functions from '../../src/index';
import { FUNCTIONS_REGION, SCHEDULER_REGION, HOSTING_REGION } from '../../src/shared/region';

/**
 * That the global options actually reached every endpoint (`BE-19`).
 *
 * This exists because they did not, for the whole life of the project until
 * 2026-09-18. `setGlobalOptions` was called at the foot of `src/index.ts`, below
 * the `export { x } from './feature'` lines — and ES modules evaluate imports
 * before any body statement, so every `onCall` had already been built by the
 * time it ran. The result was `maxInstances`, `timeoutSeconds` and `memory` all
 * `null`, which is not an error anywhere: it is simply a different default, and
 * nothing in a build, a lint or an emulator run says a word about it.
 *
 * So the assertion is on the built endpoint rather than on the source. Moving
 * the call back into `index.ts` leaves this file compiling and failing, which is
 * the point.
 */
interface Endpoint {
  region?: string[];
  scheduleTrigger?: unknown;
  maxInstances?: number | null;
  timeoutSeconds?: number | null;
  availableMemoryMb?: number | null;
}

function endpoints(): [string, Endpoint][] {
  return Object.entries(functions).map(([name, value]) => [
    name,
    (value as { __endpoint: Endpoint }).__endpoint,
  ]);
}

/** The HTTPS function allowed past thirty seconds, and by how much. */
const LONGER_TIMEOUTS: Readonly<Record<string, number>> = {
  documentShare: 120,
  // Linking and filling a Checkers cart wait on several Sixty60 calls in a
  // row, each with its own eight-second limit (the Checkers build contract).
  checkersVerifyOtp: 60,
  checkersPushToCart: 60,
  // Linking Pick n Pay swaps a code at PnP's token endpoint; a push reads the
  // cart, each product at its store, then writes line by line (add-to-pnp
  // ADR-0003, ADR-0004).
  pnpCompleteLink: 60,
  pnpPushToCart: 120,
  // Linking Woolworths proves the refresh token at Cognito; a push reads the
  // cart, re-prices each product, adds once and reads the cart again.
  woolworthsCompleteLink: 60,
  woolworthsPushToCart: 120,
  // A screensaver photo streams to a frame on whatever Wi-Fi it has
  // (photo-frames ADR-0006), and so does a lunch box's picture (ADR-0009).
  getFramePhoto: 60,
  getFrameLunchPhoto: 60,
  getFrameRecipePhoto: 60,
  getFrameAvatar: 60,
  getFrameJobPhoto: 60,
  // A frame's long poll for a page shared from a phone holds for fifty seconds.
  waitFrameShare: 90,
  // A frame's product search finds the shop's store for its area, then
  // searches there, each call with its own eight-second limit (photo-frames
  // ADR-0012).
  searchFrameProducts: 60,
  // A frame's update APK streams megabytes to a frame on whatever Wi-Fi it has.
  getFrameUpdateApk: 300,
};

/** The functions allowed more than the global limits, and exactly how much. */
const LARGER: Record<string, { memoryMb: number; timeoutSeconds: number }> = {
  // Account data (accounts ADR-0006): erasure walks every household; an
  // export reads all of it.
  deleteAccount: { timeoutSeconds: 300, memoryMb: 512 },
  exportAccountData: { timeoutSeconds: 120, memoryMb: 512 },
  // Closing a household ends it the way erasure does (household ADR-0007).
  closeHousehold: { timeoutSeconds: 300, memoryMb: 512 },
  // Reading a letter waits on Vertex (foundation ADR-0015).
  readSchoolLetter: { memoryMb: 512, timeoutSeconds: 60 },
  // Reading a shopping list waits on Vertex the same way (list-scan ADR-0001).
  readShoppingList: { memoryMb: 512, timeoutSeconds: 60 },
  // Planning a week waits on Vertex the same way, twice (lunch-box ADR-0012).
  draftLunchIdeas: { memoryMb: 512, timeoutSeconds: 60 },
  buildLunchWeek: { memoryMb: 512, timeoutSeconds: 60 },
  // An image takes far longer than a JSON answer (lunch-box ADR-0015).
  lunchPhoto: { memoryMb: 512, timeoutSeconds: 120 },
  // Drafting a recipe waits on Vertex the same way, twice for a snap's photo (recipes ADR-0008, ADR-0011).
  draftRecipe: { memoryMb: 512, timeoutSeconds: 90 },
  scanRecipeDocument: { memoryMb: 512, timeoutSeconds: 120 },
  draftDocumentRecipe: { memoryMb: 512, timeoutSeconds: 120 },
  // A creation reads its reference, draws, checks the picture and keeps it,
  // each a model call of its own (avatars ADR-0003, ADR-0006).
  onAvatarCreation: { memoryMb: 512, timeoutSeconds: 300 },
};

/** A scheduled job sets its own timeout; everything else is a callable. */
function isScheduled(endpoint: Endpoint): boolean {
  return endpoint.scheduleTrigger !== undefined;
}

describe('every function — callable, trigger or schedule', () => {
  it('there are one hundred and twelve of them, so a new one cannot slip past these checks', () => {
    // Guards the loops below: they would all pass vacuously on an empty export.
    // Household and documents: eleven callables (`setMemberAccess` is household
    // ADR-0003's, `previewInvite` household ADR-0005's). Product analytics: recordActivity, three Firestore triggers
    // that must run in the database's region or never fire, and one schedule
    // (product-analytics ADR-0001). Kid sign-in: five callables (accounts
    // ADR-0003). Calendar sync: ten — seven callables, two HTTP and one
    // schedule (calendar ADR-0003). Documents phase 2: openVaultDocument and
    // the daily expiry sweep (documents ADR-0003, ADR-0005). Todos phase 2:
    // two Firestore triggers that write a child's stars and two callables a
    // parent settles them with (todos ADR-0003). Nanny hub: endNannyShift
    // (nanny-hub ADR-0002). Subscriptions: six — three callables, the App
    // Store's HTTP endpoint, the Play Pub/Sub trigger and the daily reconcile
    // (subscriptions ADR-0001). Account data: five — preview and delete an
    // account, export its data, the hourly export sweep and the web deletion
    // request (accounts ADR-0006). Home care V2: a Firestore trigger that puts
    // a low product on the grocery list and a callable that translates for the
    // helper (home-care ADR-0005, ADR-0006). Documents V2: two callables, the
    // HTTPS function a shared link opens and the trigger that ends a shift's
    // links (documents ADR-0006). Snap a school letter: readSchoolLetter, the
    // first AI call (calendar ADR-0005). Co-parenting: eight callables that
    // write both homes' copies of a link at once (household ADR-0004). Nanny
    // hub V2: setCarerShiftOnly (nanny-hub ADR-0006). Referrals: two callables
    // (subscriptions ADR-0002); conversion by trigger: recordPaywallOpened
    // (product-analytics ADR-0002). Notifications: six — two schedules, three
    // Firestore triggers and the test callable (notifications ADR-0001 to
    // ADR-0003) — and three more triggers on the same channel (nanny-hub
    // ADR-0004, household ADR-0004). Plan my week: draftLunchIdeas and
    // buildLunchWeek (lunch-box ADR-0012). Add to Checkers: five callables — link status, send and
    // verify a code, fill the cart, unlink (the Checkers build contract). A
    // lunch box's picture: lunchPhoto (lunch-box ADR-0015). Jev ranking a
    // grocery line's matches: rankProductMatches (foundation ADR-0021). Saving
    // the dishes a parent uses as household recipes: saveLunchRecipes (recipes
    // ADR-0002). Add to Pick n Pay: five callables — link status, start and
    // complete a link, fill the cart, unlink (add-to-pnp ADR-0003). Photo
    // frames: five callables — start, poll and claim a pairing, read the day
    // (photo-frames ADR-0001), and the frame's own unlink (photo-frames
    // ADR-0004); the month (photo-frames ADR-0005); the screensaver's album
    // and one photo's bytes (photo-frames ADR-0006); ticking a chore or a
    // routine step from the wall (photo-frames ADR-0007); adding an event
    // from the wall (photo-frames ADR-0008); today's lunch-box pictures
    // (photo-frames ADR-0009); a page shared from a phone and the frame's wait
    // for it (C-0023 rev 9), and a shared recipe's photo (photo-frames
    // ADR-0013); searching the family's shop and adding to the
    // grocery list from the wall (photo-frames ADR-0012). Assistants: the authorization server and the MCP
    // endpoint Hosting rewrites to, and the trigger that disconnects a member
    // who leaves (assistants ADR-0001 to ADR-0003). Family location: the
    // trigger that tells the household about an arrival (live-location
    // ADR-0006). Premium vouchers and codes: two store-to-app endpoints, the
    // public web endpoint and four callables (subscriptions ADR-0003, ADR-0004).
    // Snap a shopping list: readShoppingList (list-scan ADR-0001). Add to
    // Woolworths: five callables — link status, start and complete a link,
    // fill the cart, unlink. Apple Calendar: the push from the member's
    // iPhone. Frame updates: the agent's check and report, and the APK it
    // downloads. Password reset: the one callable that emails the link
    // through Resend (accounts ADR-0012). A household's own recipes: save and
    // delete (recipes ADR-0007), and drafting one (recipes ADR-0008); listing
    // a PDF's recipes and drafting one of them (recipes ADR-0009). Avatars:
    // two triggers, the look and the Wardrobe (avatars ADR-0001, ADR-0004),
    // and a member's picture for the frame (C-0023 rev 18); two more, a
    // creation and a keepsake taken off the shelf (avatars ADR-0003, ADR-0005),
    // and the hourly sweep of creations a dead run left behind.
    // Kid routines: the trigger that awards a finished routine's stars
    // (kid-routines ADR-0001). Household size: the trigger that counts a
    // household's people for the free tier's four (subscriptions ADR-0008).
    // A new account's welcome email through Resend (accounts ADR-0015).
    // The frame's week of meals for its Meals overview (NestPrep-Home ADR-0029).
    // The frame's recipes, one scaled to the family, and a recipe planned on a
    // day (photo-frames ADR-0024, ADR-0025).
    // Perch: start, poll and claim a pairing, the child's day, its unlink, a
    // tick and a reward asked for (NestPrep-Perch ADR-0003, C-0030).
    // A feature adds its count and its line.
    expect(endpoints()).toHaveLength(157);
  });

  it('runs in the database region, except a schedule and the site’s rewrite targets', () => {
    // Cloud Scheduler and Hosting rewrites have no africa-south1 location
    // (foundation ADR-0017).
    const rewriteTargets = [
      'requestAccountDeletion',
      'assistantAuth',
      'assistantMcp',
      'premiumWeb',
      'calendarOAuthCallback',
      'calendarFeed',
    ];
    for (const [name, endpoint] of endpoints()) {
      const region =
        'scheduleTrigger' in endpoint
          ? SCHEDULER_REGION
          : rewriteTargets.includes(name)
            ? HOSTING_REGION
            : FUNCTIONS_REGION;
      expect(endpoint.region, name).toEqual([region]);
    }
  });

  it('has a bounded instance count, which is the cost ceiling', () => {
    // The one with teeth: unset means an unbounded callable, and the kill line
    // in foundation ADR-0003 is R200 a month.
    for (const [name, endpoint] of endpoints()) {
      expect(endpoint.maxInstances, name).toBe(10);
    }
  });

  it('has an explicit timeout and memory rather than the platform default', () => {
    for (const [name, endpoint] of endpoints()) {
      if (name in LARGER) continue;
      expect(endpoint.availableMemoryMb, name).toBe(256);
      if (isScheduled(endpoint) || name in LONGER_TIMEOUTS) continue;
      expect(endpoint.timeoutSeconds, name).toBe(30);
    }
  });

  it('only a function that streams a file runs longer, and says how long', () => {
    // A shared link streams up to 20 MiB to a phone that may be on a slow
    // connection, which thirty seconds cannot promise (documents ADR-0006).
    for (const [name, seconds] of Object.entries(LONGER_TIMEOUTS)) {
      const endpoint = endpoints().find(([candidate]) => candidate === name)?.[1];
      expect(endpoint?.timeoutSeconds, name).toBe(seconds);
    }
  });

  it('a function that does more than one request’s work says so, and is still bounded', () => {
    // Erasing or exporting an account, or reading a letter against a model:
    // each names its limits here, never the platform's default (BE-19).
    for (const [name, limits] of Object.entries(LARGER)) {
      const endpoint = endpoints().find(([candidate]) => candidate === name)?.[1];
      expect(endpoint?.availableMemoryMb, name).toBe(limits.memoryMb);
      expect(endpoint?.timeoutSeconds, name).toBe(limits.timeoutSeconds);
      expect(limits.timeoutSeconds, name).toBeLessThanOrEqual(300);
    }
  });

  it('a scheduled job carries a timeout of its own, and a bounded one', () => {
    // A sweep is longer work than one person's request, so it does not share
    // the callables' thirty seconds — but it is never the platform's default
    // either (documents ADR-0005, BE-15, BE-19).
    const scheduled = endpoints().filter(([, endpoint]) => isScheduled(endpoint));
    expect(scheduled.map(([name]) => name)).toContain('sweepExpiryReminders');
    expect(scheduled.map(([name]) => name)).toContain('reconcileSubscriptions');
    expect(scheduled.map(([name]) => name)).toContain('composeMorningDigests');
    expect(scheduled.map(([name]) => name)).toContain('deliverNotifications');
    expect(scheduled.map(([name]) => name)).toContain('sweepAvatarCreations');
    for (const [name, endpoint] of scheduled) {
      expect(endpoint.timeoutSeconds, name).toBeGreaterThanOrEqual(30);
      expect(endpoint.timeoutSeconds, name).toBeLessThanOrEqual(300);
    }
  });
});

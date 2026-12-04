import type { Firestore } from 'firebase-admin/firestore';

/**
 * The switches for V2 capabilities (foundation ADR-0014), as the server reads
 * them: one document, `appConfig/flags`, one boolean per capability. The app's
 * `lib/shared/flags/feature_flag.dart` names the same fields, and
 * `feature_flags.test.ts` reads both.
 *
 * An absent field is ON under the emulator and OFF in the cloud — the same
 * rule the app applies with debug and release — so a V2 capability ships dark
 * until Daniel sets it, and an explicit `false` is the kill switch everywhere.
 */
export const APP_CONFIG = 'appConfig';
export const FLAGS_DOCUMENT = 'flags';

export const FEATURE_FLAGS = [
  // ---- documents V2 (documents ADR-0006, ADR-0007) ----
  'documentShareLinks',
  'documentOfflineCopies',
  // ---- calendar V2 (calendar ADR-0005, ADR-0006) ----
  'snapSchoolLetter',
  'mentalLoadView',
  // ---- snap a shopping list onto the grocery list (list-scan ADR-0001) ----
  'snapShoppingList',
  // ---- two homes (household ADR-0004) ----
  'coParenting',
  // ---- nanny hub V2 (nanny-hub ADR-0004 to ADR-0007) ----
  'nannyPhotoUpdates',
  'nannyPickups',
  'nannyShiftOnly',
  'nannyOffline',
  // ---- referrals: give a month, get a month (subscriptions ADR-0002) ----
  'referralRewards',
  'premiumVouchers',
  // lunch-box V2 (lunch-box ADR-0005 to ADR-0007) — client-side switches; the
  // rules hold a kid to approved options and budget writes to premium
  // whatever they say.
  'lunchPantry',
  'lunchBudget',
  'lunchKidPicks',
  // ---- home care V2 (home-care ADR-0004 to ADR-0006) ----
  'homeCareRoutines',
  'homeCareStock',
  'homeCareHelperLanguage',
  // ---- a helper clocks in and out (home-care ADR-0007) ----
  'homeCareShifts',
  // ---- plan my week from the store with AI (lunch-box ADR-0012) ----
  'planMyWeek',
  // ---- add to Checkers: product matches and a member's own cart (the Checkers build contract) ----
  'addToCheckers',
  // Read by the app from 0.9.0 (15) to decide whether Checkers is offered at
  // all (shops ADR-0002). The Functions go on reading `addToCheckers`, so the
  // builds testers already have keep working.
  'checkersShop',
  // ---- lunch box at Pick n Pay: catalogue, a member's own link and cart (add-to-pnp ADR-0001) ----
  'addToPnp',
  // As `checkersShop`, for Pick n Pay (shops ADR-0003).
  'pnpShop',
  // ---- add to Woolworths Dash: a member's own link and cart ----
  'addToWoolworths',
  // As `checkersShop`, for Woolworths.
  'woolworthsShop',
  // ---- photo frames: a wall frame showing the household's day (photo-frames ADR-0001) ----
  'photoFrames',
  // ---- NestPrep in Claude and ChatGPT (assistants ADR-0001) ----
  'assistants',
  // ---- a household's own recipes, typed, read from a page or a photo (recipes ADR-0007, ADR-0008) ----
  'householdRecipes',
  // ---- avatars: Nestlings, the Wardrobe and moments (avatars ADR-0001 to ADR-0004), then made ones ----
  'avatars',
  'avatarCreations',
  // ---- kid routines: morning, afternoon and bedtime checklists that earn stars (kid-routines ADR-0001) ----
  'kidRoutines',
  // ---- a new household starts with a few examples (household ADR-0010) ----
  'starterContent',
  // ---- Perch: a child's own bedside tablet (NestPrep-Perch ADR-0003) ----
  'perch',
] as const;
export type FeatureFlag = (typeof FEATURE_FLAGS)[number];

/**
 * Lists, per flag, the households a flag left unset is on for anyway: a demo or a
 * tester ahead of everyone (kid-devices ADR-0003). An explicit `false` still wins.
 */
export const ON_FOR_HOUSEHOLDS = 'onForHouseholds';

/** Whether [flag] is on, given the stored document (or none), where this runs and for which household. */
export function flagIsOn(
  stored: Readonly<Record<string, unknown>> | undefined,
  flag: FeatureFlag,
  isEmulator: boolean,
  householdId?: string,
): boolean {
  const value = stored?.[flag];
  if (typeof value === 'boolean') return value;
  if (householdId !== undefined && isListedFor(stored, flag, householdId)) return true;
  return isEmulator;
}

function isListedFor(
  stored: Readonly<Record<string, unknown>> | undefined,
  flag: FeatureFlag,
  householdId: string,
): boolean {
  const lists = stored?.[ON_FOR_HOUSEHOLDS];
  if (typeof lists !== 'object' || lists === null) return false;
  const listed: unknown = (lists as Record<string, unknown>)[flag];
  return Array.isArray(listed) && listed.includes(householdId);
}

export function runsInEmulator(): boolean {
  return process.env['FUNCTIONS_EMULATOR'] === 'true';
}

export async function readFlag(
  store: Firestore,
  flag: FeatureFlag,
  householdId?: string,
): Promise<boolean> {
  const snapshot = await store.collection(APP_CONFIG).doc(FLAGS_DOCUMENT).get();
  return flagIsOn(snapshot.data(), flag, runsInEmulator(), householdId);
}

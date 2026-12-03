import { z } from 'zod';

import type { AssistantPrincipal } from '../../../principal';

import { exclusionFor, hasAnyAllergy } from '../../../../plan_week/child_exclusion';
import {
  isAllergen,
  mentions,
  type Allergen,
  type ChildFoodRules,
} from '../../../../plan_week/food_safety';
import { allergenCodesOf } from './lunch_documents';

/**
 * Why one library item may not go in one child's box (lunch-box ADR-0001,
 * ADR-0012; assistants ADR-0007): an allergen code it carries or its name
 * names that the child must avoid — nuts included when an allergy, their diet
 * or a nut-free school rules nuts out — a free-text allergy its name names,
 * or allergens nobody recorded, for a child with any allergy at all.
 *
 * The Admin SDK skips `lunchAvoidFor`, so this is the rules' check made
 * again, and stricter: it also reads the item's words, as planning a week
 * does (`exclusionFor`).
 */
export type LunchConflict =
  | { readonly reason: 'allergen'; readonly allergen: Allergen }
  | { readonly reason: 'other_allergy'; readonly allergen: null }
  | { readonly reason: 'allergens_unknown'; readonly allergen: null };

export interface LunchCandidate {
  readonly name: string;
  readonly allergens?: unknown;
}

export function lunchConflictFor(
  rules: ChildFoodRules,
  candidate: LunchCandidate,
): LunchConflict | null {
  const { codes, known } = allergenCodesOf(candidate.allergens);
  const exclusion = exclusionFor(rules, candidate.name, codes.filter(isAllergen));
  if (exclusion?.reason === 'allergy') {
    return exclusion.allergen === null
      ? { reason: 'other_allergy', allergen: null }
      : { reason: 'allergen', allergen: exclusion.allergen };
  }
  if (!known && hasAnyAllergy(rules)) return { reason: 'allergens_unknown', allergen: null };
  return null;
}

/** Whether the child has said they do not like it: named, never refused (the app's `DislikeConcern`). */
export function isDislikedBy(rules: ChildFoodRules, name: string): boolean {
  return rules.dislikes.some((dislike) => mentions(name, dislike));
}

/** What a read says about one thing for one child: never their allergy list, only the item's conflict. */
export const safetyFields = {
  safe_for_child: z.boolean(),
  unsafe_reason: z.enum(['allergen', 'other_allergy', 'allergens_unknown']).nullable(),
  unsafe_allergen: z.string().nullable(),
};

/**
 * Whether a connection may be told why a thing is unsafe: which allergen, or
 * that the child has an allergy at all, is for one given `allergies:read`.
 */
export function showsWhyUnsafe(principal: AssistantPrincipal): boolean {
  return principal.scopes.includes('allergies:read');
}

/**
 * The first conflict any of [candidates] has — a box's copy and the library
 * item as it is now; without [showsWhy], only that there is one.
 */
export function childVerdict(
  rules: ChildFoodRules,
  candidates: readonly (LunchCandidate | undefined)[],
  showsWhy: boolean,
): {
  safe_for_child: boolean;
  unsafe_reason: LunchConflict['reason'] | null;
  unsafe_allergen: string | null;
} {
  for (const candidate of candidates) {
    if (candidate === undefined) continue;
    const conflict = lunchConflictFor(rules, candidate);
    if (conflict !== null) {
      return {
        safe_for_child: false,
        unsafe_reason: showsWhy ? conflict.reason : null,
        unsafe_allergen: showsWhy ? conflict.allergen : null,
      };
    }
  }
  return { safe_for_child: true, unsafe_reason: null, unsafe_allergen: null };
}

const ALLERGEN_WORDS: Readonly<Record<Allergen, string>> = {
  peanut: 'peanut',
  treeNut: 'tree nuts',
  milk: 'milk',
  egg: 'egg',
  wheat: 'wheat',
  soy: 'soy',
  fish: 'fish',
  shellfish: 'shellfish',
  sesame: 'sesame',
};

/**
 * The refusal in words for the member: which item, and the allergen — never
 * the rest of the child's allergy list, their free-text allergies or why
 * nuts are ruled out.
 */
export function conflictSentence(
  itemName: string,
  childName: string,
  conflict: LunchConflict,
  showsWhy: boolean,
): string {
  const child = childName === '' ? 'this child' : childName;
  if (!showsWhy) {
    return `"${itemName}" is not safe for ${child}'s lunch box. Choose another item, or check it in the NestPrep app.`;
  }
  switch (conflict.reason) {
    case 'allergen':
      return `"${itemName}" may contain ${ALLERGEN_WORDS[conflict.allergen]}, which must stay out of ${child}'s lunch box.`;
    case 'other_allergy':
      return `"${itemName}" matches one of ${child}'s allergies.`;
    case 'allergens_unknown':
      return `NestPrep cannot tell which allergens "${itemName}" contains, and ${child} has food allergies or a nut-free rule. Check the item in the NestPrep app first.`;
  }
}

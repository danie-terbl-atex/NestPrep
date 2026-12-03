import { describe, expect, it } from 'vitest';

import {
  allergenCodesOf,
  lunchWeekOf,
  storedLunchItem,
} from '../../../src/assistants/mcp/tools/lunch/lunch_documents';
import {
  childVerdict,
  conflictSentence,
  isDislikedBy,
  lunchConflictFor,
} from '../../../src/assistants/mcp/tools/lunch/lunch_safety';
import { AssistantRefusal } from '../../../src/assistants/principal';
import { ALLERGENS, type ChildFoodRules } from '../../../src/plan_week/food_safety';
import { childFoodRules } from '../../../src/plan_week/week_reads';
import { storedProfile } from '../../../src/plan_week/week_documents';

/**
 * The lunch tools' copy of the rules' `lunchAvoidFor` (assistants ADR-0007,
 * lunch-box ADR-0001): every allergen, a nut allergy ruling out both nuts, a
 * nutFree diet, a nut-free school, a free-text allergy, allergens nobody
 * recorded — and what is only a dislike.
 */

function rulesFor(
  profile: Record<string, unknown>,
  nutFreeSchools: readonly string[] = [],
): ChildFoodRules {
  return childFoodRules(
    storedProfile.parse({ isChild: true, ...profile }),
    new Set(nutFreeSchools),
  );
}

const plain = (name: string, allergens: unknown): { name: string; allergens: unknown } => ({
  name,
  allergens,
});

describe('an allergen code the item carries', () => {
  for (const allergen of ALLERGENS) {
    it(`${allergen}: refused for a child allergic to it, naming it`, () => {
      const rules = rulesFor({ allergies: { [allergen]: { severity: 'severe' } } });
      expect(lunchConflictFor(rules, plain('Lunch thing', [allergen]))).toEqual({
        reason: 'allergen',
        allergen,
      });
    });
  }

  it('allowed for a child without that allergy', () => {
    const rules = rulesFor({ allergies: { egg: {} } });
    expect(lunchConflictFor(rules, plain('Lunch thing', ['milk']))).toBeNull();
  });

  it('allowed for a child with no food rules at all', () => {
    expect(lunchConflictFor(rulesFor({}), plain('Lunch thing', ['peanut', 'milk']))).toBeNull();
  });
});

describe('nuts ruled out', () => {
  it('a peanut allergy rules tree nuts out too', () => {
    const rules = rulesFor({ allergies: { peanut: {} } });
    expect(lunchConflictFor(rules, plain('Trail mix', ['treeNut']))).toEqual({
      reason: 'allergen',
      allergen: 'treeNut',
    });
  });

  it('a tree nut allergy rules peanuts out too', () => {
    const rules = rulesFor({ allergies: { treeNut: {} } });
    expect(lunchConflictFor(rules, plain('Snack bar', ['peanut']))).toEqual({
      reason: 'allergen',
      allergen: 'peanut',
    });
  });

  it('a nutFree diet rules both out without any allergy', () => {
    const rules = rulesFor({ diet: ['nutFree'] });
    expect(lunchConflictFor(rules, plain('Snack bar', ['peanut']))?.allergen).toBe('peanut');
    expect(lunchConflictFor(rules, plain('Snack bar', ['treeNut']))?.allergen).toBe('treeNut');
    expect(lunchConflictFor(rules, plain('Yoghurt', ['milk']))).toBeNull();
  });

  it('a nut-free school rules both out', () => {
    const rules = rulesFor({ schoolId: 'school-1' }, ['school-1']);
    expect(lunchConflictFor(rules, plain('Snack bar', ['peanut']))?.allergen).toBe('peanut');
    expect(lunchConflictFor(rules, plain('Snack bar', ['treeNut']))?.allergen).toBe('treeNut');
  });

  it('a school that is not nut-free does not', () => {
    const rules = rulesFor({ schoolId: 'school-2' }, ['school-1']);
    expect(lunchConflictFor(rules, plain('Snack bar', ['peanut']))).toBeNull();
  });

  it('another diet does not rule nuts out', () => {
    const rules = rulesFor({ diet: ['vegetarian'] });
    expect(lunchConflictFor(rules, plain('Snack bar', ['peanut']))).toBeNull();
  });
});

describe('words in the name', () => {
  it('an allergen the name names counts though the codes miss it', () => {
    const rules = rulesFor({ allergies: { peanut: {} } });
    expect(lunchConflictFor(rules, plain('Peanut butter sandwich', []))).toEqual({
      reason: 'allergen',
      allergen: 'peanut',
    });
  });

  it('a free-text allergy the name names is refused without saying which', () => {
    const rules = rulesFor({ otherAllergies: { a: { name: 'kiwi' } } });
    expect(lunchConflictFor(rules, plain('Kiwi slices', []))).toEqual({
      reason: 'other_allergy',
      allergen: null,
    });
  });
});

describe('allergens nobody recorded', () => {
  const allergic = rulesFor({ allergies: { egg: {} } });

  for (const [label, allergens] of [
    ['missing', undefined],
    ['not a list', 'peanut'],
    ['holding a code this server does not know', ['mustard']],
    ['holding something that is not a code', [3]],
  ] as const) {
    it(`${label}: refused for a child with any allergy`, () => {
      expect(lunchConflictFor(allergic, plain('Mystery bar', allergens))).toEqual({
        reason: 'allergens_unknown',
        allergen: null,
      });
    });
  }

  it('refused for a child whose only rule is a nut-free school', () => {
    const rules = rulesFor({ schoolId: 's' }, ['s']);
    expect(lunchConflictFor(rules, plain('Mystery bar', undefined))?.reason).toBe(
      'allergens_unknown',
    );
  });

  it('refused for a child with only a free-text allergy', () => {
    const rules = rulesFor({ otherAllergies: { a: { name: 'kiwi' } } });
    expect(lunchConflictFor(rules, plain('Mystery bar', undefined))?.reason).toBe(
      'allergens_unknown',
    );
  });

  it('a stored item with no allergens key still reads, as unknown, so it is refused rather than lost', () => {
    const item = storedLunchItem.parse({ name: 'Mystery bar', slot: 'treat' });
    expect(lunchConflictFor(allergic, item)?.reason).toBe('allergens_unknown');
  });

  it('allowed for a child with no allergy and no nut rule', () => {
    expect(lunchConflictFor(rulesFor({}), plain('Mystery bar', undefined))).toBeNull();
  });

  it('an empty list is known: nothing in it', () => {
    expect(lunchConflictFor(allergic, plain('Apple', []))).toBeNull();
    expect(allergenCodesOf([])).toEqual({ codes: [], known: true });
  });
});

describe('dislikes are named, never refused', () => {
  const rules = rulesFor({ dislikes: ['tomatoes'] });

  it('no conflict', () => {
    expect(lunchConflictFor(rules, plain('Cherry tomato pot', []))).toBeNull();
  });

  it('but flagged', () => {
    expect(isDislikedBy(rules, 'Cherry tomato pot')).toBe(true);
    expect(isDislikedBy(rules, 'Apple')).toBe(false);
  });
});

describe('what a read or a refusal says', () => {
  it('the first conflict of a box copy or the library item now', () => {
    const rules = rulesFor({ allergies: { milk: {} } });
    expect(childVerdict(rules, [plain('Wrap', []), plain('Wrap', ['milk'])], true)).toEqual({
      safe_for_child: false,
      unsafe_reason: 'allergen',
      unsafe_allergen: 'milk',
    });
    expect(childVerdict(rules, [plain('Apple', []), undefined], true)).toEqual({
      safe_for_child: true,
      unsafe_reason: null,
      unsafe_allergen: null,
    });
    expect(childVerdict(rules, [plain('Wrap', ['milk'])], false)).toEqual({
      safe_for_child: false,
      unsafe_reason: null,
      unsafe_allergen: null,
    });
  });

  it('names the item and the allergen, never the rest of the allergy list or the free text', () => {
    const sentence = conflictSentence(
      'PB sandwich',
      'Emma',
      { reason: 'allergen', allergen: 'peanut' },
      true,
    );
    expect(sentence).toBe(
      '"PB sandwich" may contain peanut, which must stay out of Emma\'s lunch box.',
    );
    const other = conflictSentence(
      'Kiwi slices',
      'Emma',
      { reason: 'other_allergy', allergen: null },
      true,
    );
    expect(other).not.toMatch(/kiwi\b(?! slices)/i);
    expect(
      conflictSentence('Bar', '', { reason: 'allergens_unknown', allergen: null }, true),
    ).toMatch(/this child/);
  });

  it('without allergies, names the item and nothing of why', () => {
    expect(
      conflictSentence('PB sandwich', 'Emma', { reason: 'allergen', allergen: 'peanut' }, false),
    ).toBe(
      '"PB sandwich" is not safe for Emma\'s lunch box. Choose another item, or check it in the NestPrep app.',
    );
  });
});

describe('the week a call names', () => {
  it('an ISO week, a day in it, or this week', () => {
    expect(lunchWeekOf('2026-W49', '2026-10-29')).toEqual({
      key: '2026-W49',
      monday: '2026-11-30',
    });
    expect(lunchWeekOf('2026-12-03', '2026-10-29')).toEqual({
      key: '2026-W49',
      monday: '2026-11-30',
    });
    expect(lunchWeekOf(undefined, '2026-10-29')).toEqual({ key: '2026-W44', monday: '2026-10-26' });
    expect(lunchWeekOf('2027-01-01', '2026-10-29')).toEqual({
      key: '2026-W53',
      monday: '2026-12-28',
    });
  });

  it('refuses a week or a day that does not exist', () => {
    for (const text of ['2026-W60', '2026-W00', '2026-02-30']) {
      expect(() => lunchWeekOf(text, '2026-10-29')).toThrow(AssistantRefusal);
    }
  });
});

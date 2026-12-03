import { describe, expect, it } from 'vitest';

import {
  grocerySourceOf,
  toToolListItem,
  type StoredGroceryItem,
} from '../../../src/assistants/mcp/grocery_documents';
import { RUNNING_LOW } from '../../../src/home_care/add_low_stock_to_groceries';
import { readRepo } from './home_care_sources';

/**
 * Where a planned grocery item came from, read off the sentence the app
 * stored (assistants ADR-0007; groceries ADR-0002, ADR-0004), and the three
 * fields `get_grocery_list` adds to the v1 item — never anything about the
 * shop product beyond whether one was picked.
 */

const planned = (sourceNote: string | null): StoredGroceryItem => ({
  name: 'Bread',
  addedBy: 'm-sam',
  sourceKey: 'bread',
  sourceNote,
});

describe('grocerySourceOf', () => {
  it('is null for an item somebody typed or made their own', () => {
    expect(grocerySourceOf('a', { name: 'Milk', addedBy: 'm-sam', sourceKey: null })).toBeNull();
  });

  it('lunch when only lunch boxes asked for it, however the children are named', () => {
    for (const note of [
      'For 5 lunches',
      'For 1 lunch',
      'For Emma’s lunch',
      'For 3 of Emma’s lunches',
      'For 4 lunches (Emma, Mia)',
      'For 5 lunches + 2 lunches (Emma, Mia)',
    ]) {
      expect(grocerySourceOf('a', planned(note)), note).toBe('lunch');
    }
  });

  it('plan when a meal asked for it, alone or with lunches or running low', () => {
    for (const note of [
      'For Tuesday dinner',
      'For Monday lunch + Friday dinner',
      'For 5 lunches + Tuesday dinner',
      'For Monday breakfast + 4 more meals',
      'For 5 lunches + Tuesday dinner · Running low',
    ]) {
      expect(grocerySourceOf('a', planned(note)), note).toBe('plan');
    }
    expect(grocerySourceOf('a', planned(null))).toBe('plan');
  });

  it("pantry when only home care's stock tracker put it there", () => {
    expect(grocerySourceOf('x', planned(RUNNING_LOW))).toBe('pantry');
    expect(grocerySourceOf('homeCare-p1', planned(null))).toBe('pantry');
  });

  it("the stock tracker's words are the app's", () => {
    expect(readRepo('app/lib/shared/copy/home_care_stock_copy.dart')).toContain(
      `runningOut = '${RUNNING_LOW}'`,
    );
  });
});

describe('toToolListItem', () => {
  it('adds the note, the source and whether a product was picked, and nothing of the product', () => {
    const item = toToolListItem(
      'homeCare-p1',
      {
        ...planned(RUNNING_LOW),
        productMatch: { retailer: 'checkers', productId: 'x', priceCents: 3499 },
      },
      true,
    );
    expect(item).toMatchObject({
      source_note: RUNNING_LOW,
      source: 'pantry',
      has_product_match: true,
    });
    expect(JSON.stringify(item)).not.toMatch(/checkers|3499|productId/);
  });

  it('a typed item has no note or source, and no product until one is picked', () => {
    expect(
      toToolListItem(
        'a',
        { name: 'Milk', addedBy: 'm-sam', sourceKey: null, sourceNote: 'stale' },
        true,
      ),
    ).toMatchObject({ source_note: null, source: null, has_product_match: false });
  });

  it('says nothing of the stock tracker to a connection not given home care', () => {
    expect(toToolListItem('homeCare-p1', planned(RUNNING_LOW), false)).toMatchObject({
      source_note: null,
      source: null,
    });
    expect(
      toToolListItem('a', planned(`For Tuesday dinner · ${RUNNING_LOW}`), false),
    ).toMatchObject({ source_note: null, source: 'plan' });
    expect(toToolListItem('a', planned('For 5 lunches'), false)).toMatchObject({
      source_note: 'For 5 lunches',
      source: 'lunch',
    });
  });
});

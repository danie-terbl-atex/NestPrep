import type { MealLine } from '../../../../recipes/recipe_meal_lines';

/**
 * How much of a recipe line goes on the grocery list, in the words the app
 * writes there (groceries ADR-0003; `GroceryQuantity.sum` and
 * `GroceryPlanCopy.quantity` for a single amount): metric rounded up the way a
 * shop sells it, whole packs, tins, loaves, bunches and bottles rounded up, a
 * plain count as "×3", and nothing for a spoon or a cup, which no shop sells.
 */

const EPSILON = 1e-9;

const METRIC: Readonly<Record<string, { base: number; small: string; large: string }>> = {
  g: { base: 1, small: 'g', large: 'kg' },
  kg: { base: 1000, small: 'g', large: 'kg' },
  ml: { base: 1, small: 'ml', large: 'l' },
  l: { base: 1000, small: 'ml', large: 'l' },
};

const WHOLE: Readonly<Record<string, readonly [string, string]>> = {
  pack: ['pack', 'packs'],
  tin: ['tin', 'tins'],
  loaf: ['loaf', 'loaves'],
  bunch: ['bunch', 'bunches'],
  bottle: ['bottle', 'bottles'],
};

const KITCHEN = new Set(['tsp', 'tbsp', 'cup']);

export function groceryQuantityOf(line: MealLine): string | null {
  const { amount, unit } = line;
  if (amount === null || amount <= 0) return null;
  if (unit === null) return `×${numberText(wholeUp(amount))}`;
  if (KITCHEN.has(unit)) return null;
  const metric = METRIC[unit];
  if (metric !== undefined) return metricText(amount * metric.base, metric.small, metric.large);
  const words = WHOLE[unit];
  if (words === undefined) return null;
  const count = wholeUp(amount);
  return count === 1 ? `1 ${words[0]}` : `${numberText(count)} ${words[1]}`;
}

function metricText(base: number, small: string, large: string): string {
  if (base < 100) return `${numberText(upTo(base, 10))} ${small}`;
  const smallStep = upTo(base, 50);
  if (smallStep < 1000) return `${numberText(smallStep)} ${small}`;
  return `${numberText(Math.round(upTo(base / 1000, 0.1) * 10) / 10)} ${large}`;
}

function wholeUp(value: number): number {
  return Math.max(1, Math.ceil(value - EPSILON));
}

function upTo(value: number, step: number): number {
  return Math.ceil(value / step - EPSILON) * step;
}

function numberText(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
}

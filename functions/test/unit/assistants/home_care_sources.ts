import { readFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Readers for the other two languages a home-care or nanny-hub document is
 * written in (assistants ADR-0005, ADR-0007): the generated Dart converters
 * and the rules partials, read as text so a contract test fails the day
 * either drifts from the keys a tool writes.
 */

const REPO = join(__dirname, '..', '..', '..', '..');

export function readRepo(path: string): string {
  return readFileSync(join(REPO, path), 'utf8');
}

/** The keys a generated `_$<Type>ToJson` writes. */
export function dartToJsonKeys(path: string, type: string): string[] {
  const body = new RegExp(`_\\$${type}ToJson\\([^)]*\\)\\s*=>([\\s\\S]*?)};`).exec(readRepo(path));
  if (body?.[1] === undefined) throw new Error(`could not find _$${type}ToJson in ${path}`);
  return [...body[1].matchAll(/'([^']+)':/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

/** The keys a generated `_$<Type>FromJson` reads. */
export function dartFromJsonKeys(path: string, type: string): string[] {
  const body = new RegExp(`_\\$${type}FromJson\\([\\s\\S]*?\\n\\s*\\);`).exec(readRepo(path));
  if (body?.[0] === undefined) throw new Error(`could not find _$${type}FromJson in ${path}`);
  return [...new Set([...body[0].matchAll(/json\['([^']+)'\]/g)].map((match) => match[1] ?? ''))];
}

/** The list a rules partial hands `hasOnly(…)` or `onlyChanged(…)` first after [anchor]. */
export function rulesList(path: string, anchor: string, call: 'hasOnly' | 'onlyChanged'): string[] {
  const source = readRepo(path);
  const from = source.indexOf(anchor);
  if (from < 0) throw new Error(`no ${anchor} in ${path}`);
  const list = new RegExp(`${call}\\(\\s*\\[([^\\]]*)\\]`).exec(source.slice(from));
  if (list?.[1] === undefined) throw new Error(`no ${call} after ${anchor} in ${path}`);
  return [...list[1].matchAll(/'([^']+)'/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

/** The quoted values of the first `in [ … ]` after [anchor]. */
export function rulesEnum(path: string, anchor: string): string[] {
  const source = readRepo(path);
  const from = source.indexOf(anchor);
  if (from < 0) throw new Error(`no ${anchor} in ${path}`);
  const list = /\bin\s*\[([^\]]*)\]/.exec(source.slice(from));
  if (list?.[1] === undefined) throw new Error(`no "in [" after ${anchor} in ${path}`);
  return [...list[1].matchAll(/'([^']+)'/g)].flatMap((match) =>
    match[1] === undefined ? [] : [match[1]],
  );
}

/** The values of a Dart enum, in order. */
export function dartEnum(path: string, name: string): string[] {
  const body = new RegExp(`enum ${name} \\{([^;}]*)[;}]`).exec(readRepo(path));
  if (body?.[1] === undefined) throw new Error(`could not find enum ${name} in ${path}`);
  return body[1]
    .split(',')
    .map((value) => value.replace(/\/\/\/.*$/gm, '').trim())
    .filter((value) => value !== '');
}

import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  CHECKLIST_ITEM_LIMIT,
  CHECKLIST_KEYS,
  MOMENTS,
  storedChildCard,
  storedGuideSpot,
  storedPickupName,
  storedSummary,
} from '../../../src/assistants/mcp/tools/nanny/nanny_documents';
import { dartEnum, dartToJsonKeys, readRepo, rulesEnum, rulesList } from './home_care_sources';

/**
 * The nanny hub is reached through an allow-list (assistants ADR-0007;
 * nanny-hub ADR-0001 to ADR-0006). The one document an assistant writes, a
 * moment's checklist, is held to the Dart converter and the rules; and the
 * tools' source is held to never naming what is off limits — contacts, the
 * home sheet, a shift's entries, photo updates, passes, house codes — nor a
 * pickup person's details or a summary's moments.
 */

const NANNY_MODEL = 'app/lib/features/nanny_hub/model';
const NANNY_RULES = 'rules/firestore/household/nanny_hub.rules';
const NANNY_TOOLS_DIR = join(__dirname, '..', '..', '..', 'src/assistants/mcp/tools/nanny');

describe("a moment's checklist", () => {
  it('is written with every key ShiftChecklist.toJson writes and the rules allow', () => {
    expect(
      dartToJsonKeys(`${NANNY_MODEL}/shift_checklist.g.dart`, 'ShiftChecklist').sort(),
    ).toEqual([...CHECKLIST_KEYS].sort());
    expect(rulesList(NANNY_RULES, 'match /nannyChecklists/{moment}', 'hasOnly').sort()).toEqual(
      [...CHECKLIST_KEYS].sort(),
    );
  });

  it("holds items as ChecklistItem.toJson does, no more than the rules' twenty", () => {
    expect(dartToJsonKeys(`${NANNY_MODEL}/checklist_item.g.dart`, 'ChecklistItem').sort()).toEqual([
      'id',
      'text',
    ]);
    expect(readRepo(NANNY_RULES)).toContain(
      `request.resource.data.items.size() <= ${String(CHECKLIST_ITEM_LIMIT)}`,
    );
  });

  it("is one of the app's five moments, which the rules name too", () => {
    expect(dartEnum(`${NANNY_MODEL}/shift_moment.dart`, 'ShiftMoment')).toEqual([...MOMENTS]);
    expect(rulesEnum(NANNY_RULES, 'moment in')).toEqual([...MOMENTS]);
  });
});

describe('what the nanny tools never read', () => {
  const sources = readdirSync(NANNY_TOOLS_DIR)
    .filter((name) => name.endsWith('.ts'))
    .map((name) => ({ name, text: readFileSync(join(NANNY_TOOLS_DIR, name), 'utf8') }));

  it('finds the tools it is checking', () => {
    expect(sources.map((source) => source.name)).toContain('nanny_documents.ts');
  });

  for (const forbidden of [
    'nannyContacts',
    'nannyHome',
    'ENTRIES',
    'entriesOf',
    'photoUpdates',
    'nannyShiftPasses',
    'nannySecrets',
    'idNote',
    'phone',
    'relationship',
    'photoId',
    'closingNote',
    'moments:',
  ]) {
    it(`no nanny tool names ${forbidden}`, () => {
      for (const source of sources) expect(source.text, source.name).not.toContain(forbidden);
    });
  }

  it('a pickup person is read for their name and nothing else', () => {
    expect(
      storedPickupName.parse({
        name: 'Gogo Dlamini',
        relationship: 'Granny',
        idNote: 'ID 1234',
        phone: '+27 82 000 0000',
        photoId: 'abcdefgh1234',
        childIds: ['m-emma'],
      }),
    ).toEqual({ name: 'Gogo Dlamini' });
  });

  it("a summary keeps its counts and progress, never its moments or the carer's closing note", () => {
    const summary = storedSummary.parse({
      counts: { meal: 2, incident: 1 },
      entryCount: 3,
      checklist: { ticked: 4, total: 6 },
      moments: [{ kind: 'incident', note: 'Fell off the swing' }],
      closingNote: 'All good',
    });
    expect(Object.keys(summary).sort()).toEqual(['checklist', 'counts', 'entryCount']);
  });

  it('a child card and a guide spot are read without their photos', () => {
    expect(storedChildCard.parse({ photoId: 'abcdefgh1234' })).not.toHaveProperty('photoId');
    expect(storedGuideSpot.parse({ title: 'Nappies', photoId: 'abcdefgh1234' })).toEqual({
      title: 'Nappies',
      note: null,
    });
  });
});

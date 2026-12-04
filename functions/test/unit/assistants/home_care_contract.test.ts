import { describe, expect, it } from 'vitest';

import {
  PLACEHOLDER_HEIGHT,
  PLACEHOLDER_JPEG,
  PLACEHOLDER_WIDTH,
  placeholderBeforePhoto,
} from '../../../src/assistants/mcp/tools/home_care/before_photo';
import {
  JOB_APPROVE_KEYS,
  JOB_CREATE_KEYS,
  JOB_DETAIL_KEYS,
  JOB_EVENT_KEYS,
  JOB_SEND_BACK_KEYS,
  JOB_STATUSES,
  PRODUCT_STOCK_KEYS,
  ROOM_CREATE_KEYS,
  ROOM_EDITABLE_KEYS,
  ROOM_KINDS,
  ROOM_LIMIT,
  ROOM_NAME_LIMIT,
  ROUTINE_CADENCES,
  ROUTINE_CREATE_KEYS,
  ROUTINE_EDITABLE_KEYS,
  ROUTINE_TICK_KEYS,
} from '../../../src/assistants/mcp/tools/home_care/home_care_documents';
import { STOCK_LEVELS } from '../../../src/home_care/restock_decision';
import {
  dartEnum,
  dartFromJsonKeys,
  dartToJsonKeys,
  readRepo,
  rulesEnum,
  rulesList,
} from './home_care_sources';

/**
 * What a home-care tool writes is read by every app build and judged by the
 * rules (assistants ADR-0005, ADR-0007), so each document kind's keys are
 * held here to the generated Dart converter and to the rules partial: the
 * keys a create writes are the ones `toJson` writes and the rules' create
 * list allows, and the keys an update moves are within the rules' update
 * list. That is what proves the app can still edit what the assistant wrote.
 */

const MODEL = 'app/lib/features/home_care/model';
const JOB_DART = `${MODEL}/cleaning_job.g.dart`;
const EVENT_DART = `${MODEL}/job_event.g.dart`;
const STEP_DART = `${MODEL}/job_step.g.dart`;
const PHOTO_DART = `${MODEL}/job_photo.g.dart`;
const ROUTINE_DART = `${MODEL}/routine/room_routine.g.dart`;
const TICK_DART = `${MODEL}/routine/routine_tick.g.dart`;
const PRODUCT_DART = `${MODEL}/home_care_product.g.dart`;
const ROOM_DART = `${MODEL}/home_care_room.g.dart`;
const HOME_CARE_RULES = 'rules/firestore/household/home_care.rules';
const ROUTINE_RULES = 'rules/firestore/household/home_care_routines.rules';

const sorted = (keys: readonly string[]): string[] => [...keys].sort();

describe('a cleaning job', () => {
  it('is created with every key CleaningJob.toJson writes, and no other', () => {
    expect(sorted(dartToJsonKeys(JOB_DART, 'CleaningJob'))).toEqual(sorted(JOB_CREATE_KEYS));
  });

  it("is created with exactly the rules' create list", () => {
    expect(sorted(rulesList(HOME_CARE_RULES, 'match /homeCareJobs/{jobId}', 'hasOnly'))).toEqual(
      sorted(JOB_CREATE_KEYS),
    );
  });

  it("has its details edited within the rules' homeCareIsDetailsEdit list", () => {
    const allowed = rulesList(HOME_CARE_RULES, 'function homeCareIsDetailsEdit', 'hasOnly');
    expect(sorted(allowed)).toEqual(sorted([...JOB_DETAIL_KEYS, 'updatedAt']));
  });

  it("is approved and sent back with exactly the rules' review lists", () => {
    expect(sorted(rulesList(HOME_CARE_RULES, "(after.status == 'approved'", 'hasOnly'))).toEqual(
      sorted(JOB_APPROVE_KEYS),
    );
    expect(sorted(rulesList(HOME_CARE_RULES, "(after.status == 'sentBack'", 'hasOnly'))).toEqual(
      sorted(JOB_SEND_BACK_KEYS),
    );
  });

  it('logs each status change with the keys JobEvent.toJson writes and the rules allow', () => {
    expect(sorted(dartToJsonKeys(EVENT_DART, 'JobEvent'))).toEqual(sorted(JOB_EVENT_KEYS));
    expect(
      sorted(rulesList(HOME_CARE_RULES, 'match /homeCareJobs/{jobId}/events/', 'hasOnly')),
    ).toEqual(sorted(JOB_EVENT_KEYS));
  });

  it("writes steps as JobStep.toJson does, and only the app's statuses", () => {
    expect(sorted(dartToJsonKeys(STEP_DART, 'JobStep'))).toEqual(['id', 'text']);
    expect(dartEnum(`${MODEL}/job_status.dart`, 'JobStatus')).toEqual([...JOB_STATUSES]);
  });

  it('carries a before photo the app reads and the rules accept, which is the JPEG stored', () => {
    const photo = placeholderBeforePhoto();
    expect(sorted(Object.keys(photo))).toEqual(sorted(dartToJsonKeys(PHOTO_DART, 'JobPhoto')));
    expect(photo.photoId).toBe('before');
    expect(Number.isInteger(photo.width) && photo.width > 0).toBe(true);
    expect(Number.isInteger(photo.height) && photo.height > 0).toBe(true);

    expect(PLACEHOLDER_JPEG.subarray(0, 2)).toEqual(Buffer.from([0xff, 0xd8]));
    const frame = PLACEHOLDER_JPEG.indexOf(Buffer.from([0xff, 0xc0]));
    expect(frame).toBeGreaterThan(0);
    expect(PLACEHOLDER_JPEG.readUInt16BE(frame + 5)).toBe(PLACEHOLDER_HEIGHT);
    expect(PLACEHOLDER_JPEG.readUInt16BE(frame + 7)).toBe(PLACEHOLDER_WIDTH);
    expect(PLACEHOLDER_JPEG.length).toBeLessThan(5 * 1024 * 1024);
  });
});

describe('a room routine', () => {
  it('is created with every key RoomRoutine.toJson writes and the rules allow', () => {
    expect(sorted(dartToJsonKeys(ROUTINE_DART, 'RoomRoutine'))).toEqual(
      sorted(ROUTINE_CREATE_KEYS),
    );
    expect(
      sorted(rulesList(ROUTINE_RULES, 'match /homeCareRoutines/{routineId}', 'hasOnly')),
    ).toEqual(sorted(ROUTINE_CREATE_KEYS));
  });

  it("is changed only within the rules' update list", () => {
    const allowed = rulesList(
      ROUTINE_RULES,
      "allow update: if canEdit(householdId, 'homeCare')",
      'onlyChanged',
    );
    expect(sorted(allowed)).toEqual(sorted(ROUTINE_EDITABLE_KEYS));
  });

  it("has only the app's cadences", () => {
    expect(dartEnum(`${MODEL}/routine/routine_cadence.dart`, 'RoutineCadence')).toEqual([
      ...ROUTINE_CADENCES,
    ]);
    expect(rulesEnum(ROUTINE_RULES, 'routine.cadence')).toEqual([...ROUTINE_CADENCES]);
  });

  it('is ticked with the keys RoutineTick.toJson writes and the rules allow', () => {
    expect(sorted(dartToJsonKeys(TICK_DART, 'RoutineTick'))).toEqual(sorted(ROUTINE_TICK_KEYS));
    expect(
      sorted(rulesList(ROUTINE_RULES, 'match /homeCareRoutineTicks/{tickId}', 'hasOnly')),
    ).toEqual(sorted(ROUTINE_TICK_KEYS));
  });
});

describe("a product's stock", () => {
  it("moves only the rules' stock keys, which the app reads and never writes with the rest", () => {
    expect(sorted(rulesList(HOME_CARE_RULES, '// The stock level', 'onlyChanged'))).toEqual(
      sorted(PRODUCT_STOCK_KEYS),
    );
    const read = dartFromJsonKeys(PRODUCT_DART, 'HomeCareProduct');
    for (const key of PRODUCT_STOCK_KEYS) expect(read).toContain(key);
    for (const key of PRODUCT_STOCK_KEYS) {
      expect(dartToJsonKeys(PRODUCT_DART, 'HomeCareProduct')).not.toContain(key);
    }
  });

  it("is one of the app's and the rules' levels", () => {
    expect(dartEnum(`${MODEL}/stock_level.dart`, 'StockLevel')).toEqual([...STOCK_LEVELS]);
    expect(rulesEnum(HOME_CARE_RULES, 'request.resource.data.stock in')).toEqual([...STOCK_LEVELS]);
  });
});

describe('a room', () => {
  it("is created with every key HomeCareRoom.toJson writes and the rules' create list", () => {
    expect(sorted(dartToJsonKeys(ROOM_DART, 'HomeCareRoom'))).toEqual(sorted(ROOM_CREATE_KEYS));
    expect(sorted(rulesList(HOME_CARE_RULES, 'match /homeCareRooms/{roomId}', 'hasOnly'))).toEqual(
      sorted(ROOM_CREATE_KEYS),
    );
  });

  it("is changed only within the rules' update list", () => {
    expect(
      sorted(rulesList(HOME_CARE_RULES, 'match /homeCareRooms/{roomId}', 'onlyChanged')),
    ).toEqual(sorted(ROOM_EDITABLE_KEYS));
  });

  it("has only the app's and the rules' kinds, and the rules' name length", () => {
    expect(dartEnum(`${MODEL}/room_kind.dart`, 'RoomKind')).toEqual([...ROOM_KINDS]);
    expect(rulesEnum(HOME_CARE_RULES, 'function homeCareIsRoomKind')).toEqual([...ROOM_KINDS]);
    expect(readRepo(HOME_CARE_RULES)).toContain(
      `homeCareIsName(request.resource.data.name, ${String(ROOM_NAME_LIMIT)})`,
    );
  });

  it('is never one more than the app shows', () => {
    expect(readRepo('app/lib/features/home_care/data/home_care_library_repository.dart')).toContain(
      `static const roomLimit = ${String(ROOM_LIMIT)};`,
    );
  });
});

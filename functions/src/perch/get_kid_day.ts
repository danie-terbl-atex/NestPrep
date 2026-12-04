import type { DocumentReference } from 'firebase-admin/firestore';
import { onCall } from 'firebase-functions/v2/https';

import { REWARD_REQUESTS } from '../chore_points/point_refs';
import { readFrameSources } from '../frames/frame_reads';
import type { FramePanels } from '../frames/frame_schemas';
import { parseInput } from '../household/parse_input';
import { db } from '../shared/firestore';
import { type KidDay, assembleKidDay } from './kid_day';
import { type LinkedPerch, readLinkedPerch } from './perch_access';
import { perchCredentialRef, perchRef, secretHash } from './perch_documents';
import {
  PERCH_DAY_PER_CREDENTIAL,
  PERCH_DEVICE_OPTIONS,
  PERCH_REQUEST_READ_LIMIT,
} from './perch_policy';
import { getKidDayInput } from './perch_schemas';

export type GetKidDayResult =
  | { status: 'unlinked' }
  | { status: 'unchanged'; etag: string; refreshAfterSeconds: number }
  | KidDay;

const UNLINKED: GetKidDayResult = { status: 'unlinked' };

const KID_PANELS: FramePanels = {
  calendar: true,
  todos: true,
  meals: true,
  lunch: false,
  addEvents: false,
  share: false,
  people: false,
  helperMemberId: null,
};

export const getKidDay = onCall(PERCH_DEVICE_OPTIONS, async (request): Promise<GetKidDayResult> => {
  const { secret, etag } = parseInput(getKidDayInput, request.data);
  const store = db();
  const linked = await readLinkedPerch(store, secret, PERCH_DAY_PER_CREDENTIAL);
  if (linked === null) return UNLINKED;

  const [sources, waitingRewardIds] = await Promise.all([
    readFrameSources(store, linked.home, KID_PANELS, linked.clock.date, null, linked.householdData),
    waitingRewards(linked.home, linked.memberId),
  ]);
  if (!(sources.kids ?? []).includes(linked.memberId)) {
    await retire(linked, secret);
    return UNLINKED;
  }

  const day = assembleKidDay({
    ...sources,
    memberId: linked.memberId,
    perchName: linked.perch.name,
    sleep: linked.perch.sleep,
    today: linked.clock.date,
    localMinute: linked.clock.minute,
    timeZone: linked.timeZone,
    waitingRewardIds,
  });
  if (etag === day.etag) {
    return { status: 'unchanged', etag: day.etag, refreshAfterSeconds: day.refreshAfterSeconds };
  }
  return day;
});

async function waitingRewards(home: DocumentReference, memberId: string): Promise<string[]> {
  const requests = await home
    .collection(REWARD_REQUESTS)
    .where('memberId', '==', memberId)
    .limit(PERCH_REQUEST_READ_LIMIT)
    .get();
  return requests.docs
    .filter((doc) => doc.get('status') === 'waiting')
    .map((doc) => doc.get('rewardId') as unknown)
    .filter((id): id is string => typeof id === 'string')
    .sort();
}

async function retire(linked: LinkedPerch, secret: string): Promise<void> {
  const store = db();
  const batch = store.batch();
  batch.delete(perchRef(store, linked.home.id, linked.perchId));
  batch.delete(perchCredentialRef(store, secretHash(secret)));
  await batch.commit();
}

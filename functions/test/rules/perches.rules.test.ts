import { deleteDoc, doc, getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { beforeEach, describe, it } from 'vitest';

import {
  HOME,
  HOUSEHOLD,
  KID_DEVICE,
  PEOPLE,
  givenAHouseholdOfEveryRole,
  type Person,
} from './access_fixture';
import {
  asKid,
  asSignedOut,
  asUser,
  assertFails,
  assertSucceeds,
  clearData,
  givenData,
} from './rules_harness';

const PERCH = `${HOME}/perches/bedroom`;

const SLEEP = { windDown: 1140, lightsOut: 1170, wake: 390 };

const FAMILY: Person[] = ['admin', 'parent', 'legacyMember'];
const NOT_FAMILY: Person[] = ['kid', 'carer', 'cleaner', 'viewer', 'legacyHelper'];

beforeEach(async () => {
  await clearData();
  await givenAHouseholdOfEveryRole();
  await givenData(async (db) => {
    await setDoc(doc(db, PERCH), {
      name: 'Bedroom',
      memberId: PEOPLE.kid.member,
      sleep: SLEEP,
      model: 'TOUCH_7',
      linkedBy: PEOPLE.admin.member,
      linkedAt: new Date(),
      lastSeenAt: null,
    });
    await setDoc(doc(db, 'perchPairings/ABC234'), {
      secretHash: 'h',
      status: 'waiting',
      expiresAt: new Date(),
    });
    await setDoc(doc(db, 'perchCredentials/h'), {
      householdId: HOUSEHOLD,
      perchId: 'bedroom',
      memberId: PEOPLE.kid.member,
    });
  });
});

describe('family looks after the household’s Perches', () => {
  for (const person of FAMILY) {
    it(`${person} reads, renames, sets the sleep schedule and deletes one`, async () => {
      const db = await asUser(PEOPLE[person].uid);
      await assertSucceeds(getDoc(doc(db, PERCH)));
      await assertSucceeds(updateDoc(doc(db, PERCH), { name: 'Mia’s room' }));
      await assertSucceeds(updateDoc(doc(db, PERCH), { sleep: { ...SLEEP, wake: 420 } }));
      await assertSucceeds(deleteDoc(doc(db, PERCH)));
    });
  }

  it('refuses a broken schedule, another field, and any create', async () => {
    const db = await asUser(PEOPLE.admin.uid);
    await assertFails(updateDoc(doc(db, PERCH), { sleep: { ...SLEEP, wake: 1440 } }));
    await assertFails(updateDoc(doc(db, PERCH), { sleep: { windDown: 1140, lightsOut: 1170 } }));
    await assertFails(updateDoc(doc(db, PERCH), { memberId: PEOPLE.parent.member }));
    await assertFails(updateDoc(doc(db, PERCH), { name: '' }));
    await assertFails(
      setDoc(doc(db, `${HOME}/perches/new`), { name: 'New', memberId: 'x', sleep: SLEEP }),
    );
  });
});

describe('nobody else touches one', () => {
  for (const person of NOT_FAMILY) {
    it(`${person} cannot read, change or delete one`, async () => {
      const db = await asUser(PEOPLE[person].uid);
      await assertFails(getDoc(doc(db, PERCH)));
      await assertFails(updateDoc(doc(db, PERCH), { name: 'Mine' }));
      await assertFails(deleteDoc(doc(db, PERCH)));
    });
  }

  it('a kid device and a signed-out caller cannot either', async () => {
    const kid = await asKid(KID_DEVICE, { householdId: HOUSEHOLD, memberId: PEOPLE.kid.member });
    await assertFails(getDoc(doc(kid, PERCH)));
    const out = await asSignedOut();
    await assertFails(getDoc(doc(out, PERCH)));
  });
});

describe('pairing codes and credentials are closed to every client', () => {
  it('nobody reads or writes them', async () => {
    const db = await asUser(PEOPLE.admin.uid);
    await assertFails(getDoc(doc(db, 'perchPairings/ABC234')));
    await assertFails(setDoc(doc(db, 'perchPairings/XYZ789'), { secretHash: 'x' }));
    await assertFails(getDoc(doc(db, 'perchCredentials/h')));
    await assertFails(setDoc(doc(db, 'perchCredentials/x'), { householdId: HOUSEHOLD }));
  });
});

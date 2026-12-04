#!/usr/bin/env node
/**
 * Gives Mia of the seeded demo household a day worth showing on a Perch: two
 * chores (one a parent checks), an event, tonight's dinner and two rewards.
 * Emulator only, against a running suite; safe to run again.
 *
 *     node tools/seed-perch.mjs
 */
import { createRequire } from 'node:module';

process.env.FIRESTORE_EMULATOR_HOST ??= '127.0.0.1:8080';
process.env.GCLOUD_PROJECT ??= 'nestprep-643b7';

const require = createRequire(import.meta.url);
const { db } = require('../lib/shared/firestore.js');
const { wallClockOf, weekdayOf, addDays } = require('../lib/calendar_sync/zoned_time.js');

const home = db().doc('households/demo-household');
const today = wallClockOf(new Date(), 'Africa/Johannesburg').date;
const monday = addDays(today, 1 - weekdayOf(today));

const task = (title, picture, points, needsApproval) => ({
  title,
  dueDate: today,
  recurrence: null,
  assigneeIds: ['mia'],
  routineId: null,
  points,
  needsApproval,
  picture,
  createdBy: 'sam',
});

await home
  .collection('tasks')
  .doc('perch-bed')
  .set(task('Make your bed', 'make-bed', 2, false));
await home
  .collection('tasks')
  .doc('perch-toys')
  .set(task('Tidy your toys', 'tidy-toys', 3, true));
await home
  .collection('events')
  .doc('perch-swim')
  .set({
    title: 'Swimming lesson',
    date: today,
    startMinute: 15 * 60 + 30,
    endMinute: 16 * 60 + 15,
    recurrence: null,
    memberIds: ['mia'],
    createdBy: 'sam',
  });
await home
  .collection('meals')
  .doc('perch-pasta')
  .set({ name: 'Spaghetti bolognese', nameKey: 'spaghetti bolognese' });
await home
  .collection('mealPlans')
  .doc(monday)
  .set({ slots: { [`${String(weekdayOf(today))}_dinner`]: 'perch-pasta' } }, { merge: true });
await home
  .collection('rewards')
  .doc('perch-park')
  .set({ title: 'Trip to the park', cost: 10, icon: 'tree' });
await home
  .collection('rewards')
  .doc('perch-movie')
  .set({ title: 'Movie night', cost: 25, icon: 'film' });
console.log(`seeded Mia's Perch day for ${today}`);

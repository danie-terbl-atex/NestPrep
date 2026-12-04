#!/usr/bin/env node
/**
 * Gives Mia of the seeded demo household a day worth showing on a Perch: two
 * chores (one a parent checks), a bedtime routine ready by 20:00, an event today
 * and one tomorrow, tonight's dinner and two rewards.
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
  .collection('events')
  .doc('perch-park')
  .set({
    title: 'Playdate at the park',
    date: addDays(today, 1),
    startMinute: 10 * 60,
    endMinute: 12 * 60,
    recurrence: null,
    memberIds: ['mia'],
    createdBy: 'sam',
  });
const step = (id, title, picture) => ({ id, title, picture, parts: [] });
await home
  .collection('kidRoutines')
  .doc('perch-bedtime')
  .set({
    name: 'Bedtime',
    slot: 'bedtime',
    kidIds: ['mia'],
    firstDate: today,
    recurrence: { frequency: 'weekly', interval: 1, weekdays: [1, 2, 3, 4, 5, 6, 7], until: null },
    finishBy: 20 * 60,
    points: 2,
    steps: [
      step('s1', 'Bath time', 'take-bath'),
      step('s2', 'Pyjamas on', 'put-on-pyjamas'),
      step('s3', 'Brush teeth', 'brush-teeth'),
      step('s4', 'Story time', 'bedtime-story'),
      step('s5', 'Lights off', 'lights-off'),
    ],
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
  .set({ title: 'Trip to the park', cost: 10, icon: 'outing' });
await home
  .collection('rewards')
  .doc('perch-movie')
  .set({ title: 'Movie night', cost: 25, icon: 'movie' });
console.log(`seeded Mia's Perch day for ${today}`);

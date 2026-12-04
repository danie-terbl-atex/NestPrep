/**
 * Each child's picture routines (kid routines ADR-0001): school mornings and
 * weekend mornings, after school and bedtime, the way the frame's Routines tab,
 * a Perch and the app's routine editor show them. A part with `weekdays` only
 * shows on those days.
 */
import { writeAll } from './context.mjs';
import { WHO } from './cast.mjs';

const { mom, dad, lerato, sipho, zoe } = WHO;

const SCHOOL_DAYS = [1, 2, 3, 4, 5];
const WEEKEND = [6, 7];
const EVERY_DAY = [1, 2, 3, 4, 5, 6, 7];

const part = (text, picture = null, weekdays = []) => ({ text, picture, weekdays });
const step = (id, title, picture, parts = [], note = null) => ({ id, title, picture, note, parts });

const ROUTINES = [
  {
    id: 'sipho-school-morning',
    name: 'School morning',
    slot: 'morning',
    kidIds: [sipho],
    weekdays: SCHOOL_DAYS,
    finishBy: '07:20',
    points: 3,
    createdBy: mom,
    steps: [
      step('wake', 'Open the curtains', 'open-curtains'),
      step('bed', 'Make your bed', 'make-bed'),
      step('dress', 'Get dressed', 'get-dressed', [
        part('School uniform', 'school-uniform-ready'),
        part('Jersey', 'take-jersey'),
      ]),
      step('breakfast', 'Eat breakfast', 'eat-breakfast'),
      step('teeth', 'Brush teeth', 'brush-teeth'),
      step('hair', 'Brush hair', 'brush-hair'),
      step('sunscreen', 'Sunscreen on', 'put-on-sunscreen'),
      step('bag', 'Pack school bag', 'pack-school-bag', [
        part('Lunchbox', 'pack-lunchbox'),
        part('Water bottle', 'fill-water-bottle'),
        part('EpiPen in the red pouch'),
        part('Swimming kit', 'swimming-lesson', [3]),
        part('Library book', 'library-book', [5]),
      ]),
      step('shoes', 'Shoes on', 'put-on-shoes'),
    ],
  },
  {
    id: 'sipho-weekend-morning',
    name: 'Weekend morning',
    slot: 'morning',
    kidIds: [sipho],
    weekdays: WEEKEND,
    finishBy: '08:15',
    points: 3,
    createdBy: mom,
    steps: [
      step('wake', 'Open the curtains', 'open-curtains'),
      step('bed', 'Make your bed', 'make-bed'),
      step('pyjamas', 'Pyjamas away', 'pack-away-clothes'),
      step('breakfast', 'Eat breakfast', 'eat-breakfast', [part('Fruit too', 'eat-fruit')]),
      step('teeth', 'Brush teeth', 'brush-teeth'),
      step('face', 'Wash your face', 'wash-face'),
      step('dress', 'Get dressed', 'get-dressed'),
      step('fish', 'Feed Nemo', 'feed-fish', [], 'Just one pinch of food.'),
      step('kit', 'Soccer kit ready', 'sports-kit', [
        part('Shin guards', null, [6]),
        part('Soccer boots', 'put-on-shoes', [6]),
        part('Water bottle', 'fill-water-bottle'),
        part('Sun hat', 'wear-sun-hat'),
      ]),
      step('sunscreen', 'Sunscreen on', 'put-on-sunscreen'),
    ],
  },
  {
    id: 'sipho-after-school',
    name: 'Afternoon',
    slot: 'afternoon',
    kidIds: [sipho],
    weekdays: EVERY_DAY,
    finishBy: '17:00',
    points: 2,
    createdBy: mom,
    steps: [
      step('hands', 'Wash your hands', 'wash-hands'),
      step('lunchbox', 'Empty your lunchbox', 'empty-lunchbox'),
      step('snack', 'Healthy snack', 'healthy-snack'),
      step('reading', 'Reading time', 'reading-time', [part('10 minutes with a grown-up')]),
      step('outside', 'Play outside', 'play-outside'),
      step('toys', 'Pack away your blocks', 'pack-away-blocks'),
    ],
  },
  {
    id: 'sipho-bedtime',
    name: 'Bedtime',
    slot: 'bedtime',
    kidIds: [sipho],
    weekdays: EVERY_DAY,
    finishBy: '19:15',
    points: 3,
    createdBy: dad,
    steps: [
      step('bath', 'Bath time', 'take-bath'),
      step('pyjamas', 'Pyjamas on', 'put-on-pyjamas'),
      step('hamper', 'Clothes in the hamper', 'clothes-in-hamper'),
      step('teeth', 'Brush teeth', 'brush-teeth'),
      step('clothes', 'Lay out tomorrow’s clothes', 'lay-out-clothes', [
        part('School uniform', 'school-uniform-ready', [7, 1, 2, 3, 4]),
      ]),
      step('water', 'Water by the bed', 'bedside-water'),
      step('story', 'Story time', 'bedtime-story'),
      step('teddy', 'Tuck in Teddy', 'tuck-in-teddy'),
      step('lights', 'Lights off', 'lights-off'),
    ],
  },
  {
    id: 'lerato-school-morning',
    name: 'School morning',
    slot: 'morning',
    kidIds: [lerato],
    weekdays: SCHOOL_DAYS,
    finishBy: '07:15',
    points: 3,
    createdBy: mom,
    steps: [
      step('bed', 'Make your bed', 'make-bed'),
      step('dress', 'Get dressed', 'get-dressed', [part('School uniform', 'school-uniform-ready')]),
      step('breakfast', 'Eat breakfast', 'eat-breakfast', [
        part('No glass of milk', 'drink-water'),
      ]),
      step('teeth', 'Brush teeth', 'brush-teeth'),
      step('hair', 'Tie up your hair', 'tie-up-hair'),
      step('bag', 'Pack school bag', 'pack-school-bag', [
        part('Homework diary', 'check-homework-diary'),
        part('Lunchbox', 'pack-lunchbox'),
        part('Piano book', 'piano-practice', [1]),
        part('Netball kit', 'netball-practice', [2, 4]),
        part('R10 for civvies', null, [5]),
      ]),
      step('shoes', 'Shoes on', 'put-on-shoes'),
    ],
  },
  {
    id: 'lerato-weekend-morning',
    name: 'Weekend morning',
    slot: 'morning',
    kidIds: [lerato],
    weekdays: WEEKEND,
    finishBy: '08:30',
    points: 2,
    createdBy: mom,
    steps: [
      step('bed', 'Make your bed', 'make-bed'),
      step('breakfast', 'Eat breakfast', 'eat-breakfast'),
      step('teeth', 'Brush teeth', 'brush-teeth'),
      step('dress', 'Get dressed', 'get-dressed'),
      step('netball', 'Netball bag ready', 'netball-practice', [
        part('Bib and takkies', null, [6]),
        part('Water bottle', 'fill-water-bottle'),
      ]),
      step('room', 'Open your window', 'open-window'),
    ],
  },
  {
    id: 'lerato-after-school',
    name: 'After school',
    slot: 'afternoon',
    kidIds: [lerato],
    weekdays: SCHOOL_DAYS,
    finishBy: '17:30',
    points: 2,
    createdBy: mom,
    steps: [
      step('lunchbox', 'Empty your lunchbox', 'empty-lunchbox'),
      step('snack', 'Healthy snack', 'healthy-snack'),
      step('homework', 'Homework', 'do-homework', [
        part('Spelling list', 'spelling-practice'),
        part('Maths sheet', 'maths-practice', [2, 4]),
      ]),
      step('piano', 'Piano practice', 'piano-practice', [part('15 minutes')]),
      step('diary', 'Sign the diary with a grown-up', 'check-homework-diary'),
    ],
  },
  {
    id: 'lerato-bedtime',
    name: 'Bedtime',
    slot: 'bedtime',
    kidIds: [lerato],
    weekdays: EVERY_DAY,
    finishBy: '20:00',
    points: 2,
    createdBy: dad,
    steps: [
      step('shower', 'Shower', 'take-shower'),
      step('pyjamas', 'Pyjamas on', 'put-on-pyjamas'),
      step('teeth', 'Brush and floss', 'floss-teeth'),
      step('tablet', 'Charge the tablet in the kitchen', 'charge-tablet'),
      step('reading', 'Read for 20 minutes', 'reading-time'),
      step('lights', 'Lights off', 'lights-off'),
    ],
  },
  {
    id: 'zoe-morning',
    name: 'Morning',
    slot: 'morning',
    kidIds: [zoe],
    weekdays: EVERY_DAY,
    finishBy: null,
    points: 1,
    createdBy: mom,
    steps: [
      step('potty', 'Potty time', 'potty-time'),
      step('dress', 'Get dressed with Mama', 'get-dressed'),
      step('breakfast', 'Breakfast', 'eat-breakfast', [part('No kiwi')]),
      step('teeth', 'Brush teeth with a grown-up', 'brush-teeth'),
      step('lotion', 'Lotion on', 'put-on-lotion'),
    ],
  },
  {
    id: 'zoe-bedtime',
    name: 'Bedtime',
    slot: 'bedtime',
    kidIds: [zoe],
    weekdays: EVERY_DAY,
    finishBy: '18:45',
    points: 1,
    createdBy: mom,
    steps: [
      step('bath', 'Bath time', 'take-bath'),
      step('pyjamas', 'Pyjamas on', 'put-on-pyjamas'),
      step('milk', 'Warm milk', 'drink-milk'),
      step('story', 'Story with Ouma', 'bedtime-story'),
      step('teddy', 'Hug Teddy', 'hug-teddy'),
      step('light', 'Night light on', 'night-light'),
    ],
  },
];

const minute = (time) => {
  if (time === null) return null;
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

export async function seedKidRoutines(ctx) {
  const { day, at, col, store } = ctx;
  await writeAll(
    store,
    ROUTINES.map(({ id, weekdays, finishBy, ...routine }) => [
      col('kidRoutines').doc(`demo-${id}`),
      {
        ...routine,
        firstDate: day(-14),
        recurrence: { frequency: 'weekly', interval: 1, weekdays, until: null },
        finishBy: minute(finishBy),
        createdAt: at(day(-14), '20:00'),
      },
    ]),
  );
  return `kid routines: ${String(ROUTINES.length)} for ${String(new Set(ROUTINES.flatMap((r) => r.kidIds)).size)} children`;
}

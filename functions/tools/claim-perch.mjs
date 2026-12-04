#!/usr/bin/env node
/**
 * Claims the code a Perch is showing for a child of the seeded demo household,
 * as the seeded parent, against a running emulator suite. Emulator only: the
 * parent app's Perch section is what does this for real.
 *
 *     node tools/claim-perch.mjs <CODE> [memberId=mia] [name="Mia's Perch"]
 */
const AUTH = process.env.FIREBASE_AUTH_EMULATOR_HOST ?? '127.0.0.1:9099';
const FUNCTIONS = process.env.FUNCTIONS_EMULATOR_HOST ?? '127.0.0.1:5001';
const PROJECT = 'nestprep-643b7';
const REGION = 'africa-south1';

const [code, memberId = 'mia', name = "Mia's Perch"] = process.argv.slice(2);
if (code === undefined) {
  console.error('usage: node tools/claim-perch.mjs <CODE> [memberId] [name]');
  process.exit(2);
}

const signIn = await fetch(
  `http://${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=fake-api-key`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: 'parent@nestprep.test',
      password: 'nestprep',
      returnSecureToken: true,
    }),
  },
);
const { idToken } = await signIn.json();
if (idToken === undefined) throw new Error('could not sign in as the seeded parent');

const response = await fetch(`http://${FUNCTIONS}/${PROJECT}/${REGION}/claimPerchPairing`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
  body: JSON.stringify({ data: { householdId: 'demo-household', code, memberId, name } }),
});
console.log(JSON.stringify(await response.json()));

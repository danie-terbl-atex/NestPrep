import { z } from 'zod';

const id = z.string().trim().min(1).max(64);

const secret = z.string().regex(/^[A-Za-z0-9_-]{32,128}$/);

const code = z
  .string()
  .trim()
  .min(4)
  .max(16)
  .transform((value) => value.toUpperCase());

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const requestId = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/);

export const startPerchPairingInput = z.object({
  secret,
  model: z.string().trim().max(60).nullable().optional(),
});

export const pollPerchPairingInput = z.object({ code, secret });

export const claimPerchPairingInput = z.object({
  householdId: id,
  code,
  memberId: id,
  name: z.string().trim().min(1).max(40),
});

export const unlinkPerchInput = z.object({ secret });

export const getKidDayInput = z.object({ secret, etag: z.string().max(64).nullable().optional() });

export const tickKidItemInput = z.object({
  secret,
  kind: z.enum(['chore', 'routine']),
  id,
  date: isoDate,
  done: z.boolean(),
  step: id.nullable().optional(),
  requestId: requestId.optional(),
});
export type TickKidItemInput = z.infer<typeof tickKidItemInput>;

export const askKidRewardInput = z.object({ secret, rewardId: id, requestId });

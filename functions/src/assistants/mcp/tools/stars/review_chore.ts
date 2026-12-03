import { z } from 'zod';

import { reviewClaim } from '../../../../chore_points/claim_review';
import { requireAccess } from '../../../assistant_access';
import { consumeWriteAllowance, recordActivity, type ActivityTarget } from '../../activity_log';
import type { AssistantTool } from '../../tool';
import { documentId } from '../../validators';
import { asAssistantRefusal } from './star_documents';

const input = z.strictObject({
  claim_id: documentId.describe('The chore waiting for approval, from get_stars.'),
  decision: z
    .enum(['approve', 'send_back'])
    .describe(
      '"approve" pays the stars; "send_back" unticks the chore so the child does it again.',
    ),
});

const output = z.object({
  claim_id: z.string(),
  status: z.enum(['awarded', 'sent_back']),
  member_id: z.string(),
  title: z.string(),
  points: z.number().int(),
  occurrence_date: z.string(),
});

/**
 * `review_chore` (assistants ADR-0007, todos ADR-0003): a parent approves or
 * sends back a chore waiting for them through `reviewClaim`, the same
 * transaction body as the app's `reviewChore`, with the activity line on it.
 * Stars land in that transaction; nothing here writes them itself.
 */
export const reviewChore: AssistantTool<typeof input, typeof output> = {
  name: 'review_chore',
  title: 'Approve or send back a chore',
  description:
    'Settles a NestPrep chore that is waiting for a parent’s approval, as the parent this connection belongs to. Take claim_id from get_stars (waiting_for_approval). "approve" gives the child the chore’s stars at once. "send_back" unticks the chore (its completion is deleted) so the child does it again, and pays nothing — confirm with the member first. Refused when the chore is no longer waiting (already approved, sent back or unticked).',
  scope: 'todos:write',
  annotations: {
    readOnlyHint: false,
    destructiveHint: true,
    idempotentHint: true,
    openWorldHint: false,
  },
  input,
  output,
  run: async (store, principal, args, now) => {
    const access = await requireAccess(store, principal, 'todos:write', now);
    await consumeWriteAllowance(store, principal, now);
    const decision = args.decision === 'approve' ? 'approve' : 'sendBack';
    try {
      return await store.runTransaction(async (transaction) => {
        const reviewed = await reviewClaim(
          transaction,
          store,
          principal.householdId,
          { memberId: access.memberId, timeZone: access.household.timeZone },
          args.claim_id,
          decision,
          now,
        );
        const targets: ActivityTarget[] = [{ kind: 'pointClaim', id: args.claim_id }];
        if (reviewed.status === 'sentBack') {
          targets.push({ kind: 'taskCompletion', id: args.claim_id });
        }
        recordActivity(
          transaction,
          store,
          { principal, memberId: access.memberId },
          'review_chore',
          targets,
          now,
        );
        return {
          claim_id: args.claim_id,
          status: reviewed.status === 'awarded' ? ('awarded' as const) : ('sent_back' as const),
          member_id: reviewed.claim.memberId,
          title: reviewed.claim.title,
          points: reviewed.claim.points,
          occurrence_date: reviewed.claim.occurrenceDate,
        };
      });
    } catch (error) {
      throw asAssistantRefusal(error);
    }
  },
};

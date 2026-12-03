import { listed, type ListedTool } from '../../tool';
import { getStars } from './get_stars';
import { deleteKidRoutine, listKidRoutines, saveKidRoutine } from './kid_routines';
import { requestReward, settleRewardRequestTool } from './reward_requests';
import { deleteReward, listRewards, saveReward } from './rewards';
import { reviewChore } from './review_chore';
import { tickKidRoutineSteps } from './tick_kid_routine_steps';

/**
 * Stars, rewards and kid routines (assistants ADR-0007, todos ADR-0003,
 * kid-routines ADR-0001), in the order the v2 spec lists them.
 */
export const STAR_TOOLS: readonly ListedTool[] = [
  listed(getStars),
  listed(reviewChore),
  listed(listRewards),
  listed(saveReward),
  listed(deleteReward),
  listed(requestReward),
  listed(settleRewardRequestTool),
  listed(listKidRoutines),
  listed(saveKidRoutine),
  listed(deleteKidRoutine),
  listed(tickKidRoutineSteps),
];

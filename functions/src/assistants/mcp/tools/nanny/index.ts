import { listed, type ListedTool } from '../../tool';
import { getNannySchedule } from './nanny_schedule';
import { getNannySetup, setNannyChecklist } from './nanny_setup';
import { getNannyShift } from './nanny_shift';

/** The nanny hub's tools, in the spec's order (assistants ADR-0007). */
export const NANNY_TOOLS: readonly ListedTool[] = [
  listed(getNannySchedule),
  listed(getNannyShift),
  listed(getNannySetup),
  listed(setNannyChecklist),
];

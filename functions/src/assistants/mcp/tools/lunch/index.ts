import { listed, type ListedTool } from '../../tool';
import { getLunchWeek } from './get_lunch_week';
import { listLunchItems } from './list_lunch_items';
import { markLunchPacked } from './mark_lunch_packed';
import { setLunchSlots } from './set_lunch_slots';

/** The lunch box tools (assistants ADR-0007), in the spec's order. */
export const LUNCH_TOOLS: readonly ListedTool[] = [
  listed(getLunchWeek),
  listed(listLunchItems),
  listed(setLunchSlots),
  listed(markLunchPacked),
];

import { listed, type ListedTool } from '../tool';
import { deleteEvent, updateEvent } from './change_event';
import { createEvent } from './create_event';
import { getHousehold } from './get_household';
import {
  addGroceryItems,
  getGroceryList,
  removeGroceryItems,
  tickGroceryItems,
  updateGroceryItem,
} from './groceries';
import { listEvents } from './list_events';
import { HELP_TOOLS } from './help';
import { PEOPLE_TOOLS } from './people';
import { CALENDAR_TOOLS } from './calendar';
import { TODO_TOOLS } from './todos';
import { STAR_TOOLS } from './stars';
import { MEAL_TOOLS } from './meals';
import { LUNCH_TOOLS } from './lunch';
import { HOME_CARE_TOOLS } from './home_care';
import { NANNY_TOOLS } from './nanny';

/**
 * Every tool, in the fixed order `tools/list` answers with so a host's cache
 * and prompt stay stable: the v1 tools (assistants ADR-0001) first, then each
 * later area's. Names are a contract with members' saved prompts: add, never
 * rename.
 */
export const ASSISTANT_TOOLS: readonly ListedTool[] = [
  listed(getHousehold),
  listed(listEvents),
  listed(createEvent),
  listed(updateEvent),
  listed(deleteEvent),
  listed(getGroceryList),
  listed(addGroceryItems),
  listed(updateGroceryItem),
  listed(tickGroceryItems),
  listed(removeGroceryItems),
  ...HELP_TOOLS,
  ...PEOPLE_TOOLS,
  ...CALENDAR_TOOLS,
  ...TODO_TOOLS,
  ...STAR_TOOLS,
  ...MEAL_TOOLS,
  ...LUNCH_TOOLS,
  ...HOME_CARE_TOOLS,
  ...NANNY_TOOLS,
];

export function toolNamed(name: string): ListedTool | undefined {
  return ASSISTANT_TOOLS.find((tool) => tool.name === name);
}

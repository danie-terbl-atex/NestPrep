import type { AssistantScope } from '../../assistant_scopes';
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

/** The tools every connection has been shown since the first release (assistants ADR-0001). */
const V1_TOOLS: readonly ListedTool[] = [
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
];

/**
 * Every tool, in the fixed order `tools/list` answers with so a host's cache
 * and prompt stay stable: the v1 tools first, then each later area's
 * (assistants ADR-0007). Names are a contract with members' saved prompts:
 * add, never rename.
 */
export const ASSISTANT_TOOLS: readonly ListedTool[] = [
  ...V1_TOOLS,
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

/**
 * The tools a connection is shown (assistants ADR-0007): the v1 tools always,
 * as every connection has been shown them, and a later tool only when the
 * connection was granted its scope. A connection made before a tool existed so
 * keeps the list it had, and its host is never steered into a call that would
 * answer 403 and send the member back to sign in.
 */
export function toolsListedFor(scopes: readonly AssistantScope[]): readonly ListedTool[] {
  return ASSISTANT_TOOLS.filter((tool) => V1_TOOLS.includes(tool) || scopes.includes(tool.scope));
}

export function toolNamed(name: string): ListedTool | undefined {
  return ASSISTANT_TOOLS.find((tool) => tool.name === name);
}

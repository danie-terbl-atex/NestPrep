import { listed, type ListedTool } from '../../tool';
import { getCustody } from './get_custody';
import { getDay } from './get_day';

export const CALENDAR_TOOLS: readonly ListedTool[] = [listed(getDay), listed(getCustody)];

import { listed, type ListedTool } from '../../tool';
import { getCustody } from './get_custody';

export const CALENDAR_TOOLS: readonly ListedTool[] = [listed(getCustody)];

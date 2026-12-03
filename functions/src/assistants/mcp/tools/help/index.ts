import { listed, type ListedTool } from '../../tool';
import { getHelp } from './get_help';

export const HELP_TOOLS: readonly ListedTool[] = [listed(getHelp)];

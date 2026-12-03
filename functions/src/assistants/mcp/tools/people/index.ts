import { listed, type ListedTool } from '../../tool';
import { explainAccess } from './explain_access';
import { listPeople } from './list_people';
import { updateMemberProfile } from './update_member_profile';

export const PEOPLE_TOOLS: readonly ListedTool[] = [
  listed(listPeople),
  listed(explainAccess),
  listed(updateMemberProfile),
];

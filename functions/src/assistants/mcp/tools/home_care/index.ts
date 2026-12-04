import { listed, type ListedTool } from '../../tool';
import {
  createCleaningJob,
  deleteCleaningJob,
  listCleaningJobs,
  reviewCleaningJob,
  updateCleaningJob,
} from './cleaning_jobs';
import {
  deleteCleaningRoutine,
  listCleaningRoutines,
  saveCleaningRoutine,
  tickCleaningRoutine,
} from './cleaning_routines';
import { getHomeCareDay } from './get_home_care_day';
import { listHelperShifts } from './helper_shifts';
import { listHomeProducts, setProductStock } from './home_products';
import { addRooms, deleteRoom, listRooms, updateRoom } from './rooms';

/** Home care's tools, in the spec's order (assistants ADR-0007). */
export const HOME_CARE_TOOLS: readonly ListedTool[] = [
  listed(getHomeCareDay),
  listed(listRooms),
  listed(addRooms),
  listed(updateRoom),
  listed(deleteRoom),
  listed(listCleaningJobs),
  listed(createCleaningJob),
  listed(updateCleaningJob),
  listed(reviewCleaningJob),
  listed(deleteCleaningJob),
  listed(listCleaningRoutines),
  listed(saveCleaningRoutine),
  listed(deleteCleaningRoutine),
  listed(tickCleaningRoutine),
  listed(listHomeProducts),
  listed(setProductStock),
  listed(listHelperShifts),
];

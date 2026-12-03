import { listed, type ListedTool } from '../../tool';
import { deleteTask, updateTask } from './change_task';
import { completeTask } from './complete_task';
import { createTask } from './create_task';
import { listTasks } from './list_tasks';
import { deleteTodoRoutine, listTodoRoutines, saveTodoRoutine } from './todo_routines';

/** The to-do tools (assistants ADR-0007; todos ADR-0001 to ADR-0003), in the spec's order. */
export const TODO_TOOLS: readonly ListedTool[] = [
  listed(listTasks),
  listed(createTask),
  listed(updateTask),
  listed(deleteTask),
  listed(completeTask),
  listed(listTodoRoutines),
  listed(saveTodoRoutine),
  listed(deleteTodoRoutine),
];

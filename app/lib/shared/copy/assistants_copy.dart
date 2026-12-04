import '../../features/assistants/model/assistant_scope.dart';
import '../../features/assistants/model/assistant_via.dart';

/// Every word *Connected assistants* says, and the mark an assistant's change
/// carries on the week and the list (assistants ADR-0003, ADR-0005) — beside
/// `AppCopy` rather than inside it, because it is one feature's vocabulary.
abstract final class AssistantsCopy {
  static const title = 'Connected assistants';
  static const subtitle = 'nestprep in Claude and ChatGPT';
  static const openFromMoreBody = 'Use nestprep from Claude or ChatGPT.';
  static const sectionMore = 'Elsewhere';

  static const sectionHousehold = 'This household';
  static const allowTitle = 'Let assistants work in this household';
  static const allowOnBody =
      'Connected assistants can add to the calendar and the grocery list.';
  static const allowOffBody =
      'Paused. Connected assistants can’t do anything here until this is '
      'back on.';

  static const sectionConnected = 'Connected';
  static const emptyTitle = 'Nothing connected yet';
  static const emptyBody =
      'Connect Claude or ChatGPT, then ask it to add to the calendar or the '
      'grocery list. It works as you.';
  static const emptyBodyForOthers =
      'For now, parents connect assistants. Anything connected as you shows '
      'up here.';

  static const lockedConnectionsBody =
      'These can’t do anything here without Premium. You can still '
      'disconnect them.';

  static const sectionConnect = 'Connect an assistant';
  static const connectInClaude =
      'In Claude: Settings → Connectors → Add custom connector';
  static const connectAddress = 'https://mcp.nestprep.io/mcp';
  static const connectInChatGpt = 'ChatGPT takes the same address.';
  static const copyAddress = 'Copy address';
  static const addressCopied = 'Address copied';

  static const connectedByYou = 'Connected by you';
  static String connectedBy(String name) => 'Connected by $name';
  static const formerMember = 'someone who has left';
  static String inHousehold(String name) => 'In $name';
  static String connectedOn(String date) => 'Connected $date';
  static const usedJustNow = 'Used just now';
  static String lastUsed(String when) => 'Last used $when';
  static const notUsedYet = 'Not used yet';

  static const mayDo = 'It may';
  static const recently = 'Lately';
  static const nothingYet = 'Nothing changed yet.';

  static const disconnect = 'Disconnect';
  static const disconnectConfirm = 'Disconnect this assistant?';
  static String disconnectBody(String name) =>
      '$name stops working in nestprep straight away. Anything it added stays.';

  static String assistantName(AssistantVia via) => switch (via) {
    AssistantVia.claude => 'Claude',
    AssistantVia.chatgpt => 'ChatGPT',
    AssistantVia.assistant => 'An assistant',
  };

  static String scope(AssistantScope scope) => switch (scope) {
    AssistantScope.householdRead => 'See who’s in the household',
    AssistantScope.calendarRead => 'See the calendar',
    AssistantScope.calendarWrite => 'Add and change events',
    AssistantScope.listsRead => 'See the grocery list',
    AssistantScope.listsWrite => 'Add to and tick off groceries',
    AssistantScope.peopleRead => 'See birthdays, schools, sizes and likes',
    AssistantScope.peopleWrite => 'Change birthdays, schools, sizes and likes',
    AssistantScope.allergiesRead => 'See allergies and diets',
    AssistantScope.todosRead => 'See to-dos, chores, stars and routines',
    AssistantScope.todosWrite => 'Add and tick off to-dos, chores and routines',
    AssistantScope.mealsRead => 'See recipes and the meal plan',
    AssistantScope.mealsWrite => 'Add recipes and plan meals',
    AssistantScope.lunchRead => 'See lunch boxes',
    AssistantScope.lunchWrite => 'Plan and pack lunch boxes',
    AssistantScope.homeCareRead => 'See cleaning jobs, routines and stock',
    AssistantScope.homeCareWrite => 'Set up rooms, and add and check cleaning jobs',
    AssistantScope.nannyRead => 'See the nanny schedule and setup',
    AssistantScope.nannyWrite => 'Change the nanny checklists',
  };

  /// What a write tool did, in words. A tool this build has never heard of
  /// still reads as a change.
  static String activity(String tool) => switch (tool) {
    'create_event' => 'Added an event',
    'update_event' => 'Changed an event',
    'delete_event' => 'Removed an event',
    'add_grocery_items' => 'Added groceries',
    'update_grocery_item' => 'Changed a grocery item',
    'tick_grocery_items' => 'Ticked off groceries',
    'remove_grocery_items' => 'Removed groceries',
    'update_member_profile' => 'Changed a profile',
    'create_task' => 'Added a to-do',
    'update_task' => 'Changed a to-do',
    'delete_task' => 'Removed a to-do',
    'complete_task' => 'Ticked off a to-do',
    'save_todo_routine' => 'Saved a routine',
    'delete_todo_routine' => 'Removed a routine',
    'review_chore' => 'Checked a chore',
    'save_reward' => 'Saved a reward',
    'delete_reward' => 'Removed a reward',
    'request_reward' => 'Asked for a reward',
    'settle_reward_request' => 'Settled a reward',
    'save_kid_routine' => 'Saved a child’s routine',
    'delete_kid_routine' => 'Removed a child’s routine',
    'tick_kid_routine_steps' => 'Ticked routine steps',
    'save_recipe' => 'Saved a recipe',
    'add_recipe_photo' => 'Added a recipe photo',
    'delete_recipe' => 'Removed a recipe',
    'plan_meal' => 'Planned a meal',
    'clear_meal_slot' => 'Cleared a meal',
    'add_recipe_to_grocery_list' => 'Added a recipe’s groceries',
    'set_lunch_slots' => 'Planned a lunch box',
    'mark_lunch_packed' => 'Packed a lunch box',
    'create_cleaning_job' => 'Added a cleaning job',
    'update_cleaning_job' => 'Changed a cleaning job',
    'review_cleaning_job' => 'Checked a cleaning job',
    'delete_cleaning_job' => 'Removed a cleaning job',
    'save_cleaning_routine' => 'Saved a cleaning routine',
    'delete_cleaning_routine' => 'Removed a cleaning routine',
    'tick_cleaning_routine' => 'Ticked off cleaning',
    'set_product_stock' => 'Updated stock',
    'add_rooms' => 'Added rooms',
    'update_room' => 'Changed a room',
    'delete_room' => 'Removed a room',
    'set_nanny_checklist' => 'Changed a nanny checklist',
    _ => 'Made a change',
  };

  /// The mark on an event or a grocery item an assistant added.
  static String via(AssistantVia via) => switch (via) {
    AssistantVia.claude => 'via Claude',
    AssistantVia.chatgpt => 'via ChatGPT',
    AssistantVia.assistant => 'via an assistant',
  };

  /// The same mark, as a screen reader says it.
  static String viaSpoken(AssistantVia via) => switch (via) {
    AssistantVia.claude => 'Added with Claude',
    AssistantVia.chatgpt => 'Added with ChatGPT',
    AssistantVia.assistant => 'Added with an assistant',
  };
}

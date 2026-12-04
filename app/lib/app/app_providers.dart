import 'package:app_links/app_links.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:firebase_auth/firebase_auth.dart';
import 'package:firebase_storage/firebase_storage.dart';
import 'package:flutter/foundation.dart';
import 'package:provider/provider.dart';
import 'package:provider/single_child_widget.dart';

import '../features/accounts/data/account_repository.dart';
import '../features/accounts/data/auth_gateway.dart';
import '../features/accounts/data/firebase_auth_gateway.dart';
import '../features/accounts/data/firestore_account_repository.dart';
import '../features/accounts/state/session_controller.dart';
import '../features/app_update/data/app_restarter.dart';
import '../features/app_update/data/patch_updates.dart';
import '../features/calendar/data/calendar_repository.dart';
import '../features/calendar/data/firestore_calendar_repository.dart';
import '../features/calendar_sync/data/calendar_sync_directory.dart';
import '../features/calendar_sync/data/calendar_sync_repository.dart';
import '../features/calendar_sync/data/callable_calendar_sync_directory.dart';
import '../features/calendar_sync/data/firestore_calendar_sync_repository.dart';
import '../features/calendar_sync/data/method_channel_apple_calendar_reader.dart';
import '../features/calendar_sync/data/secure_storage_apple_calendar_link_store.dart';
import '../features/calendar_sync/state/apple_calendar_sync.dart';
import '../features/documents/data/callable_document_directory.dart';
import '../features/documents/data/document_directory.dart';
import '../features/documents/data/document_picker.dart';
import '../features/documents/data/document_repository.dart';
import '../features/documents/data/document_store.dart';
import '../features/documents/data/file_selector_document_picker.dart';
import '../features/documents/data/firestore_document_repository.dart';
import '../features/documents/data/storage_document_store.dart';
import '../features/family_profiles/data/family_profile_repository.dart';
import '../features/family_profiles/data/firestore_family_profile_repository.dart';
import '../features/groceries/data/firestore_grocery_repository.dart';
import '../features/groceries/data/grocery_repository.dart';
import '../features/household/data/callable_household_directory.dart';
import '../features/household/data/firestore_household_repository.dart';
import '../features/household/data/household_directory.dart';
import '../features/household/data/household_repository.dart';
import '../features/household/data/invite_sharer.dart';
import '../features/household/data/platform_invite_sharer.dart';
import '../features/household/state/pending_invite.dart';
import '../features/kid_accounts/data/callable_kid_sign_in_directory.dart';
import '../features/kid_accounts/data/firestore_kid_device_repository.dart';
import '../features/kid_accounts/data/kid_device_repository.dart';
import '../features/kid_accounts/data/kid_sign_in_directory.dart';
import '../features/live_location/state/always_sharing.dart';
import '../features/lunch_box/data/callable_lunch_photo_source.dart';
import '../features/lunch_box/data/firestore_lunch_repository.dart';
import '../features/lunch_box/data/lunch_photo_source.dart';
import '../features/lunch_box/data/lunch_repository.dart';
import '../features/meal_planning/data/firestore_meal_repository.dart';
import '../features/meal_planning/data/meal_repository.dart';
import '../features/product_analytics/data/activity_recorder.dart';
import '../features/product_analytics/data/beta_numbers_repository.dart';
import '../features/product_analytics/data/callable_activity_recorder.dart';
import '../features/product_analytics/data/firestore_beta_numbers_repository.dart';
import '../features/product_analytics/state/activity_heartbeat.dart';
import '../features/starter_content/data/firestore_starter_content_repository.dart';
import '../features/starter_content/data/starter_content_repository.dart';
import '../features/todos/data/firestore_todo_repository.dart';
import '../features/todos/data/todo_repository.dart';
import '../shared/links/external_link_opener.dart';
import '../shared/links/launcher_external_link_opener.dart';
import 'account_routes.dart';
import 'add_to_checkers_providers.dart';
import 'add_to_pnp_providers.dart';
import 'add_to_woolworths_providers.dart';
import 'appearance_providers.dart';
import 'assistants_providers.dart';
import 'avatar_providers.dart';
import 'calendar_v2_providers.dart';
import 'chore_points_providers.dart';
import 'document_tools_providers.dart';
import 'documents_providers.dart';
import 'feature_flag_providers.dart';
import 'firebase_bootstrap.dart';
import 'home_care_providers.dart';
import 'home_layout_providers.dart';
import 'kid_routines_providers.dart';
import 'list_scan_route.dart';
import 'live_location_providers.dart';
import 'lunch_planning_providers.dart';
import 'nanny_hub_providers.dart';
import 'notifications_providers.dart';
import 'perch_providers.dart';
import 'photo_frame_providers.dart';
import 'plan_week_providers.dart';
import 'premium_voucher_providers.dart';
import 'recipe_providers.dart';
import 'referral_providers.dart';
import 'subscription_providers.dart';
import 'two_homes_providers.dart';

/// The app-wide dependency graph: the platform instances and one repository per
/// feature, each registered behind its interface so a widget test substitutes a
/// fake and never pumps a Firebase SDK (foundation ADR-0006).
///
/// `SessionController` is the one controller here rather than at a route: the
/// router redirects on it, so it has to outlive every route. Every other
/// controller is created by the route that shows it.
List<SingleChildWidget> appProviders(FirebaseServices services) => [
  Provider<FirebaseFirestore>.value(value: services.firestore),
  Provider<FirebaseAuth>.value(value: services.auth),
  Provider<FirebaseFunctions>.value(value: services.functions),
  Provider<FirebaseStorage>.value(value: services.storage),
  Provider<PatchUpdates>.value(value: const ShorebirdPatchUpdates()),
  Provider<AppRestarter>.value(value: const PlatformAppRestarter()),
  // The V2 switches (foundation ADR-0014).
  ...featureFlagProviders(),
  Provider<AuthGateway>(
    create: (context) => FirebaseAuthGateway(
      context.read<FirebaseAuth>(),
      context.read<FirebaseFunctions>(),
    ),
  ),
  Provider<AccountRepository>(
    create: (context) =>
        FirestoreAccountRepository(context.read<FirebaseFirestore>()),
  ),
  Provider<HouseholdRepository>(
    create: (context) =>
        FirestoreHouseholdRepository(context.read<FirebaseFirestore>()),
  ),
  Provider<StarterContentRepository>(
    create: (context) =>
        FirestoreStarterContentRepository(context.read<FirebaseFirestore>()),
  ),
  Provider<HouseholdDirectory>(
    create: (context) =>
        CallableHouseholdDirectory(context.read<FirebaseFunctions>()),
  ),
  // household phase 2: the invite leaves through the share sheet (household
  // ADR-0003).
  Provider<InviteSharer>(create: (context) => PlatformInviteSharer()),
  ChangeNotifierProvider<PendingInvite>(
    create: (context) => PendingInvite(links: AppLinks().uriLinkStream),
  ),
  Provider<GroceryRepository>(
    create: (context) =>
        FirestoreGroceryRepository(context.read<FirebaseFirestore>()),
  ),
  // Checkers product matches and Add to Checkers (the Checkers build
  // contract).
  ...addToCheckersProviders(),
  // Pick n Pay in *Plan my week*, and its cart (add-to-pnp ADR-0001).
  ...addToPnpProviders(),
  // Woolworths matches, and its Woolies Dash cart (add-to-woolworths
  // ADR-0001).
  ...addToWoolworthsProviders(),
  Provider<CalendarRepository>(
    create: (context) =>
        FirestoreCalendarRepository(context.read<FirebaseFirestore>()),
  ),
  // ---- calendar sync (calendar ADR-0003) ----
  Provider<CalendarSyncRepository>(
    create: (context) =>
        FirestoreCalendarSyncRepository(context.read<FirebaseFirestore>()),
  ),
  Provider<CalendarSyncDirectory>(
    create: (context) =>
        CallableCalendarSyncDirectory(context.read<FirebaseFunctions>()),
  ),
  Provider<AppleCalendarSync>(
    create: (context) => AppleCalendarSync(
      reader: MethodChannelAppleCalendarReader(
        isAvailable: defaultTargetPlatform == TargetPlatform.iOS,
      ),
      store: SecureStorageAppleCalendarLinkStore(),
      directory: context.read<CalendarSyncDirectory>(),
    ),
  ),
  Provider<ExternalLinkOpener>(
    create: (context) => const LauncherExternalLinkOpener(),
  ),
  Provider<MealRepository>(
    create: (context) =>
        FirestoreMealRepository(context.read<FirebaseFirestore>()),
  ),
  Provider<TodoRepository>(
    create: (context) =>
        FirestoreTodoRepository(context.read<FirebaseFirestore>()),
  ),
  ...liveLocationProviders(),
  Provider<DocumentRepository>(
    create: (context) =>
        FirestoreDocumentRepository(context.read<FirebaseFirestore>()),
  ),
  Provider<DocumentStore>(
    create: (context) => StorageDocumentStore(context.read<FirebaseStorage>()),
  ),
  Provider<DocumentDirectory>(
    create: (context) => CallableDocumentDirectory(
      context.read<FirebaseFunctions>(),
      context.read<FirebaseAuth>(),
    ),
  ),
  Provider<DocumentPicker>(
    create: (context) => const FileSelectorDocumentPicker(),
  ),
  // ---- product analytics (product-analytics ADR-0001) ----
  // The heartbeat is app-wide so its once-a-day memory outlives any one
  // household shell; the shell's scope only tells it when to beat.
  Provider<ActivityRecorder>(
    create: (context) =>
        CallableActivityRecorder(context.read<FirebaseFunctions>()),
  ),
  Provider<ActivityHeartbeat>(
    create: (context) =>
        ActivityHeartbeat(activityRecorder: context.read<ActivityRecorder>()),
  ),
  Provider<BetaNumbersRepository>(
    create: (context) => FirestoreBetaNumbersRepository(
      context.read<FirebaseFirestore>(),
      context.read<FirebaseAuth>(),
    ),
  ),
  // Kid sign-in (accounts ADR-0003).
  Provider<KidSignInDirectory>(
    create: (context) =>
        CallableKidSignInDirectory(context.read<FirebaseFunctions>()),
  ),
  Provider<KidDeviceRepository>(
    create: (context) =>
        FirestoreKidDeviceRepository(context.read<FirebaseFirestore>()),
  ),
  // lunch-box (lunch-box ADR-0001).
  Provider<LunchRepository>(
    create: (context) =>
        FirestoreLunchRepository(context.read<FirebaseFirestore>()),
  ),
  // Premium lunch photos (lunch-box ADR-0015).
  Provider<LunchPhotoSource>(
    create: (context) => CallableLunchPhotoSource(
      context.read<FirebaseFunctions>(),
      context.read<FirebaseStorage>(),
    ),
  ),
  // family-profiles (family-profiles ADR-0001).
  Provider<FamilyProfileRepository>(
    create: (context) =>
        FirestoreFamilyProfileRepository(context.read<FirebaseFirestore>()),
  ),
  // ---- nanny hub (nanny-hub ADR-0002, ADR-0003) ----
  ...nannyHubProviders(),
  // documents phase 2 — vaults, lock, scanning (documents ADR-0002 to ADR-0004)
  ...documentVaultProviders(),
  // todos phase 2: chores that earn kids stars (todos ADR-0003).
  ...chorePointsProviders(),
  // children's routines (kid-routines ADR-0001).
  ...kidRoutinesProviders(),
  // home-care (home-care ADR-0001 to ADR-0003).
  ...homeCareProviders(),
  // subscriptions — the store, premium and the free tier's one child
  // (subscriptions ADR-0001)
  ...subscriptionProviders(),
  ...premiumVoucherProviders(),
  // lunch-box V2 — pantry, budget, kid picks (lunch-box ADR-0005 to ADR-0007)
  ...lunchPlanningProviders(),
  // account data: delete my account, download my data (accounts ADR-0006)
  ...accountDataProviders(),
  // calendar V2: the school-letter reader and the card sharer (calendar
  // ADR-0005, ADR-0006). The switches are provided above.
  ...calendarV2Providers(),
  // snap a shopping list: the reader and the photo picker (list-scan ADR-0001).
  ...listScanProviders(),
  // co-parenting: two homes (household ADR-0004).
  ...twoHomesProviders(),
  // referrals and conversion by trigger (subscriptions ADR-0002,
  // product-analytics ADR-0002)
  ...referralProviders(),
  // assistants: nestprep in Claude and ChatGPT (assistants ADR-0001).
  ...assistantsProviders(),
  // plan my week with AI (lunch-box ADR-0011).
  ...planWeekProviders(),
  // recipes, and the ready-made lunch boxes made from them.
  ...recipeProviders(),
  // photo frames on the wall (photo-frames ADR-0001).
  ...photoFrameProviders(),
  // Perch, a child's bedside tablet (NestPrep-Perch ADR-0003).
  ...perchProviders(),
  ...avatarProviders(),
  ChangeNotifierProvider<SessionController>(
    create: (context) => SessionController(
      authGateway: context.read<AuthGateway>(),
      accountRepository: context.read<AccountRepository>(),
      beforeSignOut: context.read<AlwaysSharing>().stopBeforeSignOut,
    ),
  ),
  // documents V2: shared links and offline copies (documents ADR-0006,
  // ADR-0007). After the session, which the offline janitor listens to.
  ...documentToolProviders(),
  // notifications — after the session, which the phone's registration
  // follows (notifications ADR-0001).
  ...notificationsProviders(),
  ...homeLayoutProviders(),
  ...appearanceProviders(),
];

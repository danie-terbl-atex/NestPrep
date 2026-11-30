import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:nestprep/app/app_router.dart';
import 'package:nestprep/app/family_route.dart';
import 'package:nestprep/app/household_route.dart';
import 'package:nestprep/app/household_shell.dart';
import 'package:nestprep/app/lunch_route.dart';
import 'package:nestprep/app/meals_route.dart';
import 'package:nestprep/app/shell_safe_back.dart';
import 'package:nestprep/app/subscription_route.dart';
import 'package:nestprep/app/two_homes_route.dart';
import 'package:nestprep/design/nest_kit.dart';
import 'package:nestprep/features/accounts/data/auth_gateway.dart';
import 'package:nestprep/features/accounts/model/account.dart';
import 'package:nestprep/features/accounts/model/auth_user.dart';
import 'package:nestprep/features/accounts/state/session_controller.dart';
import 'package:nestprep/features/accounts/ui/code_way_in_sheet.dart';
import 'package:nestprep/features/accounts/ui/sign_in_screen.dart';
import 'package:nestprep/features/calendar/data/calendar_repository.dart';
import 'package:nestprep/features/calendar/ui/calendar_screen.dart';
import 'package:nestprep/features/calendar_sync/data/calendar_sync_directory.dart';
import 'package:nestprep/features/calendar_sync/data/calendar_sync_repository.dart';
import 'package:nestprep/features/documents/data/document_directory.dart';
import 'package:nestprep/features/family_profiles/data/child_profile_directory.dart';
import 'package:nestprep/features/family_profiles/data/family_profile_repository.dart';
import 'package:nestprep/features/family_profiles/ui/family_member_screen.dart';
import 'package:nestprep/features/family_profiles/ui/family_screen.dart';
import 'package:nestprep/features/groceries/data/grocery_repository.dart';
import 'package:nestprep/features/groceries/ui/grocery_list_screen.dart';
import 'package:nestprep/features/home_care/data/home_care_library_repository.dart';
import 'package:nestprep/features/household/data/household_directory.dart';
import 'package:nestprep/features/household/data/household_repository.dart';
import 'package:nestprep/features/household/data/invite_sharer.dart';
import 'package:nestprep/features/household/model/access_grant.dart';
import 'package:nestprep/features/household/model/access_level.dart';
import 'package:nestprep/features/household/model/household.dart';
import 'package:nestprep/features/household/model/household_area.dart';
import 'package:nestprep/features/household/model/member.dart';
import 'package:nestprep/features/household/state/household_gate_controller.dart';
import 'package:nestprep/features/household/state/pending_invite.dart';
import 'package:nestprep/features/household/ui/household_gate_screen.dart';
import 'package:nestprep/features/household/ui/household_more_screen.dart';
import 'package:nestprep/features/household/ui/household_screen.dart';
import 'package:nestprep/features/household/ui/household_size_lock.dart';
import 'package:nestprep/features/household/ui/invite_welcome_screen.dart';
import 'package:nestprep/features/household/ui/join_invite_screen.dart';
import 'package:nestprep/features/lunch_box/data/lunch_repository.dart';
import 'package:nestprep/features/lunch_box/ui/lunch_library_screen.dart';
import 'package:nestprep/features/lunch_box/ui/lunch_prep_screen.dart';
import 'package:nestprep/features/lunch_box/ui/lunch_screen.dart';
import 'package:nestprep/features/lunch_box/ui/share/lunch_share_screen.dart';
import 'package:nestprep/features/meal_planning/data/meal_repository.dart';
import 'package:nestprep/features/meal_planning/model/meals_view.dart';
import 'package:nestprep/features/meal_planning/model/week_plan.dart';
import 'package:nestprep/features/meal_planning/ui/meals_screen.dart';
import 'package:nestprep/features/nanny_hub/data/booking_repository.dart';
import 'package:nestprep/features/nanny_hub/data/cache_warmer.dart';
import 'package:nestprep/features/nanny_hub/data/offline_shelf.dart';
import 'package:nestprep/features/nanny_hub/data/photo_store.dart';
import 'package:nestprep/features/notifications/data/digest_prompt_store.dart';
import 'package:nestprep/features/notifications/data/notification_repository.dart';
import 'package:nestprep/features/photo_frames/data/photo_frame_repository.dart';
import 'package:nestprep/features/product_analytics/data/beta_numbers_repository.dart';
import 'package:nestprep/features/product_analytics/state/activity_heartbeat.dart';
import 'package:nestprep/features/product_analytics/ui/beta_numbers_screen.dart';
import 'package:nestprep/features/recipes/data/own_recipe_photo_store.dart';
import 'package:nestprep/features/recipes/data/own_recipe_repository.dart';
import 'package:nestprep/features/recipes/data/recipe_photo_picker.dart';
import 'package:nestprep/features/recipes/data/recipe_photo_source.dart';
import 'package:nestprep/features/recipes/data/recipe_repository.dart';
import 'package:nestprep/features/recipes/model/recipe.dart';
import 'package:nestprep/features/recipes/ui/our_recipes_screen.dart';
import 'package:nestprep/features/recipes/ui/recipe_builder_screen.dart';
import 'package:nestprep/features/recipes/ui/recipe_picker_screen.dart';
import 'package:nestprep/features/recipes/ui/recipe_screen.dart';
import 'package:nestprep/features/starter_content/data/starter_content_repository.dart';
import 'package:nestprep/features/subscriptions/model/entitlement.dart';
import 'package:nestprep/features/subscriptions/model/entitlement_status.dart';
import 'package:nestprep/features/subscriptions/ui/plan_screen.dart';
import 'package:nestprep/features/today/ui/today_agenda_section.dart';
import 'package:nestprep/features/today/ui/today_lists_section.dart';
import 'package:nestprep/features/today/ui/today_screen.dart';
import 'package:nestprep/features/todos/data/todo_repository.dart';
import 'package:nestprep/features/todos/ui/todo_screen.dart';
import 'package:nestprep/features/two_homes/data/two_homes_directory.dart';
import 'package:nestprep/features/two_homes/data/two_homes_repository.dart';
import 'package:nestprep/features/two_homes/ui/handover_screen.dart';
import 'package:nestprep/features/two_homes/ui/join_link_screen.dart';
import 'package:nestprep/features/two_homes/ui/link_screen.dart';
import 'package:nestprep/features/two_homes/ui/link_setup_screen.dart';
import 'package:nestprep/features/two_homes/ui/privacy_screen.dart';
import 'package:nestprep/features/two_homes/ui/schedule_request_screen.dart';
import 'package:nestprep/features/two_homes/ui/two_homes_screen.dart';
import 'package:nestprep/shared/copy/app_copy.dart';
import 'package:nestprep/shared/links/external_link_opener.dart';
import 'package:nestprep/shared/time/calendar_date.dart';
import 'package:provider/provider.dart';
import 'package:timezone/data/latest.dart' as tz_data;

import '../support/fake_auth.dart';
import '../support/fake_calendar_repository.dart';
import '../support/fake_calendar_sync.dart';
import '../support/fake_checkers.dart';
import '../support/fake_documents.dart';
import '../support/fake_family_profiles.dart';
import '../support/fake_feature_flag_source.dart';
import '../support/fake_grocery_repository.dart';
import '../support/fake_home_care.dart';
import '../support/fake_household.dart';
import '../support/fake_invite_sharer.dart';
import '../support/fake_link_opener.dart';
import '../support/fake_lunch_repository.dart';
import '../support/fake_meal_repository.dart';
import '../support/fake_nanny_access.dart';
import '../support/fake_nanny_photos.dart';
import '../support/fake_notifications.dart';
import '../support/fake_own_recipes.dart';
import '../support/fake_photo_frames.dart';
import '../support/fake_product_analytics.dart';
import '../support/fake_recipe_photos.dart';
import '../support/fake_recipe_repository.dart';
import '../support/fake_starter_content.dart';
import '../support/fake_todo_repository.dart';
import '../support/fake_two_homes.dart';
import '../support/household_fixtures.dart';
import '../support/pump_subscriptions.dart';
import '../support/recipe_fixtures.dart';

/// The wiring every screen arrives through.
///
/// `redirectForSession` decides *where* somebody goes and has its own tests.
/// This is the other half: that each route can actually build its screen. A
/// controller asking for a repository nobody registered compiles, analyses and
/// ships, and then throws a ProviderNotFoundException the first time anybody
/// opens that tab — on a real phone, in front of a household.
void main() {
  setUpAll(tz_data.initializeTimeZones);

  late FakeAuthGateway auth;
  late FakeAccountRepository accounts;
  late SessionController session;
  late FakeHouseholdRepository households;
  late FakeHouseholdDirectory directory;
  late FakeCalendarRepository calendar;
  late FakeTodoRepository todos;
  late FakeMealRepository meals;
  late FakeRecipeRepository recipes;
  late FakeGroceryRepository groceries;
  late FakeActivityRecorder activity;
  late FakeBetaNumbersRepository betaNumbers;
  late FakeFamilyProfileRepository familyProfiles;
  late FakeLunchRepository lunches;
  late FakeTwoHomesRepository twoHomes;
  late FakeStarterContentRepository starterContent;
  late StreamController<Uri> links;
  late PendingInvite pendingInvite;

  setUp(() {
    links = StreamController<Uri>.broadcast();
    pendingInvite = PendingInvite(links: links.stream);
    twoHomes = FakeTwoHomesRepository();
    starterContent = FakeStarterContentRepository();
    activity = FakeActivityRecorder();
    betaNumbers = FakeBetaNumbersRepository(isReader: true);
    auth = FakeAuthGateway();
    accounts = FakeAccountRepository();
    session = SessionController(authGateway: auth, accountRepository: accounts);
    households = FakeHouseholdRepository();
    directory = FakeHouseholdDirectory();
    calendar = FakeCalendarRepository();
    todos = FakeTodoRepository();
    meals = FakeMealRepository();
    recipes = FakeRecipeRepository();
    groceries = FakeGroceryRepository();
    familyProfiles = FakeFamilyProfileRepository();
    lunches = FakeLunchRepository();
  });

  tearDown(() async {
    pendingInvite.dispose();
    await links.close();
    session.dispose();
    await auth.close();
    await accounts.close();
    await households.close();
    await calendar.close();
    await todos.close();
    await meals.close();
    await groceries.close();
    await betaNumbers.close();
    await familyProfiles.close();
    await lunches.close();
    await twoHomes.close();
  });

  late GoRouter router;

  Entitlement premium() => Entitlement(
    premiumUntil: DateTime.now().add(const Duration(days: 30)),
    status: EntitlementStatus.active,
    willRenew: true,
  );

  /// A Premium household unless [subscriptions] says otherwise, so every
  /// route builds its own screen rather than its locked one (subscriptions
  /// ADR-0009).
  Future<void> pumpApp(
    WidgetTester tester, {
    SubscriptionHarness? subscriptions,
  }) async {
    router = createAppRouter(session, pendingInvite);
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MultiProvider(
        providers: [
          Provider<HouseholdRepository>.value(value: households),
          Provider<HouseholdDirectory>.value(value: directory),
          Provider<StarterContentRepository>.value(value: starterContent),
          // What the shell reads for a viewer who is not family (nanny-hub
          // ADR-0006, ADR-0007).
          Provider<BookingRepository>.value(value: FakeBookingRepository()),
          Provider<CacheWarmer>.value(value: FakeCacheWarmer()),
          Provider<OfflineShelf>.value(value: FakeOfflineShelf()),
          Provider<PhotoStore>.value(value: FakePhotoStore()),
          Provider<DocumentDirectory>.value(value: FakeDocumentDirectory()),
          Provider<CalendarRepository>.value(value: calendar),
          Provider<CalendarSyncRepository>.value(
            value: FakeCalendarSyncRepository(),
          ),
          Provider<CalendarSyncDirectory>.value(
            value: FakeCalendarSyncDirectory(),
          ),
          Provider<ExternalLinkOpener>.value(value: FakeLinkOpener()),
          Provider<TodoRepository>.value(value: todos),
          Provider<MealRepository>.value(value: meals),
          Provider<RecipeRepository>.value(value: recipes),
          Provider<RecipePhotoSource>.value(value: FakeRecipePhotoSource()),
          Provider<OwnRecipeRepository>.value(value: FakeOwnRecipeRepository()),
          Provider<OwnRecipePhotoStore>.value(value: FakeOwnRecipePhotoStore()),
          Provider<RecipePhotoPicker>.value(value: FakeRecipePhotoPicker()),
          Provider<PhotoFrameRepository>.value(
            value: FakePhotoFrameRepository(),
          ),
          Provider<GroceryRepository>.value(value: groceries),
          // Checkers product matches and Add to Checkers, on the grocery tab.
          ...fakeCheckersProviders(),
          // Every tab's bell (notifications ADR-0001).
          Provider<NotificationRepository>.value(
            value: FakeNotificationRepository(),
          ),
          Provider<DigestPromptStore>.value(value: FakeDigestPromptStore()),
          idlePushRegistrarProvider(),
          Provider<ActivityHeartbeat>(
            create: (_) => ActivityHeartbeat(activityRecorder: activity),
          ),
          Provider<BetaNumbersRepository>.value(value: betaNumbers),
          Provider<FamilyProfileRepository>.value(value: familyProfiles),
          Provider<LunchRepository>.value(value: lunches),
          Provider<HomeCareLibraryRepository>.value(
            value: FakeHomeCareLibraryRepository(),
          ),
          // The share screen's invite line reads the invite link.
          Provider<InviteSharer>.value(value: FakeInviteSharer()),
          // Marking a child is the `setChildProfile` callable
          // (subscriptions ADR-0001); the fake answers for both.
          Provider<ChildProfileDirectory>.value(value: familyProfiles),
          // The store, premium and the shell's entitlement listener.
          ...(subscriptions ?? SubscriptionHarness(entitlement: premium()))
              .providers,
          // V2 switches, as in a debug build (foundation ADR-0014).
          featureFlagsProvider(),
          // co-parenting (household ADR-0004): the week reads the linked
          // children's days, and two homes has screens of its own.
          Provider<TwoHomesRepository>.value(value: twoHomes),
          Provider<TwoHomesDirectory>.value(value: FakeTwoHomesDirectory()),
          Provider<InviteSharer>.value(value: FakeInviteSharer()),
          Provider<AuthGateway>.value(value: auth),
          ChangeNotifierProvider<SessionController>.value(value: session),
          ChangeNotifierProvider<PendingInvite>.value(value: pendingInvite),
        ],
        child: MaterialApp.router(
          theme: nestThemeData(NestTheme.light()),
          routerConfig: withShellSafeBack(router),
        ),
      ),
    );
  }

  /// The session and its account arrive over real futures, which pumping
  /// frames cannot advance.
  Future<void> settle(WidgetTester tester) async {
    await tester.runAsync(
      () => Future<void>.delayed(const Duration(milliseconds: 20)),
    );
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 50));
  }

  /// Signs in and hands the household shell everything it reads, so a tab can
  /// build.
  Future<void> signInWithAHousehold(WidgetTester tester) async {
    auth.emit(const AuthUser(uid: Fixtures.samUid, email: 'sam@nestprep.test'));
    await settle(tester);
    accounts.emit(
      const Account(
        id: Fixtures.samUid,
        displayName: 'Sam Parent',
        householdIds: [Fixtures.householdId],
        activeHouseholdId: Fixtures.householdId,
      ),
    );
    await settle(tester);
    households.emitHousehold(Fixtures.household());
    households.emitMembers([Fixtures.sam, Fixtures.thandi, Fixtures.kid]);
    await settle(tester);
  }

  testWidgets('signed out, the app lands on the way in', (tester) async {
    await pumpApp(tester);
    auth.emit(null);
    await settle(tester);

    expect(find.byType(SignInScreen), findsOneWidget);
  });

  testWidgets('a page pushed over a tab leaves by the iPhone edge swipe', (
    tester,
  ) async {
    debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
    try {
      await pumpApp(tester);
      await signInWithAHousehold(tester);
      router.go(
        HouseholdRoute.pathFor(Fixtures.householdId, HouseholdTab.more),
      );
      await settle(tester);
      unawaited(
        router.push(HouseholdRoute.householdPathFor(Fixtures.householdId)),
      );
      await settle(tester);
      await tester.pump(const Duration(seconds: 1));
      expect(find.byType(HouseholdScreen), findsOneWidget);

      final gesture = await tester.startGesture(const Offset(4, 300));
      await gesture.moveBy(const Offset(200, 0));
      await tester.pump();
      await gesture.moveBy(const Offset(300, 0));
      await tester.pump();
      await gesture.up();
      await tester.pump();
      await tester.pump(const Duration(seconds: 1));

      expect(find.byType(HouseholdScreen), findsNothing);
      expect(find.byType(HouseholdMoreScreen), findsOneWidget);
    } finally {
      debugDefaultTargetPlatformOverride = null;
    }
  });

  testWidgets(
    'on an iPhone People still switches at once, and back slides away',
    (tester) async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      try {
        await pumpApp(tester);
        await signInWithAHousehold(tester);
        router.go(
          HouseholdRoute.pathFor(Fixtures.householdId, HouseholdTab.more),
        );
        await settle(tester);
        unawaited(
          router.push(HouseholdRoute.householdPathFor(Fixtures.householdId)),
        );
        await settle(tester);

        await tester.tap(find.text(MoreCopy.peopleProfiles));
        await settle(tester);
        expect(find.byType(FamilyScreen), findsOneWidget);
        expect(find.byType(HouseholdScreen), findsNothing);

        router.pop();
        await settle(tester);
        await tester.pump(const Duration(seconds: 1));
        await tester.pump();
        expect(find.byType(HouseholdMoreScreen), findsOneWidget);
        expect(find.byType(FamilyScreen), findsNothing);
      } finally {
        debugDefaultTargetPlatformOverride = null;
      }
    },
  );

  testWidgets('on Android the same pushed page has no edge swipe, as before', (
    tester,
  ) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);
    router.go(HouseholdRoute.pathFor(Fixtures.householdId, HouseholdTab.more));
    await settle(tester);
    unawaited(
      router.push(HouseholdRoute.householdPathFor(Fixtures.householdId)),
    );
    await settle(tester);

    final gesture = await tester.startGesture(const Offset(4, 300));
    await gesture.moveBy(const Offset(500, 0));
    await tester.pump();
    await gesture.up();
    await tester.pump(const Duration(seconds: 1));

    expect(find.byType(HouseholdScreen), findsOneWidget);
  });

  group('every tab builds, with the controller it asks for', () {
    for (final (tab, screen) in [
      (HouseholdTab.lunch, LunchScreen),
      (HouseholdTab.week, CalendarScreen),
      (HouseholdTab.todos, TodoScreen),
      (HouseholdTab.groceries, GroceryListScreen),
      (HouseholdTab.meals, MealsScreen),
      (HouseholdTab.more, HouseholdMoreScreen),
    ]) {
      testWidgets(tab.name, (tester) async {
        await pumpApp(tester);
        await signInWithAHousehold(tester);

        router.go(HouseholdRoute.pathFor(Fixtures.householdId, tab));
        await settle(tester);

        expect(
          tester.takeException(),
          isNull,
          reason: 'a repository nobody registered throws here and nowhere else',
        );
        expect(find.byType(screen), findsOneWidget);
      });
    }
  });

  testWidgets('a recipe has a page of its own under Meals, by its address '
      '(recipes ADR-0003, FE-17)', (tester) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    router.go(MealsRoute.recipePathFor(Fixtures.householdId, 'bobotie'));
    await settle(tester);
    recipes.emitCatalogue([RecipeFixtures.bobotie]);
    recipes.emitOwn(const []);
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(RecipeScreen), findsOneWidget);
    // Under the photo, so further down than the test's surface shows.
    expect(
      find.text(RecipeFixtures.bobotie.name, skipOffstage: false),
      findsWidgets,
    );
  });

  testWidgets('every one of the family\'s own recipes has a list of its own, '
      'which a link straight there leaves for the recipes', (tester) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    router.go(MealsRoute.ourRecipesPathFor(Fixtures.householdId));
    await settle(tester);
    recipes.emitCatalogue([RecipeFixtures.bobotie]);
    recipes.emitOwn([RecipeFixtures.own()]);
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(OurRecipesScreen), findsOneWidget);
    expect(find.byType(RecipeScreen), findsNothing);
    expect(find.text(RecipeFixtures.own().name), findsOneWidget);
    expect(find.text(RecipeFixtures.bobotie.name), findsNothing);

    await tester.tap(find.byTooltip(AppCopy.back));
    await settle(tester);
    expect(find.byType(OurRecipesScreen), findsNothing);
    expect(find.byType(MealsScreen), findsOneWidget);
  });

  testWidgets('adding a recipe has its own address, ahead of any recipe\'s '
      '(recipes ADR-0007)', (tester) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    router.go(MealsRoute.newRecipePathFor(Fixtures.householdId));
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(RecipeBuilderScreen), findsOneWidget);
    expect(find.byType(RecipeScreen), findsNothing);
    expect(find.text(OwnRecipeCopy.newTitle), findsOneWidget);
  });

  testWidgets('editing an own recipe waits for it, then opens on it '
      '(recipes ADR-0007)', (tester) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    router.go(
      MealsRoute.editRecipePathFor(
        Fixtures.householdId,
        RecipeFixtures.ownRecipeId,
      ),
    );
    await settle(tester);
    expect(find.byType(RecipeBuilderScreen), findsNothing);

    recipes.emitCatalogue([RecipeFixtures.bobotie]);
    recipes.emitOwn([RecipeFixtures.own()]);
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(RecipeBuilderScreen), findsOneWidget);
    expect(find.text(RecipeFixtures.own().name), findsWidgets);
  });

  testWidgets('a catalogue recipe has nothing to edit', (tester) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    router.go(MealsRoute.editRecipePathFor(Fixtures.householdId, 'bobotie'));
    await settle(tester);
    recipes.emitCatalogue([RecipeFixtures.bobotie]);
    recipes.emitOwn(const []);
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(RecipeBuilderScreen), findsNothing);
    expect(find.text(RecipeCopy.missingTitle), findsOneWidget);
  });

  testWidgets('picking a recipe for a slot hands the recipe back to the week', (
    tester,
  ) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);
    router.go(MealsRoute.pathFor(Fixtures.householdId, view: MealsView.week));
    await settle(tester);

    Recipe? picked;
    unawaited(
      router
          .push<Recipe>(
            MealsRoute.pickPathFor(
              Fixtures.householdId,
              slot: MealSlot.dinner,
              day: CalendarDate(2026, 9, 15),
            ),
          )
          .then((recipe) => picked = recipe),
    );
    await settle(tester);
    recipes.emitCatalogue([RecipeFixtures.bobotie]);
    recipes.emitOwn(const []);
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(RecipePickerScreen), findsOneWidget);
    final card = find.text(RecipeFixtures.bobotie.name).first;
    await tester.ensureVisible(card);
    await settle(tester);
    await tester.tap(card);
    await settle(tester);

    expect(picked, RecipeFixtures.bobotie);
    expect(find.byType(RecipePickerScreen), findsNothing);
    expect(find.byType(MealsScreen), findsOneWidget);
  });

  testWidgets('a pick link without its slot lands on the week', (tester) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    router.go(
      '${HouseholdRoute.pathFor(Fixtures.householdId, HouseholdTab.meals)}'
      '/${MealsRoute.pickSegment}',
    );
    await settle(tester);

    expect(find.byType(RecipePickerScreen), findsNothing);
    expect(find.byType(MealsScreen), findsOneWidget);
  });

  testWidgets('and so does the household screen under the shell', (
    tester,
  ) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    router.go(
      HouseholdRoute.pathFor(
        Fixtures.householdId,
        HouseholdTab.week,
      ).replaceAll(HouseholdTab.week.segment, 'household'),
    );
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(HouseholdScreen), findsOneWidget);
  });

  testWidgets('opening a household counts it as used today', (tester) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);
    router.go(HouseholdRoute.pathFor(Fixtures.householdId, HouseholdTab.week));
    await settle(tester);

    expect(activity.recorded, [Fixtures.householdId]);
  });

  testWidgets(
    'the Beta numbers screen builds, with the controller it asks for',
    (tester) async {
      await pumpApp(tester);
      await signInWithAHousehold(tester);

      router.go(BetaNumbersScreen.path);
      await settle(tester);

      expect(tester.takeException(), isNull);
      expect(find.byType(BetaNumbersScreen), findsOneWidget);
    },
  );

  // design-system ADR-0022: Household and Profiles are People's two tabs,
  // across two shells, and back from either lands on More.
  testWidgets('People switches between its tabs, and back lands on More', (
    tester,
  ) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);
    router.go(HouseholdRoute.pathFor(Fixtures.householdId, HouseholdTab.more));
    await settle(tester);

    unawaited(
      router.push(HouseholdRoute.householdPathFor(Fixtures.householdId)),
    );
    await settle(tester);
    expect(find.byType(HouseholdScreen), findsOneWidget);

    await tester.tap(find.text(MoreCopy.peopleProfiles));
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.byType(FamilyScreen), findsOneWidget);
    expect(find.byType(HouseholdScreen), findsNothing);

    await tester.tap(find.text(MoreCopy.peopleHousehold));
    await settle(tester);
    expect(find.byType(HouseholdScreen), findsOneWidget);
    expect(find.byType(FamilyScreen), findsNothing);

    router.pop();
    await settle(tester);
    expect(find.byType(HouseholdMoreScreen), findsOneWidget);
    expect(find.byType(HouseholdScreen), findsNothing);
  });

  // family-profiles: the family and a profile under their own shell.
  testWidgets('the family and a profile build, with both controllers', (
    tester,
  ) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    router.go(FamilyRoute.pathFor(Fixtures.householdId));
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.byType(FamilyScreen), findsOneWidget);

    router.go(
      FamilyRoute.memberPathFor(Fixtures.householdId, Fixtures.kidMemberId),
    );
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.byType(FamilyMemberScreen), findsOneWidget);
    expect(familyProfiles.healthWatched, [
      Fixtures.kidMemberId,
    ], reason: 'an admin reads the medication of the person the route names');
  });

  // design-system ADR-0009: the household opens on Today.
  testWidgets('a household opens on Today', (tester) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(TodayScreen), findsOneWidget);
  });

  // Both came from the crash report: a grant that opened while Today was on
  // screen drew a section whose controller the route had never made.
  testWidgets('Today follows a grant that opens while it is on screen', (
    tester,
  ) async {
    Household householdWith(AccessLevel level) => Fixtures.helperView(
      AccessGrant({HouseholdArea.calendar: level, HouseholdArea.todos: level}),
    ).household;

    await pumpApp(tester);
    auth.emit(
      const AuthUser(uid: Fixtures.thandiUid, email: 'thandi@nestprep.test'),
    );
    await settle(tester);
    accounts.emit(
      const Account(
        id: Fixtures.thandiUid,
        displayName: 'Thandi',
        householdIds: [Fixtures.householdId],
        activeHouseholdId: Fixtures.householdId,
      ),
    );
    await settle(tester);
    households.emitHousehold(householdWith(AccessLevel.none));
    households.emitMembers([Fixtures.sam, Fixtures.thandi, Fixtures.kid]);
    await settle(tester);
    expect(find.byType(TodayScreen), findsOneWidget);
    expect(find.byType(TodayTodoSection), findsNothing);

    households.emitHousehold(householdWith(AccessLevel.view));
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(find.byType(TodayAgendaSection), findsOneWidget);
    expect(find.byType(TodayTodoSection), findsOneWidget);
  });

  // The household's first examples were never written when this threw: the
  // session moves the router on before the create call has answered.
  testWidgets('a household made at the gate gets its examples after the gate '
      'has left the screen', (tester) async {
    await pumpApp(tester);
    auth.emit(const AuthUser(uid: Fixtures.samUid, email: 'sam@nestprep.test'));
    await settle(tester);
    accounts.emit(const Account(id: Fixtures.samUid, displayName: 'Sam'));
    await settle(tester);
    expect(find.byType(HouseholdGateScreen), findsOneWidget);

    directory.gate = Completer<void>();
    final creating = tester
        .element(find.byType(HouseholdGateScreen))
        .read<HouseholdGateController>()
        .createHousehold(householdName: 'The Parkers', myName: 'Sam');
    await tester.pump();
    accounts.emit(
      const Account(
        id: Fixtures.samUid,
        displayName: 'Sam',
        householdIds: [Fixtures.householdId],
        activeHouseholdId: Fixtures.householdId,
      ),
    );
    await settle(tester);
    expect(find.byType(HouseholdGateScreen), findsNothing);

    directory.gate!.complete();
    await tester.runAsync(() => creating);
    await settle(tester);

    expect(tester.takeException(), isNull);
    expect(starterContent.seeded.single.householdId, 'h-new');
  });

  testWidgets(
    'the prep list, the library and sharing build under the lunch shell',
    (tester) async {
      await pumpApp(tester);
      await signInWithAHousehold(tester);

      router.go(LunchRoute.prepPathFor(Fixtures.householdId));
      await settle(tester);
      expect(tester.takeException(), isNull);
      expect(find.byType(LunchPrepScreen), findsOneWidget);

      router.go(LunchRoute.libraryPathFor(Fixtures.householdId));
      await settle(tester);
      expect(tester.takeException(), isNull);
      expect(find.byType(LunchLibraryScreen), findsOneWidget);

      router.go(LunchRoute.sharePathFor(Fixtures.householdId));
      await settle(tester);
      expect(tester.takeException(), isNull);
      expect(find.byType(LunchShareScreen), findsOneWidget);
    },
  );

  // co-parenting (household ADR-0004): every two-homes screen builds from
  // the route table, each with the controller it asks for.
  testWidgets('the two-homes screens build, with their controllers', (
    tester,
  ) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    const id = Fixtures.householdId;
    for (final (path, screen) in [
      (TwoHomesRoute.pathFor(id), TwoHomesScreen),
      (TwoHomesRoute.setupPathFor(id), LinkSetupScreen),
      (TwoHomesRoute.joinPathFor(id), JoinLinkScreen),
      (TwoHomesRoute.privacyPathFor(id), PrivacyScreen),
      (TwoHomesRoute.linkPathFor(id, 'link-sam'), LinkScreen),
      (TwoHomesRoute.schedulePathFor(id, 'link-sam'), ScheduleRequestScreen),
      (
        TwoHomesRoute.handoverPathFor(
          id,
          'link-sam',
          CalendarDate(2026, 10, 2),
        ),
        HandoverScreen,
      ),
    ]) {
      router.go(path);
      await settle(tester);
      expect(tester.takeException(), isNull, reason: path);
      expect(find.byType(screen), findsOneWidget, reason: path);
    }
  });

  // household ADR-0005: a tapped invite link opens on the household it
  // offers, and joining hands the person back to the app.
  testWidgets('an invite link opens the join screen, and joining moves on', (
    tester,
  ) async {
    await pumpApp(tester);
    await signInWithAHousehold(tester);

    links.add(Uri.parse('https://nestprep-643b7.web.app/invite/abcd2345'));
    await settle(tester);
    expect(tester.takeException(), isNull);
    expect(find.byType(JoinInviteScreen), findsOneWidget);
    expect(find.text(AccessCopy.inviteLinkTitle('The Parkers')), findsWidgets);

    await tester.tap(
      find.widgetWithText(
        NestButton,
        AccessCopy.inviteLinkTitle('The Parkers'),
      ),
    );
    await settle(tester);
    expect(directory.redeemed, ['ABCD2345']);
    expect(pendingInvite.code, isNull);
    expect(find.byType(JoinInviteScreen), findsNothing);
  });

  // household ADR-0011: holding an invite while signed out is its own way
  // in, which names the household and makes the account in place.
  testWidgets('signed out, a link opens the invite on its first step', (
    tester,
  ) async {
    await pumpApp(tester);
    auth.emit(null);
    await settle(tester);

    links.add(Uri.parse('nestprep://invite/ABCD2345'));
    await settle(tester);
    expect(find.byType(InviteWelcomeScreen), findsOneWidget);
    expect(directory.previewed, ['ABCD2345']);
    expect(
      find.text(AccessCopy.inviteLinkTitle('The Parkers')),
      findsOneWidget,
    );
    expect(
      find.text(AppCopy.onboardingStep(1, 3, AppCopy.stepAccount)),
      findsOneWidget,
    );

    router.go(SignInScreen.path);
    await settle(tester);
    expect(
      find.byType(InviteWelcomeScreen),
      findsOneWidget,
      reason: 'the sign-in screen is not where an invited person starts',
    );

    await signInWithAHousehold(tester);
    expect(find.byType(JoinInviteScreen), findsOneWidget);
    expect(
      find.text(AppCopy.onboardingStep(3, 3, AppCopy.stepJoin)),
      findsNothing,
      reason: 'somebody already in a household is not onboarding',
    );
  });

  testWidgets('signed out, a typed invite code opens the same first step', (
    tester,
  ) async {
    await pumpApp(tester);
    auth.emit(null);
    await settle(tester);

    await tester.ensureVisible(find.text(AppCopy.codeWayIn));
    await tester.tap(find.text(AppCopy.codeWayIn));
    await settle(tester);
    await tester.enterText(
      find.descendant(
        of: find.byType(CodeWayInSheet),
        matching: find.byType(TextField),
      ),
      'abcd2345',
    );
    await tester.pump();
    await tester.testTextInput.receiveAction(TextInputAction.done);
    await settle(tester);

    expect(pendingInvite.code, 'ABCD2345');
    expect(find.byType(CodeWayInSheet), findsNothing);
    expect(find.byType(InviteWelcomeScreen), findsOneWidget);
  });

  testWidgets('an account made on the first step lands on joining, step 3', (
    tester,
  ) async {
    await pumpApp(tester);
    auth.emit(null);
    await settle(tester);
    links.add(Uri.parse('nestprep://invite/ABCD2345'));
    await settle(tester);

    final fields = find.descendant(
      of: find.byType(InviteWelcomeScreen),
      matching: find.byType(TextField),
    );
    await tester.enterText(fields.at(0), 'Thandi');
    await tester.enterText(fields.at(1), 'thandi@nestprep.test');
    await tester.enterText(fields.at(2), 'nestprep-8');
    await tester.pump();
    final create = find.widgetWithText(NestButton, AppCopy.registerSubmit);
    await tester.ensureVisible(create);
    await tester.tap(create);
    await settle(tester);
    expect(auth.registrations, ['thandi@nestprep.test']);

    accounts.emit(
      const Account(id: 'uid-thandi@nestprep.test', displayName: 'Thandi'),
    );
    await settle(tester);
    expect(find.byType(JoinInviteScreen), findsOneWidget);
    expect(
      find.text(AppCopy.onboardingStep(3, 3, AppCopy.stepJoin)),
      findsOneWidget,
    );
  });

  testWidgets('not now on the first step drops the invite for sign-in', (
    tester,
  ) async {
    await pumpApp(tester);
    auth.emit(null);
    await settle(tester);
    links.add(Uri.parse('nestprep://invite/ABCD2345'));
    await settle(tester);

    final notNow = find.widgetWithText(NestButton, AccessCopy.inviteLinkNotNow);
    await tester.ensureVisible(notNow);
    await tester.tap(notNow);
    await settle(tester);

    expect(pendingInvite.code, isNull);
    expect(find.byType(SignInScreen), findsOneWidget);
  });

  group('a free household over four people (subscriptions ADR-0008)', () {
    const id = Fixtures.householdId;
    final home = HouseholdRoute.homeFor(id);
    final five = [
      Fixtures.sam,
      Fixtures.thandi,
      Fixtures.kid,
      Fixtures.kid.copyWith(id: 'm-lulu', displayName: 'Lulu'),
      Fixtures.kid.copyWith(id: 'm-gogo', displayName: 'Gogo'),
    ];

    Future<void> openWith(WidgetTester tester, List<Member> members) async {
      await signInWithAHousehold(tester);
      households.emitMembers(members);
      await settle(tester);
    }

    testWidgets('is stopped on Today and on every tab', (tester) async {
      await pumpApp(tester, subscriptions: SubscriptionHarness());
      await openWith(tester, five);

      expect(router.state.uri.path, home);
      expect(find.byType(HouseholdOverLimitScreen), findsOneWidget);
      expect(find.byType(TodayScreen), findsNothing);
      expect(find.text(AccessCopy.overLimitBody(5)), findsOneWidget);

      for (final tab in [
        HouseholdTab.week,
        HouseholdTab.todos,
        HouseholdTab.more,
      ]) {
        router.go(HouseholdRoute.pathFor(id, tab));
        await settle(tester);
        expect(tester.takeException(), isNull, reason: tab.name);
        expect(find.byType(HouseholdOverLimitScreen), findsOneWidget);
      }
    });

    testWidgets('the system back button on the stop does not throw', (
      tester,
    ) async {
      await pumpApp(tester, subscriptions: SubscriptionHarness());
      await openWith(tester, five);
      expect(find.byType(HouseholdOverLimitScreen), findsOneWidget);

      await tester.binding.handlePopRoute();
      await settle(tester);

      expect(tester.takeException(), isNull);
      expect(find.byType(HouseholdOverLimitScreen), findsOneWidget);
    });

    testWidgets('still reaches the people screen and the plan', (tester) async {
      await pumpApp(tester, subscriptions: SubscriptionHarness());
      await openWith(tester, five);

      router.go(HouseholdRoute.householdPathFor(id));
      await settle(tester);
      expect(find.byType(HouseholdScreen), findsOneWidget);
      expect(find.byType(HouseholdOverLimitScreen), findsNothing);

      router.go(SubscriptionRoute.pathFor(id));
      await settle(tester);
      expect(tester.takeException(), isNull);
      expect(find.byType(PlanScreen), findsOneWidget);
      expect(find.byType(HouseholdOverLimitScreen), findsNothing);
    });

    testWidgets('Manage household opens the people screen, and back from it '
        'is the stop again', (tester) async {
      await pumpApp(tester, subscriptions: SubscriptionHarness());
      await openWith(tester, five);

      await tester.tap(find.text(AccessCopy.overLimitManage));
      await settle(tester);
      expect(find.byType(HouseholdScreen), findsOneWidget);

      router.pop();
      await settle(tester);
      expect(find.byType(HouseholdOverLimitScreen), findsOneWidget);
    });

    testWidgets('carries on by itself the moment somebody is removed', (
      tester,
    ) async {
      await pumpApp(tester, subscriptions: SubscriptionHarness());
      await openWith(tester, five);
      expect(find.byType(HouseholdOverLimitScreen), findsOneWidget);

      households.emitMembers(five.sublist(0, 4));
      await settle(tester);
      expect(tester.takeException(), isNull);
      expect(find.byType(HouseholdOverLimitScreen), findsNothing);
      expect(find.byType(TodayScreen), findsOneWidget);
    });

    testWidgets('and the moment Premium starts', (tester) async {
      final subscriptions = SubscriptionHarness();
      await pumpApp(tester, subscriptions: subscriptions);
      await openWith(tester, five);
      expect(find.byType(HouseholdOverLimitScreen), findsOneWidget);

      subscriptions.entitlements.emit(premium());
      await settle(tester);
      expect(find.byType(HouseholdOverLimitScreen), findsNothing);
      expect(find.byType(TodayScreen), findsOneWidget);
    });

    testWidgets('a Premium household of five is never stopped', (tester) async {
      await pumpApp(tester);
      await openWith(tester, five);
      expect(find.byType(HouseholdOverLimitScreen), findsNothing);
      expect(find.byType(TodayScreen), findsOneWidget);
    });

    testWidgets('a free household of four is not either', (tester) async {
      await pumpApp(tester, subscriptions: SubscriptionHarness());
      await openWith(tester, five.sublist(0, 4));
      expect(find.byType(HouseholdOverLimitScreen), findsNothing);
      expect(find.byType(TodayScreen), findsOneWidget);
    });
  });
}

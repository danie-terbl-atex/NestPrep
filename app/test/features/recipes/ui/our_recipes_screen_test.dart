import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:nestprep/app/meals_route.dart';
import 'package:nestprep/app/meals_routes.dart';
import 'package:nestprep/design/nest_kit.dart';
import 'package:nestprep/features/lunch_box/data/lunch_repository.dart';
import 'package:nestprep/features/meal_planning/data/meal_repository.dart';
import 'package:nestprep/features/meal_planning/model/meals_view.dart';
import 'package:nestprep/features/meal_planning/model/week_plan.dart';
import 'package:nestprep/features/meal_planning/ui/meals_screen.dart';
import 'package:nestprep/features/recipes/data/recipe_photo_source.dart';
import 'package:nestprep/features/recipes/data/recipe_repository.dart';
import 'package:nestprep/features/recipes/model/recipe.dart';
import 'package:nestprep/features/recipes/model/recipe_shelf.dart';
import 'package:nestprep/features/recipes/ui/our_recipes_screen.dart';
import 'package:nestprep/features/recipes/ui/own_recipe_list_row.dart';
import 'package:nestprep/features/recipes/ui/own_recipes_entry.dart';
import 'package:nestprep/features/recipes/ui/recipe_card.dart';
import 'package:nestprep/features/recipes/ui/recipe_picker_screen.dart';
import 'package:nestprep/shared/copy/app_copy.dart';
import 'package:nestprep/shared/failure/app_failure.dart';
import 'package:nestprep/shared/time/calendar_date.dart';
import 'package:provider/provider.dart';
import 'package:timezone/data/latest.dart' as tz_data;

import '../../../support/fake_lunch_repository.dart';
import '../../../support/fake_recipe_photos.dart';
import '../../../support/household_fixtures.dart';
import '../../../support/premium_entitlement.dart';
import '../../../support/pump_screen.dart';
import '../../../support/recipe_fixtures.dart';
import '../../../support/recipe_harness.dart';

void main() {
  setUpAll(tz_data.initializeTimeZones);

  late RecipeHarness harness;
  late List<String> opened;
  late List<String> heroTags;
  late int backs;

  setUp(() {
    harness = RecipeHarness(ownRecipesOf: Fixtures.householdId);
    opened = [];
    heroTags = [];
    backs = 0;
  });

  tearDown(() => harness.close());

  String two(int number) => '$number'.padLeft(2, '0');
  final family = [
    for (var number = 1; number <= 15; number++)
      RecipeFixtures.own(
        id: 'own-${'$number'.padLeft(20, '0')}',
        name: 'Family dish ${two(number)}',
      ),
  ];

  void phone(WidgetTester tester, {double width = 390}) {
    tester.view.physicalSize = Size(width * 3, 844 * 3);
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
  }

  Future<void> deliver(WidgetTester tester, List<Recipe> own) async {
    harness.recipes.emitCatalogue(RecipeFixtures.catalogue);
    harness.recipes.emitOwn(own);
    await tester.pumpAndSettle();
  }

  group('the screen', () {
    Future<void> pump(
      WidgetTester tester, {
      Brightness brightness = Brightness.light,
      double scale = 1,
    }) => pumpScreen(
      tester,
      OurRecipesScreen(
        onOpen: (recipe, heroTag) {
          opened.add(recipe.id);
          heroTags.add(heroTag);
        },
        onBack: () => backs++,
        addEntry: OwnRecipesEntry(
          onOpenBuilder: (_) {},
          onImport: (_) {},
          onImportPdf: () {},
        ),
      ),
      providers: [...harness.providers, premiumEntitlementProvider()],
      brightness: brightness,
      textScale: scale,
    );

    testWidgets('holds the layout while the recipes load', (tester) async {
      phone(tester);
      await pump(tester);
      await tester.pump();

      expect(find.text(RecipeCopy.shelf(RecipeShelfKind.ours)), findsOne);
      expect(find.byType(NestSkeleton), findsWidgets);
      expect(find.byType(OwnRecipeListRow), findsNothing);
    });

    testWidgets('a failed read says so, and retries', (tester) async {
      phone(tester);
      await pump(tester);
      harness.recipes.failCatalogueWith(const UnavailableFailure());
      await tester.pumpAndSettle();

      expect(
        find.text(AppCopy.failure(const UnavailableFailure())),
        findsOneWidget,
      );
      await tester.tap(find.text(AppCopy.retry));
      await tester.pump();
      expect(harness.recipes.catalogueListens, 2);
    });

    testWidgets('own recipes that cannot be read are said over the list', (
      tester,
    ) async {
      phone(tester);
      await pump(tester);
      harness.recipes.emitCatalogue(RecipeFixtures.catalogue);
      harness.recipes.failOwnWith(const UnavailableFailure());
      await tester.pumpAndSettle();

      expect(find.text(OwnRecipeCopy.unreadable), findsOneWidget);
      expect(find.text(RecipeCopy.oursEmptyTitle), findsNothing);
      await tester.tap(find.text(AppCopy.retry));
      await tester.pump();
      expect(harness.recipes.ownListens, hasLength(2));
    });

    testWidgets('with none yet it says where they will be, beside Add', (
      tester,
    ) async {
      phone(tester);
      await pump(tester);
      await deliver(tester, const []);

      expect(find.text(RecipeCopy.oursEmptyTitle), findsOneWidget);
      expect(find.byKey(const ValueKey('own-recipes-add')), findsOneWidget);
    });

    testWidgets('lists every one of fifteen, and none of NestPrep’s', (
      tester,
    ) async {
      phone(tester);
      await pump(tester);
      await deliver(tester, family);

      for (final recipe in family) {
        await tester.scrollUntilVisible(find.text(recipe.name), 200);
        expect(find.text(recipe.name), findsOneWidget);
      }
      expect(find.text(RecipeFixtures.bobotie.name), findsNothing);
    });

    testWidgets('a row is one label, and opens its recipe from its photo', (
      tester,
    ) async {
      phone(tester);
      await pump(tester);
      await deliver(tester, family);

      final first = family.first;
      expect(
        find.bySemanticsLabel(
          RecipeCopy.cardLabel(
            name: first.name,
            minutes: first.totalMinutes,
            servings: first.servings,
          ),
        ),
        findsOneWidget,
      );
      await tester.tap(find.text(first.name));
      expect(opened, [first.id]);
      expect(heroTags, [
        RecipeCard.heroTagFor(OwnRecipeListRow.place, first.id),
      ]);
      expect(
        find.byWidgetPredicate(
          (widget) => widget is Hero && widget.tag == heroTags.single,
        ),
        findsOneWidget,
      );
    });

    testWidgets('back is the route’s', (tester) async {
      phone(tester);
      await pump(tester);
      await deliver(tester, family);

      await tester.tap(find.byTooltip(AppCopy.back));
      expect(backs, 1);
    });

    testWidgets('renders in dark and at 200% text on a 360-wide phone', (
      tester,
    ) async {
      phone(tester, width: 360);
      await pump(tester, brightness: Brightness.dark, scale: 2);
      await deliver(tester, family);
      await tester.scrollUntilVisible(find.text(family.last.name), 300);
      await tester.pumpAndSettle();

      expect(tester.takeException(), isNull);
    });
  });

  group('the shelf', () {
    Future<void> shelfInView(WidgetTester tester) async {
      await tester.scrollUntilVisible(
        find.text(RecipeCopy.shelf(RecipeShelfKind.ours)),
        300,
        scrollable: find.byType(Scrollable).first,
      );
      await tester.pumpAndSettle();
    }

    testWidgets('on the Meals tab it offers all fifteen, at 200% text too', (
      tester,
    ) async {
      phone(tester, width: 360);
      var seen = 0;
      await pumpScreen(
        tester,
        MealsScreen(
          view: MealsView.recipes,
          onSelectView: (_) {},
          onSelectTab: (_) {},
          onPickRecipe: (_, _) async => null,
          onOpenRecipe: (_, {heroTag}) {},
          onSeeOurRecipes: () => seen++,
        ),
        providers: [...harness.providers, premiumEntitlementProvider()],
        brightness: Brightness.dark,
        textScale: 2,
      );
      await deliver(tester, family);
      await shelfInView(tester);

      expect(tester.takeException(), isNull);
      await tester.tap(find.text(RecipeCopy.seeAll(15)));
      expect(seen, 1);
    });

    testWidgets('picking a recipe for a slot has no See all', (tester) async {
      phone(tester);
      await pumpScreen(
        tester,
        RecipePickerScreen(
          slot: MealSlot.dinner,
          day: CalendarDate(2026, 10, 22),
          today: CalendarDate(2026, 10, 22),
          onPick: (_) {},
          onBack: () {},
        ),
        providers: harness.providers,
      );
      await deliver(tester, family);
      await shelfInView(tester);

      expect(find.text(RecipeCopy.seeAll(15)), findsNothing);
    });

    testWidgets('See all opens the list at its own address', (tester) async {
      phone(tester);
      final lunches = FakeLunchRepository();
      addTearDown(lunches.close);
      final router = GoRouter(
        initialLocation: MealsRoute.pathFor(Fixtures.householdId),
        routes: [mealsRoutes()],
      );
      addTearDown(router.dispose);
      await pumpRouter(
        tester,
        router: router,
        providers: [
          Provider<RecipeRepository>.value(value: harness.recipes),
          Provider<RecipePhotoSource>.value(value: FakeRecipePhotoSource()),
          Provider<MealRepository>.value(value: harness.meals),
          Provider<LunchRepository>.value(value: lunches),
          premiumEntitlementProvider(),
        ],
      );
      await tester.pump();
      await deliver(tester, family);
      await shelfInView(tester);

      await tester.tap(find.text(RecipeCopy.seeAll(15)));
      await tester.pumpAndSettle();

      expect(find.byType(OurRecipesScreen), findsOneWidget);
      expect(
        router.state.matchedLocation,
        MealsRoute.ourRecipesPathFor(Fixtures.householdId),
      );

      await tester.tap(find.byTooltip(AppCopy.back));
      await tester.pumpAndSettle();
      expect(find.byType(OurRecipesScreen), findsNothing);
      expect(find.byType(MealsScreen), findsOneWidget);
    });
  });
}

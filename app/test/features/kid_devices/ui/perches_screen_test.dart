import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/features/kid_devices/data/perch_directory.dart';
import 'package:nestprep/features/kid_devices/model/perch.dart';
import 'package:nestprep/features/kid_devices/model/perch_sleep.dart';
import 'package:nestprep/features/kid_devices/state/perches_controller.dart';
import 'package:nestprep/features/kid_devices/ui/perches_screen.dart';
import 'package:nestprep/features/photo_frames/ui/frame_scanner.dart';
import 'package:nestprep/shared/copy/app_copy.dart';
import 'package:nestprep/shared/failure/app_failure.dart';
import 'package:nestprep/shared/format/nest_dates.dart';
import 'package:provider/provider.dart';

import '../../../support/fake_perches.dart';
import '../../../support/fake_photo_frames.dart';
import '../../../support/household_fixtures.dart';
import '../../../support/pump_screen.dart';

void main() {
  late FakePerchRepository repository;
  late PerchesController controller;

  setUp(() {
    repository = FakePerchRepository();
    controller = PerchesController(
      perchRepository: repository,
      householdId: Fixtures.householdId,
      members: PerchFixtures.family,
    );
  });

  tearDown(() async {
    controller.dispose();
    await repository.close();
  });

  Finder inSheet(Finder finder) =>
      find.descendant(of: find.byType(BottomSheet), matching: finder);

  Future<void> pump(
    WidgetTester tester, {
    Brightness brightness = Brightness.light,
    double scale = 1,
    Size size = const Size(420, 1600),
  }) async {
    tester.view.physicalSize = size * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await pumpScreen(
      tester,
      const PerchesScreen(),
      providers: [
        ChangeNotifierProvider<PerchesController>.value(value: controller),
        Provider<PerchDirectory>.value(value: FakePerchDirectory()),
        Provider<FrameScanner>.value(value: FakeFrameScanner()),
      ],
      brightness: brightness,
      textScale: scale,
    );
  }

  Future<void> emit(WidgetTester tester, List<Perch> perches) async {
    repository.emit(perches);
    await tester.pumpAndSettle();
  }

  Future<void> open(WidgetTester tester, String name) async {
    await tester.scrollUntilVisible(find.text(name), 200);
    await tester.pumpAndSettle();
    await tester.tap(find.text(name));
    await tester.pumpAndSettle();
  }

  Future<void> tapInSheet(WidgetTester tester, String text) async {
    await tester.ensureVisible(inSheet(find.text(text)));
    await tester.pumpAndSettle();
    await tester.tap(inSheet(find.text(text)));
    await tester.pumpAndSettle();
  }

  Future<void> pickTime(WidgetTester tester, String hour, String minute) async {
    await tester.tap(find.byIcon(Icons.keyboard_outlined));
    await tester.pumpAndSettle();
    final fields = find.descendant(
      of: find.byType(TimePickerDialog),
      matching: find.byType(TextFormField),
    );
    await tester.enterText(fields.at(0), hour);
    await tester.enterText(fields.at(1), minute);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();
  }

  testWidgets('with none, says how to link one', (tester) async {
    await pump(tester);
    await emit(tester, const []);
    expect(find.text(PerchCopy.emptyTitle), findsOneWidget);
    expect(find.text(PerchCopy.link), findsOneWidget);
  });

  testWidgets('each Perch shows its child, their bedtimes and when it was '
      'last heard from', (tester) async {
    await pump(tester);
    await emit(tester, [
      PerchFixtures.perch(
        lastSeenAt: PerchFixtures.now.subtract(const Duration(minutes: 5)),
      ),
      PerchFixtures.perch(
        id: 'perch-gone',
        name: 'Spare Perch',
        memberId: 'm-left',
      ),
    ]);

    expect(find.text('Kid’s Perch'), findsOneWidget);
    expect(
      find.text(
        '${Fixtures.kid.displayName} · '
        '${PerchCopy.sleepSummary('19:30', '06:30')}',
      ),
      findsOneWidget,
    );
    expect(
      find.text(PerchCopy.seen(NestDates.ago(const Duration(minutes: 5)))),
      findsOneWidget,
    );
    expect(
      find.textContaining(PerchCopy.childGone),
      findsOneWidget,
      reason: 'a child who has left is said, not guessed',
    );
    expect(find.text(PerchCopy.notHeardSinceLinked), findsOneWidget);
  });

  testWidgets('renaming it and moving its bedtimes saves both, as minutes', (
    tester,
  ) async {
    await pump(tester);
    await emit(tester, [PerchFixtures.perch()]);
    await open(tester, 'Kid’s Perch');

    expect(inSheet(find.text('19:00')), findsOneWidget);
    expect(inSheet(find.text('19:30')), findsOneWidget);
    expect(inSheet(find.text('06:30')), findsOneWidget);

    await tester.enterText(inSheet(find.byType(TextField)), ' Night light ');
    await tapInSheet(tester, PerchCopy.wake);
    await pickTime(tester, '7', '15');
    expect(inSheet(find.text('07:15')), findsOneWidget);

    await tapInSheet(tester, PerchCopy.save);
    expect(repository.updated.single, (
      perchId: 'perch-kid',
      name: 'Night light',
      sleep: const PerchSleep(windDown: 1140, lightsOut: 1170, wake: 435),
    ));
    expect(find.byType(BottomSheet), findsNothing);
  });

  testWidgets('an empty name cannot be saved', (tester) async {
    await pump(tester);
    await emit(tester, [PerchFixtures.perch()]);
    await open(tester, 'Kid’s Perch');
    await tester.enterText(inSheet(find.byType(TextField)), '   ');
    await tester.pumpAndSettle();
    await tapInSheet(tester, PerchCopy.save);
    expect(repository.updated, isEmpty);
  });

  testWidgets('unlinking asks first, then deletes it', (tester) async {
    await pump(tester);
    await emit(tester, [PerchFixtures.perch()]);
    await open(tester, 'Kid’s Perch');

    await tapInSheet(tester, PerchCopy.unlink);
    expect(find.text(PerchCopy.unlinkBody('Kid’s Perch')), findsOneWidget);
    await tester.tap(find.text(PerchCopy.keep));
    await tester.pumpAndSettle();
    expect(repository.unlinked, isEmpty);

    await tapInSheet(tester, PerchCopy.unlink);
    await tester.tap(find.text(PerchCopy.unlink).last);
    await tester.pumpAndSettle();
    expect(repository.unlinked, ['perch-kid']);
    expect(find.byType(BottomSheet), findsNothing);
  });

  testWidgets('a refused save stays open and says why', (tester) async {
    repository.failWrites = const PermissionDeniedFailure();
    await pump(tester);
    await emit(tester, [PerchFixtures.perch()]);
    await open(tester, 'Kid’s Perch');
    await tapInSheet(tester, PerchCopy.save);

    expect(
      inSheet(find.text(AppCopy.failure(const PermissionDeniedFailure()))),
      findsOneWidget,
    );
  });

  testWidgets('survives dark at 200% text on a 360-wide phone', (tester) async {
    await pump(
      tester,
      brightness: Brightness.dark,
      scale: 2,
      size: const Size(360, 800),
    );
    await emit(tester, [
      PerchFixtures.perch(
        name: 'The Perch beside the bunk bed',
        lastSeenAt: PerchFixtures.now.subtract(const Duration(days: 2)),
      ),
    ]);
    expect(tester.takeException(), isNull);

    await open(tester, 'The Perch beside the bunk bed');
    await tester.ensureVisible(inSheet(find.text(PerchCopy.unlink)));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}

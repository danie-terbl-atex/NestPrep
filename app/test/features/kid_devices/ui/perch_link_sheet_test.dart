import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/design/nest_kit.dart';
import 'package:nestprep/features/household/model/member.dart';
import 'package:nestprep/features/kid_devices/data/perch_directory.dart';
import 'package:nestprep/features/kid_devices/model/perch.dart';
import 'package:nestprep/features/kid_devices/state/perches_controller.dart';
import 'package:nestprep/features/kid_devices/ui/perches_screen.dart';
import 'package:nestprep/features/photo_frames/ui/frame_scanner.dart';
import 'package:nestprep/shared/copy/app_copy.dart';
import 'package:nestprep/shared/failure/app_failure.dart';
import 'package:provider/provider.dart';

import '../../../support/fake_perches.dart';
import '../../../support/fake_photo_frames.dart';
import '../../../support/household_fixtures.dart';
import '../../../support/pump_screen.dart';

void main() {
  late FakePerchRepository repository;
  late FakePerchDirectory directory;
  late FakeFrameScanner scanner;
  late PerchesController controller;

  void build({List<Member>? members}) {
    controller = PerchesController(
      perchRepository: repository,
      householdId: Fixtures.householdId,
      members: members ?? PerchFixtures.family,
    );
  }

  setUp(() {
    repository = FakePerchRepository();
    directory = FakePerchDirectory();
    scanner = FakeFrameScanner();
    build();
  });

  tearDown(() async {
    controller.dispose();
    await repository.close();
  });

  Finder inSheet(Finder finder) =>
      find.descendant(of: find.byType(BottomSheet), matching: finder);

  Future<void> openSheet(
    WidgetTester tester, {
    List<Perch> perches = const [],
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
        Provider<PerchDirectory>.value(value: directory),
        Provider<FrameScanner>.value(value: scanner),
      ],
      brightness: brightness,
      textScale: scale,
    );
    repository.emit(perches);
    await tester.pumpAndSettle();
    await tester.scrollUntilVisible(find.text(PerchCopy.link), 200);
    await tester.pumpAndSettle();
    await tester.tap(find.text(PerchCopy.link));
    await tester.pumpAndSettle();
  }

  Future<void> scan(WidgetTester tester, String raw) async {
    scanner.scan(raw);
    await tester.pumpAndSettle();
  }

  Future<void> tapInSheet(WidgetTester tester, String text) async {
    await tester.ensureVisible(inSheet(find.text(text)));
    await tester.pumpAndSettle();
    await tester.tap(inSheet(find.text(text)));
    await tester.pumpAndSettle();
  }

  NestButton linkButton(WidgetTester tester) => tester.widget<NestButton>(
    find.widgetWithText(NestButton, PerchCopy.linkAction),
  );

  testWidgets('opens on the camera, with a way to type instead', (
    tester,
  ) async {
    await openSheet(tester);
    expect(find.text(PerchCopy.scanBody), findsOneWidget);
    expect(find.text(PerchCopy.typeInstead), findsOneWidget);
  });

  testWidgets('a code that arrived as a link opens on whose it is, the '
      'child still to pick', (tester) async {
    tester.view.physicalSize = const Size(420, 1600) * 3;
    tester.view.devicePixelRatio = 3;
    addTearDown(tester.view.reset);
    await pumpScreen(
      tester,
      const PerchesScreen(linkCode: 'K7MQ9Z'),
      providers: [
        ChangeNotifierProvider<PerchesController>.value(value: controller),
        Provider<PerchDirectory>.value(value: directory),
        Provider<FrameScanner>.value(value: scanner),
      ],
    );
    await tester.pump();
    expect(find.text(PerchCopy.codeFound('K7MQ9Z')), findsOneWidget);
    repository.emit([PerchFixtures.perch(name: 'Old Perch')]);
    await tester.pumpAndSettle();

    expect(linkButton(tester).onPressed, isNull);

    await tapInSheet(tester, Fixtures.kid.displayName);
    expect(
      find.text(PerchCopy.replaces(Fixtures.kid.displayName, 'Old Perch')),
      findsOneWidget,
      reason: 'the list that arrived after the sheet opened is still read',
    );
    await tapInSheet(tester, PerchCopy.linkAction);
    expect(directory.claimed.single.code, 'K7MQ9Z');
    expect(directory.claimed.single.memberId, Fixtures.kidMemberId);
  });

  testWidgets('a frame’s QR is refused kindly, and scanning goes on', (
    tester,
  ) async {
    await openSheet(tester);
    await scan(tester, 'nestprep://frame/K7MQ9Z');
    expect(find.text(PerchCopy.notAPerchCode), findsOneWidget);

    await scan(tester, 'nestprep://perch/K7MQ9Z');
    expect(find.text(PerchCopy.codeFound('K7MQ9Z')), findsOneWidget);
  });

  testWidgets('scan, pick the child, and it links under their name', (
    tester,
  ) async {
    await openSheet(tester);
    await scan(tester, 'nestprep://perch/K7MQ9Z');

    expect(find.text(PerchCopy.whoseTitle), findsOneWidget);
    expect(inSheet(find.text(Fixtures.sam.displayName)), findsNothing);
    expect(inSheet(find.text(Fixtures.thandi.displayName)), findsNothing);
    expect(linkButton(tester).onPressed, isNull, reason: 'nobody chosen yet');
    expect(find.text(PerchCopy.oneEach), findsOneWidget);

    await tapInSheet(tester, PerchFixtures.mia.displayName);
    expect(inSheet(find.text('Mia’s Perch')), findsOneWidget);

    await tapInSheet(tester, Fixtures.kid.displayName);
    expect(
      inSheet(find.text('Kid’s Perch')),
      findsOneWidget,
      reason: 'an untouched default follows the child',
    );

    await tapInSheet(tester, PerchCopy.linkAction);
    expect(directory.claimed.single, (
      code: 'K7MQ9Z',
      memberId: Fixtures.kidMemberId,
      name: 'Kid’s Perch',
    ));
    expect(find.text(PerchCopy.linked), findsOneWidget);

    await tester.tap(find.text(PerchCopy.done));
    await tester.pumpAndSettle();
    expect(find.byType(BottomSheet), findsNothing);
  });

  testWidgets('a typed code and a name of the parent’s own', (tester) async {
    await openSheet(tester);
    await tester.tap(find.text(PerchCopy.typeInstead));
    await tester.pumpAndSettle();
    await tester.enterText(inSheet(find.byType(TextField)), 'k7m-q9z');
    await tester.pumpAndSettle();
    await tester.tap(find.text(PerchCopy.next));
    await tester.pumpAndSettle();

    await tapInSheet(tester, PerchFixtures.mia.displayName);
    await tester.enterText(inSheet(find.byType(TextField)), 'Night owl');
    await tester.pumpAndSettle();
    await tapInSheet(tester, Fixtures.kid.displayName);
    expect(
      inSheet(find.text('Night owl')),
      findsOneWidget,
      reason: 'a name the parent typed stays when the child changes',
    );

    await tapInSheet(tester, PerchCopy.linkAction);
    expect(directory.claimed.single.name, 'Night owl');
  });

  testWidgets('warns that it replaces the child’s Perch they already have', (
    tester,
  ) async {
    await openSheet(tester, perches: [PerchFixtures.perch(name: 'Old Perch')]);
    await scan(tester, 'K7MQ9Z');
    await tapInSheet(tester, Fixtures.kid.displayName);

    expect(
      find.text(PerchCopy.replaces(Fixtures.kid.displayName, 'Old Perch')),
      findsOneWidget,
    );

    await tapInSheet(tester, PerchFixtures.mia.displayName);
    expect(inSheet(find.textContaining('Old Perch')), findsNothing);
  });

  testWidgets('a refusal is said in words, on the details', (tester) async {
    directory.failWith = const PerchFailure(PerchProblem.perchCodeExpired);
    await openSheet(tester);
    await scan(tester, 'K7MQ9Z');
    await tapInSheet(tester, PerchFixtures.mia.displayName);
    await tapInSheet(tester, PerchCopy.linkAction);

    expect(
      find.text(PerchCopy.problem(PerchProblem.perchCodeExpired)),
      findsOneWidget,
    );
    expect(find.text(PerchCopy.linked), findsNothing);
  });

  testWidgets('a household without a child is told to add one first', (
    tester,
  ) async {
    build(members: [Fixtures.sam, Fixtures.thandi]);
    await openSheet(tester);
    await scan(tester, 'K7MQ9Z');

    expect(find.text(PerchCopy.noChildren), findsOneWidget);
    expect(linkButton(tester).onPressed, isNull);
  });

  testWidgets('survives dark at 200% text on a 360-wide phone', (tester) async {
    await openSheet(
      tester,
      perches: [PerchFixtures.perch(name: 'The Perch beside the bunk bed')],
      brightness: Brightness.dark,
      scale: 2,
      size: const Size(360, 800),
    );
    expect(tester.takeException(), isNull);
    await scan(tester, 'K7MQ9Z');
    await tapInSheet(tester, Fixtures.kid.displayName);
    await tester.ensureVisible(inSheet(find.text(PerchCopy.differentCode)));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
  });
}

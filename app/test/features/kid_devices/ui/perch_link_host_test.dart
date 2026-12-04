import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:nestprep/app/perch_route.dart';
import 'package:nestprep/features/household/model/access_grant.dart';
import 'package:nestprep/features/household/model/access_level.dart';
import 'package:nestprep/features/household/model/household_view.dart';
import 'package:nestprep/features/kid_devices/state/pending_perch_code.dart';
import 'package:nestprep/features/kid_devices/ui/perch_link_host.dart';
import 'package:nestprep/shared/copy/perch_copy.dart';
import 'package:nestprep/shared/flags/feature_flags_controller.dart';
import 'package:provider/provider.dart';

import '../../../support/fake_feature_flag_source.dart';
import '../../../support/household_fixtures.dart';
import '../../../support/pump_screen.dart';

void main() {
  late StreamController<Uri> links;
  late PendingPerchCode pending;
  late FakeFeatureFlagSource flags;
  late FeatureFlagsController switches;

  setUp(() {
    links = StreamController<Uri>();
    pending = PendingPerchCode(links: links.stream);
    flags = FakeFeatureFlagSource();
    switches = FeatureFlagsController(source: flags, holdsBackWaiting: false);
  });

  tearDown(() async {
    pending.dispose();
    switches.dispose();
    await links.close();
    await flags.close();
  });

  Future<void> pump(
    WidgetTester tester, {
    HouseholdView? view,
    Map<String, Object?>? stored = const {},
  }) async {
    await pumpRouter(
      tester,
      router: GoRouter(
        routes: [
          GoRoute(
            path: '/',
            builder: (context, state) =>
                const PerchLinkHost(child: Scaffold(body: SizedBox.expand())),
          ),
          GoRoute(
            path: PerchRoute.path,
            builder: (context, state) => Scaffold(
              body: Text(
                'perches ${state.uri.queryParameters[PerchRoute.linkCodeParameter]}',
              ),
            ),
          ),
        ],
      ),
      providers: [
        ChangeNotifierProvider<FeatureFlagsController>.value(value: switches),
        ChangeNotifierProvider<PendingPerchCode>.value(value: pending),
      ],
      view: view,
    );
    if (stored != null) flags.emit(stored);
    await tester.pumpAndSettle();
  }

  Future<void> scan(WidgetTester tester, String link) async {
    links.add(Uri.parse(link));
    await tester.pumpAndSettle();
  }

  testWidgets('a parent lands on Link a Perch with the code in', (
    tester,
  ) async {
    await pump(tester);
    await scan(tester, 'nestprep://perch/K7MQ9Z');

    expect(find.text('perches K7MQ9Z'), findsOneWidget);
    expect(pending.code, isNull);
  });

  testWidgets('a code that arrived before the household waits for it', (
    tester,
  ) async {
    links.add(Uri.parse('nestprep://perch/K7MQ9Z'));
    await tester.pump();
    await pump(tester);

    expect(find.text('perches K7MQ9Z'), findsOneWidget);
  });

  testWidgets('a code waits for the switches to answer before it is judged', (
    tester,
  ) async {
    await pump(tester, stored: null);
    await scan(tester, 'nestprep://perch/K7MQ9Z');
    expect(find.textContaining('perches'), findsNothing);
    expect(find.text(PerchCopy.linkNeedsFamily), findsNothing);
    expect(pending.code, 'K7MQ9Z');

    flags.emit(const {});
    await tester.pumpAndSettle();
    expect(find.text('perches K7MQ9Z'), findsOneWidget);
  });

  testWidgets('a helper is told a parent links a Perch', (tester) async {
    await pump(
      tester,
      view: Fixtures.helperView(AccessGrant.uniform(AccessLevel.edit)),
    );
    await scan(tester, 'nestprep://perch/K7MQ9Z');

    expect(find.text(PerchCopy.linkNeedsFamily), findsOneWidget);
    expect(find.textContaining('perches K7MQ9Z'), findsNothing);
    expect(pending.code, isNull);
  });

  testWidgets('with Perch switched off, nobody is sent there', (tester) async {
    await pump(tester, stored: const {'perch': false});
    await scan(tester, 'nestprep://perch/K7MQ9Z');

    expect(find.textContaining('perches K7MQ9Z'), findsNothing);
    expect(find.text(PerchCopy.linkNeedsFamily), findsOneWidget);
  });

  testWidgets('a frame link is left to frames', (tester) async {
    await pump(tester);
    await scan(tester, 'nestprep://frame/K7MQ9Z');

    expect(find.textContaining('perches'), findsNothing);
    expect(find.text(PerchCopy.linkNeedsFamily), findsNothing);
  });
}

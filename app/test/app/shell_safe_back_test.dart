import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:nestprep/app/shell_safe_back.dart';

/// The system back button while a shell shows something in place of its
/// navigator: the household loading, or the over-limit screen. go_router's own
/// answer null-checks the missing navigator, which reached the crash report
/// from an Android phone on 1.0.0 (24).
void main() {
  Future<GoRouter> pump(
    WidgetTester tester, {
    required ValueNotifier<bool> showsNavigator,
  }) async {
    final router = GoRouter(
      initialLocation: '/home',
      routes: [
        GoRoute(path: '/', builder: (context, state) => const Text('root')),
        ShellRoute(
          builder: (context, state, child) => ValueListenableBuilder(
            valueListenable: showsNavigator,
            builder: (context, shows, _) =>
                shows ? child : const Text('over the limit'),
          ),
          routes: [
            GoRoute(
              path: '/home',
              builder: (context, state) => const Text('home'),
            ),
            GoRoute(
              path: '/next',
              builder: (context, state) => const Text('next'),
            ),
          ],
        ),
      ],
    );
    addTearDown(router.dispose);
    await tester.pumpWidget(
      MaterialApp.router(routerConfig: withShellSafeBack(router)),
    );
    return router;
  }

  testWidgets('back with the shell showing a stand-in does not throw', (
    tester,
  ) async {
    final showsNavigator = ValueNotifier(false);
    addTearDown(showsNavigator.dispose);
    await pump(tester, showsNavigator: showsNavigator);
    expect(find.text('over the limit'), findsOneWidget);

    final handled = await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(handled, isFalse);
    expect(find.text('over the limit'), findsOneWidget);
  });

  testWidgets('back pops the root page when the shell has no navigator', (
    tester,
  ) async {
    final showsNavigator = ValueNotifier(false);
    addTearDown(showsNavigator.dispose);
    final router = await pump(tester, showsNavigator: showsNavigator);
    router.go('/');
    await tester.pumpAndSettle();
    router.push('/home').ignore();
    await tester.pumpAndSettle();
    expect(find.text('over the limit'), findsOneWidget);

    final handled = await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();

    expect(tester.takeException(), isNull);
    expect(handled, isTrue);
    expect(find.text('root'), findsOneWidget);
  });

  testWidgets('back inside a built shell still pops its own page', (
    tester,
  ) async {
    final showsNavigator = ValueNotifier(true);
    addTearDown(showsNavigator.dispose);
    final router = await pump(tester, showsNavigator: showsNavigator);
    router.push('/next').ignore();
    await tester.pumpAndSettle();
    expect(find.text('next'), findsOneWidget);

    final handled = await tester.binding.handlePopRoute();
    await tester.pumpAndSettle();

    expect(handled, isTrue);
    expect(find.text('home'), findsOneWidget);
  });
}

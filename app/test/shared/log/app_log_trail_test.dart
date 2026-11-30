import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/shared/log/app_log.dart';

final class _Trail implements AppLogTrail {
  final lines = <String>[];
  final reports = <(Object, String)>[];
  bool fails = false;

  @override
  Future<void> breadcrumb(String line) async {
    if (fails) throw StateError('crashlytics is down');
    lines.add(line);
  }

  @override
  Future<void> nonFatal(Object error, StackTrace stack, String reason) async {
    if (fails) throw StateError('crashlytics is down');
    reports.add((error, reason));
  }
}

void main() {
  late _Trail trail;

  setUp(() => AppLog.sendTo(trail = _Trail()));
  tearDown(() => AppLog.sendTo(null));

  test('failures and steps leave breadcrumbs', () async {
    AppLog.failure('own recipe callable', code: 'unknown');
    AppLog.step('recipe save own-1 attempt a1: sent');
    await pumpEventQueue();
    expect(trail.lines, [
      'failed: own recipe callable (unknown)',
      'recipe save own-1 attempt a1: sent',
    ]);
  });

  test(
    'an unexpected failure is reported without the SDK\'s message',
    () async {
      AppLog.unexpected(
        'recipe save own-1',
        code: 'unknown',
        error: StateError('households/h1/recipes/own-1 not reachable'),
      );
      await pumpEventQueue();
      final (error, reason) = trail.reports.single;
      expect(reason, 'recipe save own-1 (unknown)');
      expect(error.toString(), isNot(contains('households/')));
    },
  );

  test('a trail that fails is never logged back to itself', () async {
    trail.fails = true;
    AppLog.failure('storage', code: 'unauthorized');
    AppLog.unexpected('recipe save own-1', code: 'unknown');
    await pumpEventQueue();
    expect(trail.lines, isEmpty);
    expect(trail.reports, isEmpty);
  });

  test('with no trail nothing leaves the device', () async {
    AppLog.sendTo(null);
    AppLog.failure('storage', code: 'unauthorized');
    await pumpEventQueue();
    expect(trail.lines, isEmpty);
  });
}

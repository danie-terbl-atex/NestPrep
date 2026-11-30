import 'dart:async';
import 'dart:developer' as developer;

/// Where the log's lines go beyond the device: Crashlytics in a release build
/// on the cloud backend, nowhere otherwise.
abstract interface class AppLogTrail {
  Future<void> breadcrumb(String line);

  Future<void> nonFatal(Object error, StackTrace stack, String reason);
}

final class UnexpectedFailure implements Exception {
  const UnexpectedFailure(this.what);

  final String what;

  @override
  String toString() => 'UnexpectedFailure: $what';
}

/// Where the technical half of a failure goes. The person sees copy from
/// `AppCopy` and never an error code (`FE-09`); we see the code here, with
/// enough context to find it again and nothing that identifies anybody
/// (`ENG-22`).
///
/// Names and emails, invite codes, household and member ids are all things a
/// log must not carry — so callers pass the *kind* of thing that failed, not
/// the thing.
abstract final class AppLog {
  static const _name = 'nestprep';
  static AppLogTrail? _trail;

  static void sendTo(AppLogTrail? trail) => _trail = trail;

  /// A boundary refused or broke. [operation] is what we were doing, [code] is
  /// the SDK's own code, and [error] is kept for the stack only.
  static void failure(String operation, {required String code, Object? error}) {
    developer.log(
      'failed: $operation ($code)',
      name: _name,
      level: 900,
      error: error,
    );
    _send((trail) => trail.breadcrumb('failed: $operation ($code)'));
  }

  /// A step worth having on the trail when something later goes wrong.
  static void step(String line) {
    developer.log(line, name: _name);
    _send((trail) => trail.breadcrumb(line));
  }

  /// A failure the phone can't explain, sent as a non-fatal report with the
  /// trail that led to it. The SDK's error stays on the device: its message
  /// can carry a document path.
  static void unexpected(
    String operation, {
    required String code,
    Object? error,
  }) {
    developer.log(
      'unexpected: $operation ($code)',
      name: _name,
      level: 1000,
      error: error,
    );
    final reported = UnexpectedFailure('$operation ($code)');
    _send(
      (trail) => trail.nonFatal(reported, StackTrace.current, reported.what),
    );
  }

  // Never through `failure`: that would send the trail's own failure back to
  // the trail.
  static void _send(Future<void> Function(AppLogTrail trail) send) {
    final trail = _trail;
    if (trail == null) return;
    unawaited(() async {
      try {
        await send(trail);
      } on Object catch (error) {
        developer.log('log trail failed', name: _name, error: error);
      }
    }());
  }
}

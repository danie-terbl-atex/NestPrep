import 'package:firebase_core/firebase_core.dart';

import '../log/app_log.dart';
import 'app_failure.dart';

/// Translates a Cloud Storage error into an `AppFailure` at the store's edge.
///
/// Storage has its own code space — `storage/...` rather than the gRPC codes
/// Firestore reports — so the shared mapper cannot read them, and a code it
/// does not recognise becomes "something went wrong" for a refusal the app
/// knows exactly how to explain (`FE-09`, `BE-04`).
AppFailure failureFromStorage(Object error) {
  if (error is AppFailure) return error;
  if (error is! FirebaseException) return UnknownFailure(error);
  AppLog.failure('storage', code: error.code, error: error);
  // The plugins send bare codes; the web SDK's prefixed ones are kept too.
  return switch (error.code.replaceFirst('storage/', '')) {
    'unauthorized' || 'invalid-argument' => const PermissionDeniedFailure(),
    'canceled' => const DocumentFailure(DocumentProblem.uploadCancelled),
    'object-not-found' || 'bucket-not-found' => const NotFoundFailure(),
    'unauthenticated' => const SessionExpiredFailure(),
    'retry-limit-exceeded' ||
    'server-file-wrong-size' => const UnavailableFailure(),
    _ => UnknownFailure(error),
  };
}

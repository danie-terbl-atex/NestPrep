import 'package:cloud_functions/cloud_functions.dart';

import '../../../shared/failure/app_failure.dart';
import '../../../shared/log/app_log.dart';
import '../../household/data/household_failure_mapper.dart';

AppFailure failureFromPerchCallable(FirebaseFunctionsException error) {
  final details = error.details;
  final reason = details is Map ? details['reason'] : null;
  final problem = PerchProblem.values
      .where((value) => value.name == reason)
      .firstOrNull;
  if (problem == null) return failureFromCallable(error);
  AppLog.failure('perch callable', code: error.code, error: error);
  return PerchFailure(problem);
}

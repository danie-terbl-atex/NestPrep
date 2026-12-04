part of 'app_failure.dart';

enum PerchProblem {
  notFamily,
  perchOff,
  perchCodeNotFound,
  perchCodeExpired,
  notAChild,
  tooManyAttempts,
}

final class PerchFailure extends AppFailure {
  const PerchFailure(this.problem);

  final PerchProblem problem;
}

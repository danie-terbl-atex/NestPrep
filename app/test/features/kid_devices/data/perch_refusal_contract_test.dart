import 'dart:io';

import 'package:cloud_functions/cloud_functions.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/features/kid_devices/data/perch_failure_mapper.dart';
import 'package:nestprep/shared/copy/app_copy.dart';
import 'package:nestprep/shared/failure/app_failure.dart';

void main() {
  final errorsFile = File('../functions/src/perch/perch_errors.ts');
  final claimFile = File('../functions/src/perch/claim_perch_pairing.ts');

  Set<String> refusalsDeclaredByTheServer() {
    final source = errorsFile.readAsStringSync();
    final start = source.indexOf('PERCH_REFUSALS = {');
    final block = source.substring(start, source.indexOf('} as const', start));
    return RegExp(
      r'^\s{2}(\w+):',
      multiLine: true,
    ).allMatches(block).map((match) => match.group(1)!).toSet();
  }

  Set<String> refusalsTheClaimSends() =>
      RegExp(r"refusePerch\('(\w+)'\)")
          .allMatches(claimFile.readAsStringSync())
          .map((match) => match.group(1)!)
          .toSet();

  test('the server source is where this test thinks it is', () {
    expect(errorsFile.existsSync(), isTrue);
    expect(claimFile.existsSync(), isTrue);
    expect(refusalsDeclaredByTheServer(), isNotEmpty);
    expect(refusalsTheClaimSends(), isNotEmpty);
  });

  test('every reason claimPerchPairing can send, the app can name', () {
    final appKnows = {for (final problem in PerchProblem.values) problem.name};
    expect(refusalsTheClaimSends().difference(appKnows), isEmpty);
  });

  test('and every reason the app knows, the server declares', () {
    final serverDeclares = refusalsDeclaredByTheServer();
    expect([
      for (final problem in PerchProblem.values)
        if (!serverDeclares.contains(problem.name)) problem.name,
    ], isEmpty);
  });

  group('the mapper at the data edge', () {
    FirebaseFunctionsException refusal(String code, Object? reason) =>
        FirebaseFunctionsException(
          code: code,
          message: 'for the log',
          details: reason == null ? null : {'reason': reason},
        );

    for (final problem in PerchProblem.values) {
      test('${problem.name} becomes that Perch problem, in its own words', () {
        final failure = failureFromPerchCallable(
          refusal('failed-precondition', problem.name),
        );
        expect(
          failure,
          isA<PerchFailure>().having(
            (value) => value.problem,
            'problem',
            problem,
          ),
        );
        expect(AppCopy.failure(failure), PerchCopy.problem(problem));
      });
    }

    test('a household reason keeps the household words', () {
      expect(
        failureFromPerchCallable(refusal('permission-denied', 'notAMember')),
        isA<HouseholdFailure>().having(
          (value) => value.problem,
          'problem',
          HouseholdProblem.notAMember,
        ),
      );
    });

    test('a device-only reason falls back to the gRPC code', () {
      expect(
        failureFromPerchCallable(refusal('not-found', 'rewardNotFound')),
        isNot(isA<PerchFailure>()),
      );
    });

    test('no reason at all falls back to the gRPC code, as elsewhere', () {
      expect(
        failureFromPerchCallable(refusal('unavailable', null)),
        isA<UnavailableFailure>(),
      );
    });
  });
}

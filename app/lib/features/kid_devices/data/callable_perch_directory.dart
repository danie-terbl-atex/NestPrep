import 'package:cloud_functions/cloud_functions.dart';

import 'perch_directory.dart';
import 'perch_failure_mapper.dart';

final class CallablePerchDirectory implements PerchDirectory {
  const CallablePerchDirectory(this._functions);

  final FirebaseFunctions _functions;

  @override
  Future<String> claimPairing({
    required String householdId,
    required String code,
    required String memberId,
    required String name,
  }) async {
    try {
      final result = await _functions
          .httpsCallable('claimPerchPairing')
          .call<Object?>({
            'householdId': householdId,
            'code': code,
            'memberId': memberId,
            'name': name,
          });
      final data = result.data;
      final perchId = data is Map ? data['perchId'] : null;
      if (perchId is String && perchId.isNotEmpty) return perchId;
      throw FormatException('perchId missing from the callable result', data);
    } on FirebaseFunctionsException catch (error) {
      throw failureFromPerchCallable(error);
    }
  }
}

import '../model/perch.dart';
import '../model/perch_sleep.dart';

abstract interface class PerchRepository {
  Stream<List<Perch>> watchPerches(String householdId);

  Future<void> updatePerch({
    required String householdId,
    required String perchId,
    required String name,
    required PerchSleep sleep,
  });

  Future<void> unlinkPerch({
    required String householdId,
    required String perchId,
  });

  static const perchLimit = 20;
}

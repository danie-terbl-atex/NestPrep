import 'dart:async';

import 'package:nestprep/design/tokens/nest_member_palette.dart';
import 'package:nestprep/features/household/model/member.dart';
import 'package:nestprep/features/kid_devices/data/perch_directory.dart';
import 'package:nestprep/features/kid_devices/data/perch_repository.dart';
import 'package:nestprep/features/kid_devices/model/perch.dart';
import 'package:nestprep/features/kid_devices/model/perch_sleep.dart';
import 'package:nestprep/shared/failure/app_failure.dart';

import 'household_fixtures.dart';

final class FakePerchRepository implements PerchRepository {
  final _perches = StreamController<List<Perch>>.broadcast();

  AppFailure? failWrites;
  final updated = <({String perchId, String name, PerchSleep sleep})>[];
  final unlinked = <String>[];

  void emit(List<Perch> perches) => _perches.add(perches);
  void failWith(Object error) => _perches.addError(error);
  Future<void> close() => _perches.close();

  @override
  Stream<List<Perch>> watchPerches(String householdId) => _perches.stream;

  @override
  Future<void> updatePerch({
    required String householdId,
    required String perchId,
    required String name,
    required PerchSleep sleep,
  }) async {
    _answer();
    updated.add((perchId: perchId, name: name, sleep: sleep));
  }

  @override
  Future<void> unlinkPerch({
    required String householdId,
    required String perchId,
  }) async {
    _answer();
    unlinked.add(perchId);
  }

  void _answer() {
    final failure = failWrites;
    if (failure != null) throw failure;
  }
}

final class FakePerchDirectory implements PerchDirectory {
  AppFailure? failWith;
  Completer<void>? holdCalls;
  final claimed = <({String code, String memberId, String name})>[];

  @override
  Future<String> claimPairing({
    required String householdId,
    required String code,
    required String memberId,
    required String name,
  }) async {
    await holdCalls?.future;
    final failure = failWith;
    if (failure != null) throw failure;
    claimed.add((code: code, memberId: memberId, name: name));
    return 'perch-${claimed.length}';
  }
}

abstract final class PerchFixtures {
  static DateTime get now => DateTime.now().toUtc();

  static const miaMemberId = 'm-mia';

  static Member get mia => const Member(
    id: miaMemberId,
    displayName: 'Mia Parker',
    color: MemberColor.coral,
    roleName: 'kid',
  );

  static List<Member> get family => [
    Fixtures.sam,
    Fixtures.thandi,
    Fixtures.kid,
    mia,
  ];

  static Perch perch({
    String id = 'perch-kid',
    String name = 'Kid’s Perch',
    String memberId = Fixtures.kidMemberId,
    PerchSleep sleep = PerchSleep.fallback,
    DateTime? lastSeenAt,
    DateTime? linkedAt,
  }) => Perch(
    id: id,
    name: name,
    memberId: memberId,
    sleep: sleep,
    model: 'PRITOM TOUCH 7',
    linkedAt: linkedAt ?? now.subtract(const Duration(days: 3)),
    lastSeenAt: lastSeenAt,
  );
}

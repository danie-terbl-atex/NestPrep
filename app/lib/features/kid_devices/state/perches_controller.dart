import 'dart:async';

import 'package:flutter/foundation.dart';

import '../../../shared/async/async_state.dart';
import '../../../shared/failure/app_failure.dart';
import '../../../shared/state/action_failure.dart';
import '../../household/model/member.dart';
import '../../household/model/member_role.dart';
import '../data/perch_repository.dart';
import '../model/perch.dart';
import '../model/perch_sleep.dart';

final class PerchesController extends ChangeNotifier with ActionFailureHolder {
  PerchesController({
    required PerchRepository perchRepository,
    required this.householdId,
    required List<Member> members,
  }) : _repository = perchRepository,
       kids = kidsAmong(members) {
    _subscribe();
  }

  final PerchRepository _repository;
  final String householdId;
  final List<Member> kids;

  static List<Member> kidsAmong(List<Member> members) => [
    for (final member in members)
      if (member.role == MemberRole.kid) member,
  ];

  static bool isValidName(String name) {
    final trimmed = name.trim();
    return trimmed.isNotEmpty && trimmed.length <= Perch.nameMaxLength;
  }

  StreamSubscription<List<Perch>>? _subscription;
  AsyncState<List<Perch>> _perches = const AsyncLoading();
  bool _isInSheet = false;
  bool _isSaving = false;

  AsyncState<List<Perch>> get perches => _perches;

  bool get isInSheet => _isInSheet;

  bool get isSaving => _isSaving;

  List<Perch> get linked => switch (_perches) {
    AsyncData(:final value) => value,
    _ => const [],
  };

  Member? kidById(String memberId) =>
      kids.where((member) => member.id == memberId).firstOrNull;

  void openSheet() {
    _isInSheet = true;
    clearFailureQuietly();
    notifyListeners();
  }

  void closeSheet() {
    _isInSheet = false;
    clearFailureQuietly();
    notifyListeners();
  }

  Future<bool> save(
    Perch perch, {
    required String name,
    required PerchSleep sleep,
  }) => _write(
    () => _repository.updatePerch(
      householdId: householdId,
      perchId: perch.id,
      name: name.trim(),
      sleep: sleep,
    ),
  );

  Future<bool> unlink(Perch perch) => _write(
    () => _repository.unlinkPerch(householdId: householdId, perchId: perch.id),
  );

  Future<bool> _write(Future<void> Function() write) async {
    if (_isSaving) return false;
    _isSaving = true;
    notifyListeners();
    await runAction(write);
    _isSaving = false;
    notifyListeners();
    return actionFailure == null;
  }

  Future<void> retry() async {
    await _cancel();
    _perches = const AsyncLoading();
    notifyListeners();
    _subscribe();
  }

  void _subscribe() {
    _subscription = _repository
        .watchPerches(householdId)
        .listen(_onPerches, onError: _onError);
  }

  void _onPerches(List<Perch> perches) {
    _perches = AsyncData(perches);
    notifyListeners();
  }

  void _onError(Object error) {
    _perches = AsyncFailure(
      error is AppFailure ? error : UnknownFailure(error),
    );
    notifyListeners();
  }

  Future<void> _cancel() async {
    await _subscription?.cancel();
    _subscription = null;
  }

  @override
  void dispose() {
    unawaited(_cancel());
    super.dispose();
  }
}

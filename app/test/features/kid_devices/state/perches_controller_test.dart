import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/features/kid_devices/model/perch_sleep.dart';
import 'package:nestprep/features/kid_devices/state/perches_controller.dart';
import 'package:nestprep/shared/async/async_state.dart';
import 'package:nestprep/shared/failure/app_failure.dart';

import '../../../support/fake_perches.dart';
import '../../../support/household_fixtures.dart';

void main() {
  late FakePerchRepository repository;
  late PerchesController controller;

  setUp(() {
    repository = FakePerchRepository();
    controller = PerchesController(
      perchRepository: repository,
      householdId: Fixtures.householdId,
      members: PerchFixtures.family,
    );
  });

  tearDown(() async {
    controller.dispose();
    await repository.close();
  });

  test('loads, then holds the Perches as they arrive', () async {
    expect(controller.perches, isA<AsyncLoading<Object?>>());
    expect(controller.linked, isEmpty);
    repository.emit([PerchFixtures.perch()]);
    await pumpEventQueue();
    expect(controller.perches, isA<AsyncData<Object?>>());
    expect(controller.linked.single.id, 'perch-kid');
  });

  test('an unreadable list is a failure with a retry', () async {
    repository.failWith(const PermissionDeniedFailure());
    await pumpEventQueue();
    expect(controller.perches, isA<AsyncFailure<Object?>>());

    await controller.retry();
    expect(controller.perches, isA<AsyncLoading<Object?>>());
    repository.emit(const []);
    await pumpEventQueue();
    expect(controller.perches, isA<AsyncData<Object?>>());
  });

  test('only the household’s kids can have one', () {
    expect(controller.kids.map((member) => member.id), [
      Fixtures.kidMemberId,
      PerchFixtures.miaMemberId,
    ]);
    expect(controller.kidById(PerchFixtures.miaMemberId), PerchFixtures.mia);
    expect(controller.kidById(Fixtures.samMemberId), isNull);
  });

  test('a name is 1 to 40 characters once trimmed', () {
    expect(PerchesController.isValidName('  '), isFalse);
    expect(PerchesController.isValidName(' Mia’s Perch '), isTrue);
    expect(PerchesController.isValidName('x' * 40), isTrue);
    expect(PerchesController.isValidName('x' * 41), isFalse);
  });

  test('saving writes the trimmed name and the sleep schedule', () async {
    const sleep = PerchSleep(windDown: 1110, lightsOut: 1140, wake: 375);
    final saved = await controller.save(
      PerchFixtures.perch(),
      name: '  Night light ',
      sleep: sleep,
    );
    expect(saved, isTrue);
    expect(repository.updated.single, (
      perchId: 'perch-kid',
      name: 'Night light',
      sleep: sleep,
    ));
  });

  test('unlinking deletes it', () async {
    expect(await controller.unlink(PerchFixtures.perch()), isTrue);
    expect(repository.unlinked, ['perch-kid']);
  });

  test('a refused write is held for the screen, and says it failed', () async {
    repository.failWrites = const PermissionDeniedFailure();
    expect(await controller.unlink(PerchFixtures.perch()), isFalse);
    expect(controller.actionFailure, isA<PermissionDeniedFailure>());
    expect(controller.isSaving, isFalse);
  });
}

import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/features/kid_devices/data/firestore_perch_repository.dart';
import 'package:nestprep/features/kid_devices/model/perch_sleep.dart';

void main() {
  test('an edit writes only the name and the whole sleep map, as ints, which '
      'is all the rules let family change', () {
    final update = FirestorePerchRepository.perchUpdate(
      name: 'Mia’s night light',
      sleep: const PerchSleep(windDown: 1110, lightsOut: 1140, wake: 375),
    );
    expect(update, {
      'name': 'Mia’s night light',
      'sleep': {'windDown': 1110, 'lightsOut': 1140, 'wake': 375},
    });
    expect((update['sleep']! as Map).values, everyElement(isA<int>()));
  });

  test('the collection is the one the rules and the callable use', () {
    expect(FirestorePerchRepository.householdsPath, 'households');
    expect(FirestorePerchRepository.perchesPath, 'perches');
  });
}

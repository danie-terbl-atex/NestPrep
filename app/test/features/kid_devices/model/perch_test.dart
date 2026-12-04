import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/features/kid_devices/model/perch.dart';
import 'package:nestprep/features/kid_devices/model/perch_sleep.dart';

void main() {
  Map<String, Object?> stored({Object? sleep = const {}}) => {
    'id': 'perch-1',
    'name': 'Mia’s Perch',
    'memberId': 'm-mia',
    'sleep': sleep,
    'model': null,
    'linkedBy': 'm-sam',
    'linkedAt': Timestamp.fromDate(DateTime.utc(2026, 12, 4, 8)),
    'lastSeenAt': null,
  };

  test('reads what claimPerchPairing writes', () {
    final perch = Perch.fromJson(
      stored(sleep: {'windDown': 1110, 'lightsOut': 1140, 'wake': 390}),
    );
    expect(perch.name, 'Mia’s Perch');
    expect(perch.memberId, 'm-mia');
    expect(
      perch.sleep,
      const PerchSleep(windDown: 1110, lightsOut: 1140, wake: 390),
    );
    expect(perch.model, '', reason: 'a Perch that did not say its model');
    expect(perch.linkedAt, DateTime.utc(2026, 12, 4, 8));
    expect(perch.lastSeenAt, isNull);
  });

  for (final (label, sleep) in [
    ('missing', null),
    ('not a map', 'early'),
    ('a key missing', {'windDown': 1110, 'wake': 390}),
    ('a minute past midnight', {'windDown': 1440, 'lightsOut': 0, 'wake': 1}),
    ('a fraction', {'windDown': 1110.5, 'lightsOut': 1140, 'wake': 390}),
  ]) {
    test('a sleep schedule $label reads as the server default', () {
      expect(Perch.fromJson(stored(sleep: sleep)).sleep, PerchSleep.fallback);
    });
  }

  test('the default is the server’s: 19:00, 19:30 and 06:30', () {
    expect(
      PerchSleep.fallback,
      const PerchSleep(windDown: 1140, lightsOut: 1170, wake: 390),
    );
  });

  group('quiet', () {
    final linked = DateTime.utc(2026, 12, 4, 8);

    test('not within the hour after it was last heard from', () {
      final perch = Perch(
        id: 'p',
        name: 'n',
        memberId: 'm',
        linkedAt: linked,
        lastSeenAt: linked.add(const Duration(hours: 2)),
      );
      expect(
        perch.isQuietAt(linked.add(const Duration(hours: 2, minutes: 59))),
        isFalse,
      );
      expect(
        perch.isQuietAt(linked.add(const Duration(hours: 3, minutes: 1))),
        isTrue,
      );
    });

    test('from the link, when it has never been heard from', () {
      final perch = Perch(id: 'p', name: 'n', memberId: 'm', linkedAt: linked);
      expect(perch.isQuietAt(linked.add(const Duration(hours: 2))), isTrue);
    });
  });
}

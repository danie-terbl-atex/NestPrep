import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/features/kid_devices/model/perch_code.dart';

void main() {
  group('a scanned code', () {
    test('the Perch link is read for its code', () {
      expect(PerchCode.fromScan('nestprep://perch/ABC234'), 'ABC234');
    });

    test('in any case, and with stray space round it', () {
      expect(PerchCode.fromScan('  NestPrep://Perch/abc234 \n'), 'ABC234');
    });

    test('a bare code is a code', () {
      expect(PerchCode.fromScan('k7mq9z'), 'K7MQ9Z');
    });

    for (final raw in [
      'nestprep://frame/ABC234',
      'nestprep://kid/ABC234',
      'https://app.nestprep.io/frame/ABC234',
      'https://nestprep.app/perch/ABC234',
      'nestprep://perch/ABC234/extra',
      'nestprep://perch/ABC23',
      'nestprep://perch/ABC2345',
      'nestprep://perch/ABC23O',
      'nestprep://perch/ABC231',
      'ABC-234',
      'WIFI:S:home;T:WPA;P:secret;;',
      '',
    ]) {
      test('"$raw" is not one of ours', () {
        expect(PerchCode.fromScan(raw), isNull);
      });
    }
  });

  test('typing keeps only the letters a code can have, as frames do', () {
    expect(PerchCode.normalise('ab-c 2o3i4l'), 'ABC234');
    expect(PerchCode.isComplete('ABC234'), isTrue);
    expect(PerchCode.isComplete('ABC23'), isFalse);
    expect(PerchCode.isComplete('abc234'), isFalse);
  });
}

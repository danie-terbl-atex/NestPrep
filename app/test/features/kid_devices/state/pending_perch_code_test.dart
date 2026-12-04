import 'dart:async';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/features/kid_devices/model/perch_code.dart';
import 'package:nestprep/features/kid_devices/state/pending_perch_code.dart';
import 'package:nestprep/shared/links/app_link_site.dart';

void main() {
  late StreamController<Uri> links;
  late PendingPerchCode pending;
  late int notified;

  setUp(() {
    links = StreamController<Uri>();
    pending = PendingPerchCode(links: links.stream);
    notified = 0;
    pending.addListener(() => notified++);
  });

  tearDown(() async {
    pending.dispose();
    await links.close();
  });

  test('holds the code a Perch link brings until it is taken', () async {
    links.add(Uri.parse('nestprep://perch/k7mq9z'));
    await pumpEventQueue();
    expect(pending.code, 'K7MQ9Z');

    expect(pending.take(), 'K7MQ9Z');
    expect(pending.code, isNull);
    expect(pending.take(), isNull);
    expect(notified, 2);
  });

  test(
    'ignores invites, frames, other links and the same code twice',
    () async {
      links
        ..add(Uri.parse('nestprep://invite/ABCD2345'))
        ..add(Uri.parse('nestprep://frame/K7MQ9Z'))
        ..add(Uri.parse('https://example.com/perch/K7MQ9Z'))
        ..add(Uri.parse('nestprep://perch/K7MQ9Z'))
        ..add(Uri.parse('nestprep://perch/K7MQ9Z'));
      await pumpEventQueue();
      expect(pending.code, 'K7MQ9Z');
      expect(notified, 1);
    },
  );

  test('the platforms open the link a Perch shows', () {
    final manifest = File('android/app/src/main/AndroidManifest.xml')
        .readAsStringSync();
    expect(manifest, contains('android:scheme="${AppLinkSite.scheme}"'));
    expect(manifest, contains('android:host="${PerchCode.segment}"'));
    final plist = File('ios/Runner/Info.plist').readAsStringSync();
    expect(plist, contains('<string>${AppLinkSite.scheme}</string>'));
  });
}

import 'dart:async';

import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/features/household/model/member.dart';
import 'package:nestprep/features/kid_devices/model/perch.dart';
import 'package:nestprep/features/kid_devices/state/perch_link_controller.dart';
import 'package:nestprep/shared/failure/app_failure.dart';

import '../../../support/fake_perches.dart';
import '../../../support/household_fixtures.dart';

void main() {
  late FakePerchDirectory directory;

  PerchLinkController build({List<Member>? kids, String? code}) {
    final link = PerchLinkController(
      perchDirectory: directory,
      householdId: Fixtures.householdId,
      kids: kids ?? [Fixtures.kid, PerchFixtures.mia],
      code: code,
    );
    addTearDown(link.dispose);
    return link;
  }

  setUp(() => directory = FakePerchDirectory());

  test('starts on the code, scanning', () {
    final link = build();
    expect(link.step, PerchLinkStep.code);
    expect(link.isTyping, isFalse);
  });

  test('a scanned Perch code goes on to whose it is', () {
    final link = build()..scanned('nestprep://perch/K7MQ9Z');
    expect(link.step, PerchLinkStep.details);
    expect(link.code, 'K7MQ9Z');
  });

  test('a frame code is not a Perch code, and scanning goes on', () {
    final link = build()..scanned('nestprep://frame/K7MQ9Z');
    expect(link.step, PerchLinkStep.code);
    expect(link.scanWasNotOurs, isTrue);

    link.scanned('K7MQ9Z');
    expect(link.step, PerchLinkStep.details);
    expect(link.scanWasNotOurs, isFalse);
  });

  test('a typed code is cleaned as it is typed and used once complete', () {
    final link = build()
      ..typeInstead()
      ..setTypedCode('k7m-q9');
    expect(link.canUseTypedCode, isFalse);
    link.useTypedCode();
    expect(link.step, PerchLinkStep.code);

    link
      ..setTypedCode('k7m-q9z')
      ..useTypedCode();
    expect(link.step, PerchLinkStep.details);
    expect(link.code, 'K7MQ9Z');
  });

  test('scanning is ignored while typing', () {
    final link = build()
      ..typeInstead()
      ..scanned('K7MQ9Z');
    expect(link.step, PerchLinkStep.code);
  });

  test('with one child, that child is chosen; with more, nobody is', () {
    expect(build(kids: [PerchFixtures.mia]).kid, PerchFixtures.mia);
    expect(build().kid, isNull);
  });

  test('only a kid of the household can be chosen', () {
    final link = build()..chooseKid(Fixtures.samMemberId);
    expect(link.kid, isNull);
    link.chooseKid(PerchFixtures.miaMemberId);
    expect(link.kid, PerchFixtures.mia);
  });

  test('the default name is the child’s first name’s Perch, never over 40', () {
    expect(
      PerchLinkController.defaultNameFor(PerchFixtures.mia),
      'Mia’s Perch',
    );
    final long = PerchFixtures.mia.copyWith(displayName: 'A' * 60);
    expect(
      PerchLinkController.defaultNameFor(long).length,
      Perch.nameMaxLength,
    );
  });

  test('says which Perch a second one for the same child replaces', () {
    final kids = PerchFixtures.perch();
    final link = build()..chooseKid(PerchFixtures.miaMemberId);
    expect(link.replacedAmong([kids]), isNull);
    link.chooseKid(Fixtures.kidMemberId);
    expect(link.replacedAmong([kids]), kids);
  });

  test('a code brought by a link starts on whose it is', () {
    final link = build(code: 'K7MQ9Z');
    expect(link.step, PerchLinkStep.details);
    expect(link.code, 'K7MQ9Z');
    expect(link.kid, isNull, reason: 'the child is still the parent’s pick');

    link.differentCode();
    expect(link.step, PerchLinkStep.code);
  });

  test('a link code that is not one starts on scanning', () {
    final link = build(code: 'K7MQ9');
    expect(link.step, PerchLinkStep.code);
    expect(link.code, isNull);
  });

  test('links the code to the chosen child under the trimmed name', () async {
    final link = build()
      ..scanned('K7MQ9Z')
      ..chooseKid(PerchFixtures.miaMemberId);
    await link.link('  Mia’s Perch ');
    expect(directory.claimed.single, (
      code: 'K7MQ9Z',
      memberId: PerchFixtures.miaMemberId,
      name: 'Mia’s Perch',
    ));
    expect(link.step, PerchLinkStep.linked);
  });

  test('nothing is claimed before a child is chosen', () async {
    final link = build()..scanned('K7MQ9Z');
    await link.link('A Perch');
    expect(directory.claimed, isEmpty);
    expect(link.step, PerchLinkStep.details);
  });

  test('a second tap while linking claims once', () async {
    directory.holdCalls = Completer<void>();
    final link = build(kids: [PerchFixtures.mia])..scanned('K7MQ9Z');
    final first = link.link('Mia’s Perch');
    expect(link.isLinking, isTrue);
    await link.link('Mia’s Perch');
    directory.holdCalls!.complete();
    await first;
    expect(directory.claimed, hasLength(1));
  });

  test('a refusal stays on the details with the reason, and a different code '
      'clears it', () async {
    directory.failWith = const PerchFailure(PerchProblem.perchCodeExpired);
    final link = build(kids: [PerchFixtures.mia])..scanned('K7MQ9Z');
    await link.link('Mia’s Perch');
    expect(link.step, PerchLinkStep.details);
    expect(
      link.failure,
      isA<PerchFailure>().having(
        (failure) => failure.problem,
        'problem',
        PerchProblem.perchCodeExpired,
      ),
    );
    expect(link.isLinking, isFalse);

    link.differentCode();
    expect(link.step, PerchLinkStep.code);
    expect(link.failure, isNull);
    expect(link.code, isNull);
  });
}

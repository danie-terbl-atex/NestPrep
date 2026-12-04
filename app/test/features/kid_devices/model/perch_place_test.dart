import 'package:flutter_test/flutter_test.dart';
import 'package:nestprep/features/household/model/access_grant.dart';
import 'package:nestprep/features/household/model/access_level.dart';
import 'package:nestprep/features/household/model/household_area.dart';
import 'package:nestprep/features/household/model/household_place.dart';
import 'package:nestprep/shared/flags/feature_flag.dart';
import 'package:nestprep/shared/flags/feature_flags.dart';

import '../../../support/household_fixtures.dart';

void main() {
  FeatureFlags running(Map<String, Object?> stored) =>
      FeatureFlags.fromFields(stored, defaultOn: true, holdsBackWaiting: true);

  test('a parent is offered Perch once the cloud switches it on', () {
    expect(
      HouseholdPlace.perch.isOpenTo(Fixtures.view(), running({'perch': true})),
      isTrue,
    );
  });

  test('it waits for the cloud, as the server does, rather than showing '
      'before its tablet ships', () {
    expect(FeatureFlag.perch.waitsToGoLive, isTrue);
    expect(
      HouseholdPlace.perch.isOpenTo(Fixtures.view(), running({})),
      isFalse,
    );
    expect(
      HouseholdPlace.perch.isOpenTo(Fixtures.view(), running({'perch': false})),
      isFalse,
    );
  });

  test('only family, whatever a helper’s grant holds', () {
    final helper = Fixtures.helperView(
      AccessGrant({
        for (final area in HouseholdArea.values) area: AccessLevel.edit,
      }),
    );
    expect(
      HouseholdPlace.perch.isOpenTo(helper, running({'perch': true})),
      isFalse,
    );
  });

  test('free households too: what motivates a child is not Premium', () {
    expect(HouseholdPlace.perch.premiumFeature, isNull);
  });
}

import 'household_route.dart';

abstract final class PerchRoute {
  static const segment = 'perches';

  static const path = '${HouseholdRoute.path}/$segment';

  static String pathFor(String householdId) =>
      '/households/$householdId/$segment';

  static const linkCodeParameter = 'code';

  static String linkPathFor(String householdId, String code) => Uri(
    path: pathFor(householdId),
    queryParameters: {linkCodeParameter: code},
  ).toString();
}

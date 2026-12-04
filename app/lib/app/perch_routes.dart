import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../features/household/model/household_view.dart';
import '../features/kid_devices/data/perch_repository.dart';
import '../features/kid_devices/state/perches_controller.dart';
import '../features/kid_devices/ui/perches_screen.dart';
import 'household_route.dart';
import 'perch_route.dart';

GoRoute perchRoute() => GoRoute(
  path: PerchRoute.path,
  builder: (context, state) => ChangeNotifierProvider(
    create: (context) => PerchesController(
      perchRepository: context.read<PerchRepository>(),
      householdId: HouseholdRoute.idFrom(state),
      members: context.read<HouseholdView>().members,
    ),
    child: PerchesScreen(
      linkCode: state.uri.queryParameters[PerchRoute.linkCodeParameter],
    ),
  ),
);

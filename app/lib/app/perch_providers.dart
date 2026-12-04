import 'package:app_links/app_links.dart';
import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:cloud_functions/cloud_functions.dart';
import 'package:provider/provider.dart';
import 'package:provider/single_child_widget.dart';

import '../features/kid_devices/data/callable_perch_directory.dart';
import '../features/kid_devices/data/firestore_perch_repository.dart';
import '../features/kid_devices/data/perch_directory.dart';
import '../features/kid_devices/data/perch_repository.dart';
import '../features/kid_devices/state/pending_perch_code.dart';

List<SingleChildWidget> perchProviders() => [
  Provider<PerchRepository>(
    create: (context) =>
        FirestorePerchRepository(context.read<FirebaseFirestore>()),
  ),
  Provider<PerchDirectory>(
    create: (context) =>
        CallablePerchDirectory(context.read<FirebaseFunctions>()),
  ),
  ChangeNotifierProvider<PendingPerchCode>(
    lazy: false,
    create: (_) => PendingPerchCode(links: AppLinks().uriLinkStream),
  ),
];

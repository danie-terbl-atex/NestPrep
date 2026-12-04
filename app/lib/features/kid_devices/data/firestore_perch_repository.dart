import 'package:cloud_firestore/cloud_firestore.dart';

import '../../../shared/failure/firebase_failure_mapper.dart';
import '../../../shared/firestore/typed_collection.dart';
import '../model/perch.dart';
import '../model/perch_sleep.dart';
import 'perch_repository.dart';

final class FirestorePerchRepository implements PerchRepository {
  FirestorePerchRepository(this._firestore);

  static const householdsPath = 'households';
  static const perchesPath = 'perches';

  final FirebaseFirestore _firestore;

  CollectionReference<Perch> _perches(String householdId) => typedCollection(
    _firestore
        .collection(householdsPath)
        .doc(householdId)
        .collection(perchesPath),
    fromJson: Perch.fromJson,
    toJson: (perch) => perch.toJson(),
  );

  @override
  Stream<List<Perch>> watchPerches(String householdId) =>
      _perches(householdId)
          .limit(PerchRepository.perchLimit)
          .snapshots()
          .map(
            (snapshot) =>
                [for (final doc in snapshot.docs) doc.data()]
                  ..sort((a, b) => a.name.compareTo(b.name)),
          )
          .handleError((Object error) => throw failureFromFirebase(error));

  @override
  Future<void> updatePerch({
    required String householdId,
    required String perchId,
    required String name,
    required PerchSleep sleep,
  }) => _guarded(
    () =>
        _perches(householdId)
            .doc(perchId)
            .update(perchUpdate(name: name, sleep: sleep)),
  );

  static Map<String, Object?> perchUpdate({
    required String name,
    required PerchSleep sleep,
  }) => {'name': name, 'sleep': sleep.toJson()};

  @override
  Future<void> unlinkPerch({
    required String householdId,
    required String perchId,
  }) => _guarded(() => _perches(householdId).doc(perchId).delete());

  Future<void> _guarded(Future<void> Function() write) async {
    try {
      await write();
    } on FirebaseException catch (error) {
      throw failureFromFirebase(error);
    }
  }
}

import 'package:freezed_annotation/freezed_annotation.dart';

import '../../../shared/firestore/nullable_timestamp_converter.dart';
import 'perch_sleep.dart';

part 'perch.freezed.dart';
part 'perch.g.dart';

/// A child's bedside tablet at `households/{id}/perches/{perchId}`, made only
/// by `claimPerchPairing` (NestPrep-Perch ADR-0003). Family change its name
/// and sleep, and delete it to unlink it.
@freezed
abstract class Perch with _$Perch {
  const factory Perch({
    @JsonKey(includeToJson: false) required String id,
    required String name,
    required String memberId,
    @JsonKey(fromJson: PerchSleep.read)
    @Default(PerchSleep.fallback)
    PerchSleep sleep,
    @Default('') String model,
    @NullableTimestampConverter() DateTime? linkedAt,
    @NullableTimestampConverter() DateTime? lastSeenAt,
  }) = _Perch;

  const Perch._();

  factory Perch.fromJson(Map<String, Object?> json) => _$PerchFromJson(json);

  static const nameMaxLength = 40;
  static const quietAfter = Duration(hours: 1);

  bool isQuietAt(DateTime now) {
    final seen = lastSeenAt ?? linkedAt;
    return seen != null && now.difference(seen) > quietAfter;
  }
}

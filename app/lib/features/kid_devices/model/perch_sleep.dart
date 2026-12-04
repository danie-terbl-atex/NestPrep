import 'package:freezed_annotation/freezed_annotation.dart';

part 'perch_sleep.freezed.dart';
part 'perch_sleep.g.dart';

/// A child's night on their Perch, each end in minutes since midnight on the
/// household's clock.
@freezed
abstract class PerchSleep with _$PerchSleep {
  const factory PerchSleep({
    required int windDown,
    required int lightsOut,
    required int wake,
  }) = _PerchSleep;

  const PerchSleep._();

  factory PerchSleep.fromJson(Map<String, Object?> json) =>
      _$PerchSleepFromJson(json);

  static const fallback = PerchSleep(
    windDown: 19 * 60,
    lightsOut: 19 * 60 + 30,
    wake: 6 * 60 + 30,
  );

  static const minutesInDay = 24 * 60;

  static bool isMinute(int minute) => minute >= 0 && minute < minutesInDay;

  /// A stored schedule this build cannot read is the server's default, as the
  /// Perch itself reads it.
  static PerchSleep read(Object? json) => switch (json) {
    {
      'windDown': final int windDown,
      'lightsOut': final int lightsOut,
      'wake': final int wake,
    }
        when isMinute(windDown) && isMinute(lightsOut) && isMinute(wake) =>
      PerchSleep(windDown: windDown, lightsOut: lightsOut, wake: wake),
    _ => fallback,
  };
}

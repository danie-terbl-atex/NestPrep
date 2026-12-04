// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'perch_sleep.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_PerchSleep _$PerchSleepFromJson(Map<String, dynamic> json) => _PerchSleep(
  windDown: (json['windDown'] as num).toInt(),
  lightsOut: (json['lightsOut'] as num).toInt(),
  wake: (json['wake'] as num).toInt(),
);

Map<String, dynamic> _$PerchSleepToJson(_PerchSleep instance) =>
    <String, dynamic>{
      'windDown': instance.windDown,
      'lightsOut': instance.lightsOut,
      'wake': instance.wake,
    };

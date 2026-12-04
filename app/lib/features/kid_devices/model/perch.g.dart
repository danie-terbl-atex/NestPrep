// GENERATED CODE - DO NOT MODIFY BY HAND

part of 'perch.dart';

// **************************************************************************
// JsonSerializableGenerator
// **************************************************************************

_Perch _$PerchFromJson(Map<String, dynamic> json) => _Perch(
  id: json['id'] as String,
  name: json['name'] as String,
  memberId: json['memberId'] as String,
  sleep: json['sleep'] == null
      ? PerchSleep.fallback
      : PerchSleep.read(json['sleep']),
  model: json['model'] as String? ?? '',
  linkedAt: const NullableTimestampConverter().fromJson(json['linkedAt']),
  lastSeenAt: const NullableTimestampConverter().fromJson(json['lastSeenAt']),
);

Map<String, dynamic> _$PerchToJson(_Perch instance) => <String, dynamic>{
  'name': instance.name,
  'memberId': instance.memberId,
  'sleep': instance.sleep.toJson(),
  'model': instance.model,
  'linkedAt': const NullableTimestampConverter().toJson(instance.linkedAt),
  'lastSeenAt': const NullableTimestampConverter().toJson(instance.lastSeenAt),
};

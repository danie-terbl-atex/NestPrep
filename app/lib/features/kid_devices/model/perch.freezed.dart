// GENERATED CODE - DO NOT MODIFY BY HAND
// coverage:ignore-file
// ignore_for_file: type=lint, type=warning, deprecated_member_use, deprecated_member_use_from_same_package
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'perch.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// dart format off
T _$identity<T>(T value) => value;

/// @nodoc
mixin _$Perch {

@JsonKey(includeToJson: false) String get id; String get name; String get memberId;@JsonKey(fromJson: PerchSleep.read) PerchSleep get sleep; String get model;@NullableTimestampConverter() DateTime? get linkedAt;@NullableTimestampConverter() DateTime? get lastSeenAt;
/// Create a copy of Perch
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$PerchCopyWith<Perch> get copyWith => _$PerchCopyWithImpl<Perch>(this as Perch, _$identity);

  /// Serializes this Perch to a JSON map.
  Map<String, dynamic> toJson();


@override
bool operator ==(Object other) {
  final _this = this as Perch;
  return identical(this, other) || (other.runtimeType == runtimeType&&other is Perch&&(identical(other.id, _this.id) || other.id == _this.id)&&(identical(other.name, _this.name) || other.name == _this.name)&&(identical(other.memberId, _this.memberId) || other.memberId == _this.memberId)&&(identical(other.sleep, _this.sleep) || other.sleep == _this.sleep)&&(identical(other.model, _this.model) || other.model == _this.model)&&(identical(other.linkedAt, _this.linkedAt) || other.linkedAt == _this.linkedAt)&&(identical(other.lastSeenAt, _this.lastSeenAt) || other.lastSeenAt == _this.lastSeenAt));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
  final _this = this as Perch;
  return Object.hash(runtimeType,_this.id,_this.name,_this.memberId,_this.sleep,_this.model,_this.linkedAt,_this.lastSeenAt);
}

@override
String toString() {
  final _this = this as Perch;
  return 'Perch(id: ${_this.id}, name: ${_this.name}, memberId: ${_this.memberId}, sleep: ${_this.sleep}, model: ${_this.model}, linkedAt: ${_this.linkedAt}, lastSeenAt: ${_this.lastSeenAt})';
}


}

/// @nodoc
abstract mixin class $PerchCopyWith<$Res>  {
  factory $PerchCopyWith(Perch value, $Res Function(Perch) _then) = _$PerchCopyWithImpl;
@useResult
$Res call({
@JsonKey(includeToJson: false) String id, String name, String memberId,@JsonKey(fromJson: PerchSleep.read) PerchSleep sleep, String model,@NullableTimestampConverter() DateTime? linkedAt,@NullableTimestampConverter() DateTime? lastSeenAt
});


$PerchSleepCopyWith<$Res> get sleep;

}
/// @nodoc
class _$PerchCopyWithImpl<$Res>
    implements $PerchCopyWith<$Res> {
  _$PerchCopyWithImpl(this._self, this._then);

  final Perch _self;
  final $Res Function(Perch) _then;

/// Create a copy of Perch
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? id = null,Object? name = null,Object? memberId = null,Object? sleep = null,Object? model = null,Object? linkedAt = freezed,Object? lastSeenAt = freezed,}) {
  return _then(Perch(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,memberId: null == memberId ? _self.memberId : memberId // ignore: cast_nullable_to_non_nullable
as String,sleep: null == sleep ? _self.sleep : sleep // ignore: cast_nullable_to_non_nullable
as PerchSleep,model: null == model ? _self.model : model // ignore: cast_nullable_to_non_nullable
as String,linkedAt: freezed == linkedAt ? _self.linkedAt : linkedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,lastSeenAt: freezed == lastSeenAt ? _self.lastSeenAt : lastSeenAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}
/// Create a copy of Perch
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$PerchSleepCopyWith<$Res> get sleep {
  
  return $PerchSleepCopyWith<$Res>(_self.sleep, (value) {
    return _then(_self.copyWith(sleep: value));
  });
}
}


/// Adds pattern-matching-related methods to [Perch].
extension PerchPatterns on Perch {
/// A variant of `map` that fallback to returning `orElse`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _Perch value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _Perch() when $default != null:
return $default(_that);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// Callbacks receives the raw object, upcasted.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case final Subclass2 value:
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _Perch value)  $default,){
final _that = this;
switch (_that) {
case _Perch():
return $default(_that);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `map` that fallback to returning `null`.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case final Subclass value:
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _Perch value)?  $default,){
final _that = this;
switch (_that) {
case _Perch() when $default != null:
return $default(_that);case _:
  return null;

}
}
/// A variant of `when` that fallback to an `orElse` callback.
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return orElse();
/// }
/// ```

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function(@JsonKey(includeToJson: false)  String id,  String name,  String memberId, @JsonKey(fromJson: PerchSleep.read)  PerchSleep sleep,  String model, @NullableTimestampConverter()  DateTime? linkedAt, @NullableTimestampConverter()  DateTime? lastSeenAt)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _Perch() when $default != null:
return $default(_that.id,_that.name,_that.memberId,_that.sleep,_that.model,_that.linkedAt,_that.lastSeenAt);case _:
  return orElse();

}
}
/// A `switch`-like method, using callbacks.
///
/// As opposed to `map`, this offers destructuring.
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case Subclass2(:final field2):
///     return ...;
/// }
/// ```

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function(@JsonKey(includeToJson: false)  String id,  String name,  String memberId, @JsonKey(fromJson: PerchSleep.read)  PerchSleep sleep,  String model, @NullableTimestampConverter()  DateTime? linkedAt, @NullableTimestampConverter()  DateTime? lastSeenAt)  $default,) {final _that = this;
switch (_that) {
case _Perch():
return $default(_that.id,_that.name,_that.memberId,_that.sleep,_that.model,_that.linkedAt,_that.lastSeenAt);case _:
  throw StateError('Unexpected subclass');

}
}
/// A variant of `when` that fallback to returning `null`
///
/// It is equivalent to doing:
/// ```dart
/// switch (sealedClass) {
///   case Subclass(:final field):
///     return ...;
///   case _:
///     return null;
/// }
/// ```

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function(@JsonKey(includeToJson: false)  String id,  String name,  String memberId, @JsonKey(fromJson: PerchSleep.read)  PerchSleep sleep,  String model, @NullableTimestampConverter()  DateTime? linkedAt, @NullableTimestampConverter()  DateTime? lastSeenAt)?  $default,) {final _that = this;
switch (_that) {
case _Perch() when $default != null:
return $default(_that.id,_that.name,_that.memberId,_that.sleep,_that.model,_that.linkedAt,_that.lastSeenAt);case _:
  return null;

}
}

}

/// @nodoc
@JsonSerializable()

class _Perch extends Perch {
  const _Perch({@JsonKey(includeToJson: false) required this.id, required this.name, required this.memberId, @JsonKey(fromJson: PerchSleep.read) this.sleep = PerchSleep.fallback, this.model = '', @NullableTimestampConverter() this.linkedAt, @NullableTimestampConverter() this.lastSeenAt}): super._();
  factory _Perch.fromJson(Map<String, dynamic> json) => _$PerchFromJson(json);

@override@JsonKey(includeToJson: false) final  String id;
@override final  String name;
@override final  String memberId;
@override@JsonKey(fromJson: PerchSleep.read) final  PerchSleep sleep;
@override@JsonKey() final  String model;
@override@NullableTimestampConverter() final  DateTime? linkedAt;
@override@NullableTimestampConverter() final  DateTime? lastSeenAt;

/// Create a copy of Perch
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$PerchCopyWith<_Perch> get copyWith => __$PerchCopyWithImpl<_Perch>(this, _$identity);

@override
Map<String, dynamic> toJson() {
  return _$PerchToJson(this, );
}

@override
bool operator ==(Object other) {
    return identical(this, other) || (other.runtimeType == runtimeType&&other is _Perch&&(identical(other.id, id) || other.id == id)&&(identical(other.name, name) || other.name == name)&&(identical(other.memberId, memberId) || other.memberId == memberId)&&(identical(other.sleep, sleep) || other.sleep == sleep)&&(identical(other.model, model) || other.model == model)&&(identical(other.linkedAt, linkedAt) || other.linkedAt == linkedAt)&&(identical(other.lastSeenAt, lastSeenAt) || other.lastSeenAt == lastSeenAt));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
    return Object.hash(runtimeType,id,name,memberId,sleep,model,linkedAt,lastSeenAt);
}

@override
String toString() {
    return 'Perch(id: $id, name: $name, memberId: $memberId, sleep: $sleep, model: $model, linkedAt: $linkedAt, lastSeenAt: $lastSeenAt)';
}


}

/// @nodoc
abstract mixin class _$PerchCopyWith<$Res> implements $PerchCopyWith<$Res> {
  factory _$PerchCopyWith(_Perch value, $Res Function(_Perch) _then) = __$PerchCopyWithImpl;
@override @useResult
$Res call({
@JsonKey(includeToJson: false) String id, String name, String memberId,@JsonKey(fromJson: PerchSleep.read) PerchSleep sleep, String model,@NullableTimestampConverter() DateTime? linkedAt,@NullableTimestampConverter() DateTime? lastSeenAt
});


@override $PerchSleepCopyWith<$Res> get sleep;

}
/// @nodoc
class __$PerchCopyWithImpl<$Res>
    implements _$PerchCopyWith<$Res> {
  __$PerchCopyWithImpl(this._self, this._then);

  final _Perch _self;
  final $Res Function(_Perch) _then;

/// Create a copy of Perch
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? id = null,Object? name = null,Object? memberId = null,Object? sleep = null,Object? model = null,Object? linkedAt = freezed,Object? lastSeenAt = freezed,}) {
  return _then(_Perch(
id: null == id ? _self.id : id // ignore: cast_nullable_to_non_nullable
as String,name: null == name ? _self.name : name // ignore: cast_nullable_to_non_nullable
as String,memberId: null == memberId ? _self.memberId : memberId // ignore: cast_nullable_to_non_nullable
as String,sleep: null == sleep ? _self.sleep : sleep // ignore: cast_nullable_to_non_nullable
as PerchSleep,model: null == model ? _self.model : model // ignore: cast_nullable_to_non_nullable
as String,linkedAt: freezed == linkedAt ? _self.linkedAt : linkedAt // ignore: cast_nullable_to_non_nullable
as DateTime?,lastSeenAt: freezed == lastSeenAt ? _self.lastSeenAt : lastSeenAt // ignore: cast_nullable_to_non_nullable
as DateTime?,
  ));
}

/// Create a copy of Perch
/// with the given fields replaced by the non-null parameter values.
@override
@pragma('vm:prefer-inline')
$PerchSleepCopyWith<$Res> get sleep {
  
  return $PerchSleepCopyWith<$Res>(_self.sleep, (value) {
    return _then(_self.copyWith(sleep: value));
  });
}
}

// dart format on

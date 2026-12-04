// GENERATED CODE - DO NOT MODIFY BY HAND
// coverage:ignore-file
// ignore_for_file: type=lint, type=warning, deprecated_member_use, deprecated_member_use_from_same_package
// ignore_for_file: unused_element, deprecated_member_use, deprecated_member_use_from_same_package, use_function_type_syntax_for_parameters, unnecessary_const, avoid_init_to_null, invalid_override_different_default_values_named, prefer_expression_function_bodies, annotate_overrides, invalid_annotation_target, unnecessary_question_mark

part of 'perch_sleep.dart';

// **************************************************************************
// FreezedGenerator
// **************************************************************************

// GENERATED CODE - DO NOT MODIFY BY HAND
// dart format off
T _$identity<T>(T value) => value;

/// @nodoc
mixin _$PerchSleep {

 int get windDown; int get lightsOut; int get wake;
/// Create a copy of PerchSleep
/// with the given fields replaced by the non-null parameter values.
@JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
$PerchSleepCopyWith<PerchSleep> get copyWith => _$PerchSleepCopyWithImpl<PerchSleep>(this as PerchSleep, _$identity);

  /// Serializes this PerchSleep to a JSON map.
  Map<String, dynamic> toJson();


@override
bool operator ==(Object other) {
  final _this = this as PerchSleep;
  return identical(this, other) || (other.runtimeType == runtimeType&&other is PerchSleep&&(identical(other.windDown, _this.windDown) || other.windDown == _this.windDown)&&(identical(other.lightsOut, _this.lightsOut) || other.lightsOut == _this.lightsOut)&&(identical(other.wake, _this.wake) || other.wake == _this.wake));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
  final _this = this as PerchSleep;
  return Object.hash(runtimeType,_this.windDown,_this.lightsOut,_this.wake);
}

@override
String toString() {
  final _this = this as PerchSleep;
  return 'PerchSleep(windDown: ${_this.windDown}, lightsOut: ${_this.lightsOut}, wake: ${_this.wake})';
}


}

/// @nodoc
abstract mixin class $PerchSleepCopyWith<$Res>  {
  factory $PerchSleepCopyWith(PerchSleep value, $Res Function(PerchSleep) _then) = _$PerchSleepCopyWithImpl;
@useResult
$Res call({
 int windDown, int lightsOut, int wake
});




}
/// @nodoc
class _$PerchSleepCopyWithImpl<$Res>
    implements $PerchSleepCopyWith<$Res> {
  _$PerchSleepCopyWithImpl(this._self, this._then);

  final PerchSleep _self;
  final $Res Function(PerchSleep) _then;

/// Create a copy of PerchSleep
/// with the given fields replaced by the non-null parameter values.
@pragma('vm:prefer-inline') @override $Res call({Object? windDown = null,Object? lightsOut = null,Object? wake = null,}) {
  return _then(PerchSleep(
windDown: null == windDown ? _self.windDown : windDown // ignore: cast_nullable_to_non_nullable
as int,lightsOut: null == lightsOut ? _self.lightsOut : lightsOut // ignore: cast_nullable_to_non_nullable
as int,wake: null == wake ? _self.wake : wake // ignore: cast_nullable_to_non_nullable
as int,
  ));
}

}


/// Adds pattern-matching-related methods to [PerchSleep].
extension PerchSleepPatterns on PerchSleep {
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

@optionalTypeArgs TResult maybeMap<TResult extends Object?>(TResult Function( _PerchSleep value)?  $default,{required TResult orElse(),}){
final _that = this;
switch (_that) {
case _PerchSleep() when $default != null:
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

@optionalTypeArgs TResult map<TResult extends Object?>(TResult Function( _PerchSleep value)  $default,){
final _that = this;
switch (_that) {
case _PerchSleep():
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

@optionalTypeArgs TResult? mapOrNull<TResult extends Object?>(TResult? Function( _PerchSleep value)?  $default,){
final _that = this;
switch (_that) {
case _PerchSleep() when $default != null:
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

@optionalTypeArgs TResult maybeWhen<TResult extends Object?>(TResult Function( int windDown,  int lightsOut,  int wake)?  $default,{required TResult orElse(),}) {final _that = this;
switch (_that) {
case _PerchSleep() when $default != null:
return $default(_that.windDown,_that.lightsOut,_that.wake);case _:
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

@optionalTypeArgs TResult when<TResult extends Object?>(TResult Function( int windDown,  int lightsOut,  int wake)  $default,) {final _that = this;
switch (_that) {
case _PerchSleep():
return $default(_that.windDown,_that.lightsOut,_that.wake);case _:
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

@optionalTypeArgs TResult? whenOrNull<TResult extends Object?>(TResult? Function( int windDown,  int lightsOut,  int wake)?  $default,) {final _that = this;
switch (_that) {
case _PerchSleep() when $default != null:
return $default(_that.windDown,_that.lightsOut,_that.wake);case _:
  return null;

}
}

}

/// @nodoc
@JsonSerializable()

class _PerchSleep extends PerchSleep {
  const _PerchSleep({required this.windDown, required this.lightsOut, required this.wake}): super._();
  factory _PerchSleep.fromJson(Map<String, dynamic> json) => _$PerchSleepFromJson(json);

@override final  int windDown;
@override final  int lightsOut;
@override final  int wake;

/// Create a copy of PerchSleep
/// with the given fields replaced by the non-null parameter values.
@override @JsonKey(includeFromJson: false, includeToJson: false)
@pragma('vm:prefer-inline')
_$PerchSleepCopyWith<_PerchSleep> get copyWith => __$PerchSleepCopyWithImpl<_PerchSleep>(this, _$identity);

@override
Map<String, dynamic> toJson() {
  return _$PerchSleepToJson(this, );
}

@override
bool operator ==(Object other) {
    return identical(this, other) || (other.runtimeType == runtimeType&&other is _PerchSleep&&(identical(other.windDown, windDown) || other.windDown == windDown)&&(identical(other.lightsOut, lightsOut) || other.lightsOut == lightsOut)&&(identical(other.wake, wake) || other.wake == wake));
}

@JsonKey(includeFromJson: false, includeToJson: false)
@override
int get hashCode {
    return Object.hash(runtimeType,windDown,lightsOut,wake);
}

@override
String toString() {
    return 'PerchSleep(windDown: $windDown, lightsOut: $lightsOut, wake: $wake)';
}


}

/// @nodoc
abstract mixin class _$PerchSleepCopyWith<$Res> implements $PerchSleepCopyWith<$Res> {
  factory _$PerchSleepCopyWith(_PerchSleep value, $Res Function(_PerchSleep) _then) = __$PerchSleepCopyWithImpl;
@override @useResult
$Res call({
 int windDown, int lightsOut, int wake
});




}
/// @nodoc
class __$PerchSleepCopyWithImpl<$Res>
    implements _$PerchSleepCopyWith<$Res> {
  __$PerchSleepCopyWithImpl(this._self, this._then);

  final _PerchSleep _self;
  final $Res Function(_PerchSleep) _then;

/// Create a copy of PerchSleep
/// with the given fields replaced by the non-null parameter values.
@override @pragma('vm:prefer-inline') $Res call({Object? windDown = null,Object? lightsOut = null,Object? wake = null,}) {
  return _then(_PerchSleep(
windDown: null == windDown ? _self.windDown : windDown // ignore: cast_nullable_to_non_nullable
as int,lightsOut: null == lightsOut ? _self.lightsOut : lightsOut // ignore: cast_nullable_to_non_nullable
as int,wake: null == wake ? _self.wake : wake // ignore: cast_nullable_to_non_nullable
as int,
  ));
}


}

// dart format on

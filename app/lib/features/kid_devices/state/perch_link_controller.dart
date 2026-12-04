import 'package:flutter/foundation.dart';

import '../../../shared/copy/perch_copy.dart';
import '../../../shared/failure/app_failure.dart';
import '../../household/model/member.dart';
import '../data/perch_directory.dart';
import '../model/perch.dart';
import '../model/perch_code.dart';

enum PerchLinkStep { code, details, linked }

final class PerchLinkController extends ChangeNotifier {
  PerchLinkController({
    required PerchDirectory perchDirectory,
    required this.householdId,
    required this.kids,
    String? code,
  }) : _directory = perchDirectory,
       _kidId = kids.length == 1 ? kids.single.id : null {
    if (code case final code? when PerchCode.isComplete(code)) {
      _code = code;
      _step = PerchLinkStep.details;
    }
  }

  final PerchDirectory _directory;
  final String householdId;
  final List<Member> kids;

  PerchLinkStep _step = PerchLinkStep.code;
  bool _isTyping = false;
  String _typedCode = '';
  String? _code;
  bool _scanWasNotOurs = false;
  String? _kidId;
  bool _isLinking = false;
  AppFailure? _failure;
  bool _isDisposed = false;

  PerchLinkStep get step => _step;
  bool get isTyping => _isTyping;
  String get typedCode => _typedCode;
  String? get code => _code;
  bool get scanWasNotOurs => _scanWasNotOurs;
  bool get isLinking => _isLinking;
  AppFailure? get failure => _failure;
  bool get canUseTypedCode => PerchCode.isComplete(_typedCode);

  Member? get kid => kids.where((member) => member.id == _kidId).firstOrNull;

  Perch? replacedAmong(List<Perch> linked) =>
      linked.where((perch) => perch.memberId == _kidId).firstOrNull;

  static String defaultNameFor(Member kid) {
    final firstName = kid.displayName.trim().split(RegExp(r'\s+')).first;
    final name = PerchCopy.defaultName(firstName);
    return name.length > Perch.nameMaxLength
        ? name.substring(0, Perch.nameMaxLength)
        : name;
  }

  void typeInstead() {
    _isTyping = true;
    _scanWasNotOurs = false;
    notifyListeners();
  }

  void scanInstead() {
    _isTyping = false;
    notifyListeners();
  }

  void setTypedCode(String typed) {
    final next = PerchCode.normalise(typed);
    if (next == _typedCode) return;
    _typedCode = next;
    notifyListeners();
  }

  void useTypedCode() {
    if (!canUseTypedCode) return;
    _chooseCode(_typedCode);
  }

  void scanned(String raw) {
    if (_step != PerchLinkStep.code || _isTyping) return;
    final code = PerchCode.fromScan(raw);
    if (code == null) {
      if (_scanWasNotOurs) return;
      _scanWasNotOurs = true;
      notifyListeners();
      return;
    }
    _chooseCode(code);
  }

  void differentCode() {
    _step = PerchLinkStep.code;
    _code = null;
    _failure = null;
    _scanWasNotOurs = false;
    notifyListeners();
  }

  void chooseKid(String memberId) {
    if (memberId == _kidId || !kids.any((member) => member.id == memberId)) {
      return;
    }
    _kidId = memberId;
    _failure = null;
    notifyListeners();
  }

  Future<void> link(String name) async {
    final code = _code;
    final kidId = _kidId;
    if (_isLinking || code == null || kidId == null) return;
    _isLinking = true;
    _failure = null;
    notifyListeners();
    try {
      await _directory.claimPairing(
        householdId: householdId,
        code: code,
        memberId: kidId,
        name: name.trim(),
      );
      _step = PerchLinkStep.linked;
    } on AppFailure catch (failure) {
      _failure = failure;
    } finally {
      _isLinking = false;
      if (!_isDisposed) notifyListeners();
    }
  }

  void _chooseCode(String code) {
    _code = code;
    _scanWasNotOurs = false;
    _failure = null;
    _step = PerchLinkStep.details;
    notifyListeners();
  }

  @override
  void dispose() {
    _isDisposed = true;
    super.dispose();
  }
}

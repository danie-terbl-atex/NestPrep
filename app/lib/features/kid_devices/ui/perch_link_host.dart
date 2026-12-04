import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:provider/provider.dart';

import '../../../app/perch_route.dart';
import '../../../shared/copy/perch_copy.dart';
import '../../../shared/flags/feature_flags_controller.dart';
import '../../household/model/household_place.dart';
import '../../household/model/household_view.dart';
import '../state/pending_perch_code.dart';

/// Takes a Perch code that arrived as a link to *Link a Perch* with the code
/// already in, for whoever may link one; anybody else is told who can.
class PerchLinkHost extends StatefulWidget {
  const PerchLinkHost({required this.child, super.key});

  final Widget child;

  @override
  State<PerchLinkHost> createState() => _PerchLinkHostState();
}

class _PerchLinkHostState extends State<PerchLinkHost> {
  bool _isTaking = false;

  void _take(PendingPerchCode pending) {
    _isTaking = true;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      _isTaking = false;
      if (!mounted) return;
      final code = pending.take();
      if (code == null) return;
      final view = context.read<HouseholdView>();
      final flags = context.read<FeatureFlagsController>().flags;
      if (HouseholdPlace.perch.isOpenTo(view, flags)) {
        context.push(PerchRoute.linkPathFor(view.household.id, code));
        return;
      }
      ScaffoldMessenger.maybeOf(
        context,
      )?.showSnackBar(const SnackBar(content: Text(PerchCopy.linkNeedsFamily)));
    });
  }

  @override
  Widget build(BuildContext context) {
    final pending = context.watch<PendingPerchCode?>();
    // The perch switch is off until the flags document answers, so a link
    // that opened the app waits for it rather than being refused on a guess.
    if (pending?.code != null &&
        !_isTaking &&
        context.watch<FeatureFlagsController>().hasSettled) {
      _take(pending!);
    }
    return widget.child;
  }
}

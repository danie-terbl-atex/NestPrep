import 'package:flutter/material.dart';

import '../../../design/nest_kit.dart';
import '../../../shared/copy/perch_copy.dart';
import '../../../shared/format/nest_dates.dart';
import '../../../shared/time/household_clock.dart';
import '../../avatars/ui/member_avatar.dart';
import '../../household/model/member.dart';
import '../model/perch.dart';

class PerchCard extends StatelessWidget {
  const PerchCard({
    required this.perch,
    required this.kid,
    required this.clock,
    required this.onTap,
    super.key,
  });

  final Perch perch;
  final Member? kid;
  final HouseholdClock clock;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final now = clock.now;
    final isQuiet = perch.isQuietAt(now);
    final kid = this.kid;
    final sleep = perch.sleep;
    return NestCard(
      variant: NestCardVariant.flat,
      padding: EdgeInsets.zero,
      child: NestListRow(
        title: perch.name,
        subtitle: [
          kid?.displayName ?? PerchCopy.childGone,
          PerchCopy.sleepSummary(
            NestDates.timeOfDay(sleep.lightsOut),
            NestDates.timeOfDay(sleep.wake),
          ),
        ].join(' · '),
        leading: kid == null
            ? const NestIconTile(
                icon: LucideIcons.bird,
                tint: NestTileTint.lilac,
              )
            : MemberAvatar(member: kid),
        trailing: const Icon(LucideIcons.chevronRight),
        footer: _SeenLine(
          label: _seen(now, isQuiet: isQuiet),
          isQuiet: isQuiet,
        ),
        onTap: onTap,
      ),
    );
  }

  String _seen(DateTime now, {required bool isQuiet}) {
    final seen = perch.lastSeenAt;
    if (seen == null) {
      return isQuiet ? PerchCopy.notHeardSinceLinked : PerchCopy.waitingToHear;
    }
    return isQuiet
        ? PerchCopy.lastSeen(
            NestDates.moment(
              clock.dateOf(seen),
              clock.today,
              clock.minutesOfDay(seen),
            ),
          )
        : PerchCopy.seen(NestDates.ago(now.difference(seen)));
  }
}

class _SeenLine extends StatelessWidget {
  const _SeenLine({required this.label, required this.isQuiet});

  final String label;
  final bool isQuiet;

  @override
  Widget build(BuildContext context) {
    final nest = NestTheme.of(context);
    final ink = isQuiet ? nest.colors.warning : nest.colors.inkSecondary;
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(
          isQuiet ? LucideIcons.clockAlert : LucideIcons.clock,
          size: NestSize.iconSmall,
          color: ink,
        ),
        const SizedBox(width: NestSpace.xs),
        Expanded(
          child: Text(label, style: nest.text.label.copyWith(color: ink)),
        ),
      ],
    );
  }
}

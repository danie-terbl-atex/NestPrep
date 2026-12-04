import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../design/nest_kit.dart';
import '../../../shared/copy/app_copy.dart';
import '../../../shared/time/household_clock.dart';
import '../../../shared/ui/back_leading.dart';
import '../../accounts/ui/account_menu_button.dart';
import '../model/perch.dart';
import '../state/perches_controller.dart';
import 'perch_card.dart';
import 'perch_link_sheet.dart';
import 'perch_sheet.dart';

class PerchesScreen extends StatefulWidget {
  const PerchesScreen({this.linkCode, super.key});

  final String? linkCode;

  @override
  State<PerchesScreen> createState() => _PerchesScreenState();
}

class _PerchesScreenState extends State<PerchesScreen> {
  @override
  void initState() {
    super.initState();
    final code = widget.linkCode;
    if (code == null) return;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      showPerchLinkSheet(
        context: context,
        controller: context.read<PerchesController>(),
        code: code,
      );
    });
  }

  @override
  Widget build(BuildContext context) {
    final controller = context.watch<PerchesController>();
    final failure = controller.actionFailure;
    return NestScaffold(
      title: PerchCopy.title,
      leading: backLeading(context),
      trailing: const [AccountMenuButton()],
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (failure != null && !controller.isInSheet)
            Padding(
              padding: const EdgeInsets.only(bottom: NestSpace.lg),
              child: NestBanner(
                message: AppCopy.failure(failure),
                tone: NestBannerTone.danger,
                actionLabel: AppCopy.back,
                onAction: controller.dismissActionFailure,
              ),
            ),
          Expanded(
            child: NestAsyncView<List<Perch>>(
              state: controller.perches,
              isEmpty: (perches) => perches.isEmpty,
              onRetry: controller.retry,
              emptyBuilder: (context) => NestEmptyView(
                title: PerchCopy.emptyTitle,
                message: PerchCopy.emptyBody,
                icon: LucideIcons.bird,
                actionLabel: PerchCopy.link,
                onAction: () => showPerchLinkSheet(
                  context: context,
                  controller: controller,
                ),
              ),
              dataBuilder: (context, perches) =>
                  _Perches(perches: perches, controller: controller),
            ),
          ),
        ],
      ),
    );
  }
}

class _Perches extends StatelessWidget {
  const _Perches({required this.perches, required this.controller});

  final List<Perch> perches;
  final PerchesController controller;

  @override
  Widget build(BuildContext context) {
    final nest = NestTheme.of(context);
    final clock = context.read<HouseholdClock>();
    return ListView(
      padding: const EdgeInsets.only(bottom: NestSpace.huge),
      children: [
        Text(PerchCopy.intro, style: nest.text.bodySecondary),
        const SizedBox(height: NestSpace.lg),
        for (final perch in perches)
          Padding(
            padding: const EdgeInsets.only(bottom: NestSpace.md),
            child: PerchCard(
              key: ValueKey(perch.id),
              perch: perch,
              kid: controller.kidById(perch.memberId),
              clock: clock,
              onTap: () => showPerchSheet(
                context: context,
                controller: controller,
                perch: perch,
              ),
            ),
          ),
        const SizedBox(height: NestSpace.sm),
        NestButton(
          label: PerchCopy.link,
          icon: LucideIcons.plus,
          variant: NestButtonVariant.tonal,
          onPressed: () =>
              showPerchLinkSheet(context: context, controller: controller),
        ),
      ],
    );
  }
}

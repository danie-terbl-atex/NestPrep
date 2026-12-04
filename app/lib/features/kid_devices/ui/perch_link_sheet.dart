import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../design/nest_kit.dart';
import '../../../shared/copy/app_copy.dart';
import '../../household/model/member.dart';
import '../../household/ui/member_picker.dart';
import '../../kid_accounts/ui/kid_code_field.dart';
import '../../photo_frames/ui/frame_name_field.dart';
import '../../photo_frames/ui/frame_scanner.dart';
import '../data/perch_directory.dart';
import '../state/perch_link_controller.dart';
import '../state/perches_controller.dart';

Future<void> showPerchLinkSheet({
  required BuildContext context,
  required PerchesController controller,
  String? code,
}) {
  final directory = context.read<PerchDirectory>();
  final scanner = context.read<FrameScanner>();
  return showNestSheet<void>(
    context: context,
    title: PerchCopy.link,
    builder: (_) => MultiProvider(
      providers: [
        ChangeNotifierProvider.value(value: controller),
        ChangeNotifierProvider(
          create: (_) => PerchLinkController(
            perchDirectory: directory,
            householdId: controller.householdId,
            kids: controller.kids,
            code: code,
          ),
        ),
      ],
      child: _LinkSheetBody(scanner: scanner),
    ),
  );
}

class _LinkSheetBody extends StatefulWidget {
  const _LinkSheetBody({required this.scanner});

  final FrameScanner scanner;

  @override
  State<_LinkSheetBody> createState() => _LinkSheetBodyState();
}

class _LinkSheetBodyState extends State<_LinkSheetBody> {
  late final TextEditingController _name;

  @override
  void initState() {
    super.initState();
    final kid = context.read<PerchLinkController>().kid;
    _name = TextEditingController(
      text: kid == null ? '' : PerchLinkController.defaultNameFor(kid),
    );
  }

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  void _chooseKid(PerchLinkController link, Member kid) {
    final previous = link.kid;
    final keptDefault =
        _name.text.trim().isEmpty ||
        (previous != null &&
            _name.text == PerchLinkController.defaultNameFor(previous));
    if (keptDefault) _name.text = PerchLinkController.defaultNameFor(kid);
    link.chooseKid(kid.id);
  }

  @override
  Widget build(BuildContext context) {
    final link = context.watch<PerchLinkController>();
    final beat = switch (link.step) {
      PerchLinkStep.code when link.isTyping => _TypeCode(link: link),
      PerchLinkStep.code => _ScanCode(link: link, scanner: widget.scanner),
      PerchLinkStep.details => _Details(
        link: link,
        name: _name,
        onNameChanged: () => setState(() {}),
        onKidChosen: (kid) => _chooseKid(link, kid),
      ),
      PerchLinkStep.linked => const _Linked(),
    };
    return SingleChildScrollView(
      child: AnimatedSwitcher(
        duration: NestMotion.of(context).standard,
        child: KeyedSubtree(
          key: ValueKey((link.step, link.isTyping)),
          child: beat,
        ),
      ),
    );
  }
}

class _ScanCode extends StatelessWidget {
  const _ScanCode({required this.link, required this.scanner});

  final PerchLinkController link;
  final FrameScanner scanner;

  @override
  Widget build(BuildContext context) {
    final nest = NestTheme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(PerchCopy.scanBody, style: nest.text.bodySecondary),
        const SizedBox(height: NestSpace.lg),
        ClipRRect(
          borderRadius: BorderRadius.circular(NestRadius.lg),
          child: SizedBox(
            height: NestSize.previewHeight,
            child: scanner.build(onScanned: link.scanned),
          ),
        ),
        if (link.scanWasNotOurs) ...[
          const SizedBox(height: NestSpace.lg),
          const NestBanner(
            message: PerchCopy.notAPerchCode,
            tone: NestBannerTone.warning,
          ),
        ],
        const SizedBox(height: NestSpace.lg),
        NestButton(
          label: PerchCopy.typeInstead,
          icon: LucideIcons.keyboard,
          variant: NestButtonVariant.ghost,
          onPressed: link.typeInstead,
        ),
      ],
    );
  }
}

class _TypeCode extends StatelessWidget {
  const _TypeCode({required this.link});

  final PerchLinkController link;

  @override
  Widget build(BuildContext context) {
    final nest = NestTheme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        Text(PerchCopy.typeBody, style: nest.text.bodySecondary),
        const SizedBox(height: NestSpace.lg),
        KidCodeField(
          code: link.typedCode,
          label: PerchCopy.codeFieldLabel,
          onChanged: link.setTypedCode,
          onSubmitted: link.useTypedCode,
        ),
        const SizedBox(height: NestSpace.xl),
        NestButton(
          label: PerchCopy.next,
          icon: LucideIcons.arrowRight,
          onPressed: link.canUseTypedCode ? link.useTypedCode : null,
        ),
        const SizedBox(height: NestSpace.sm),
        NestButton(
          label: PerchCopy.scanInstead,
          icon: LucideIcons.scanQrCode,
          variant: NestButtonVariant.ghost,
          onPressed: link.scanInstead,
        ),
      ],
    );
  }
}

class _Details extends StatelessWidget {
  const _Details({
    required this.link,
    required this.name,
    required this.onNameChanged,
    required this.onKidChosen,
  });

  final PerchLinkController link;
  final TextEditingController name;
  final VoidCallback onNameChanged;
  final ValueChanged<Member> onKidChosen;

  @override
  Widget build(BuildContext context) {
    final nest = NestTheme.of(context);
    final failure = link.failure;
    final kid = link.kid;
    final replaces = link.replacedAmong(
      context.watch<PerchesController>().linked,
    );
    final canLink = kid != null && PerchesController.isValidName(name.text);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (failure != null) ...[
          NestBanner(
            message: AppCopy.failure(failure),
            tone: NestBannerTone.danger,
          ),
          const SizedBox(height: NestSpace.lg),
        ],
        NestListRow(
          title: PerchCopy.codeFound(link.code ?? ''),
          leading: const NestIconTile(
            icon: LucideIcons.bird,
            tint: NestTileTint.lilac,
            size: NestSize.avatarMedium,
          ),
        ),
        const SizedBox(height: NestSpace.lg),
        Text(PerchCopy.whoseTitle, style: nest.text.label),
        const SizedBox(height: NestSpace.sm),
        if (link.kids.isEmpty)
          const NestBanner(
            message: PerchCopy.noChildren,
            tone: NestBannerTone.warning,
          )
        else ...[
          MemberPicker(
            members: link.kids,
            selectedIds: [?kid?.id],
            offersAnyone: false,
            onChanged: link.isLinking
                ? (_) {}
                : (ids) {
                    final chosen = link.kids
                        .where(
                          (member) =>
                              ids.contains(member.id) && member.id != kid?.id,
                        )
                        .firstOrNull;
                    if (chosen != null) onKidChosen(chosen);
                  },
          ),
          const SizedBox(height: NestSpace.sm),
          if (kid != null && replaces != null)
            NestBanner(
              message: PerchCopy.replaces(kid.displayName, replaces.name),
              tone: NestBannerTone.warning,
            )
          else
            Text(PerchCopy.oneEach, style: nest.text.caption),
        ],
        const SizedBox(height: NestSpace.xl),
        FrameNameField(
          controller: name,
          enabled: !link.isLinking,
          onChanged: onNameChanged,
        ),
        const SizedBox(height: NestSpace.xl),
        NestButton(
          label: PerchCopy.linkAction,
          icon: LucideIcons.link,
          isLoading: link.isLinking,
          onPressed: canLink ? () => link.link(name.text) : null,
        ),
        const SizedBox(height: NestSpace.sm),
        NestButton(
          label: PerchCopy.differentCode,
          variant: NestButtonVariant.ghost,
          onPressed: link.isLinking ? null : link.differentCode,
        ),
      ],
    );
  }
}

class _Linked extends StatelessWidget {
  const _Linked();

  @override
  Widget build(BuildContext context) {
    final nest = NestTheme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      mainAxisSize: MainAxisSize.min,
      children: [
        const NestRiseIn(
          child: Center(
            child: NestIconTile(
              icon: LucideIcons.partyPopper,
              tint: NestTileTint.basil,
              size: NestSize.mark,
              iconSize: NestSize.iconMark,
            ),
          ),
        ),
        const SizedBox(height: NestSpace.lg),
        Text(
          PerchCopy.linked,
          textAlign: TextAlign.center,
          style: nest.text.headline,
        ),
        const SizedBox(height: NestSpace.xl),
        NestButton(
          label: PerchCopy.done,
          onPressed: () => Navigator.of(context).pop(),
        ),
      ],
    );
  }
}

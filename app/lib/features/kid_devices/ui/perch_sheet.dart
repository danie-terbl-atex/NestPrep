import 'package:flutter/material.dart';
import 'package:provider/provider.dart';

import '../../../design/nest_kit.dart';
import '../../../shared/copy/app_copy.dart';
import '../../../shared/format/nest_dates.dart';
import '../../../shared/ui/pick_minute_of_day.dart';
import '../../notifications/ui/setting_time_row.dart';
import '../../photo_frames/ui/frame_name_field.dart';
import '../model/perch.dart';
import '../model/perch_sleep.dart';
import '../state/perches_controller.dart';

Future<void> showPerchSheet({
  required BuildContext context,
  required PerchesController controller,
  required Perch perch,
}) async {
  controller.openSheet();
  await showNestSheet<void>(
    context: context,
    title: PerchCopy.editTitle,
    builder: (_) => ChangeNotifierProvider.value(
      value: controller,
      child: _PerchSheetBody(perch: perch),
    ),
  );
  controller.closeSheet();
}

class _PerchSheetBody extends StatefulWidget {
  const _PerchSheetBody({required this.perch});

  final Perch perch;

  @override
  State<_PerchSheetBody> createState() => _PerchSheetBodyState();
}

class _PerchSheetBodyState extends State<_PerchSheetBody> {
  late final TextEditingController _name = TextEditingController(
    text: widget.perch.name,
  );
  late PerchSleep _sleep = widget.perch.sleep;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _pick(
    int initial,
    PerchSleep Function(int minute) changed,
  ) async {
    final minute = await pickMinuteOfDay(context, initialMinutes: initial);
    if (minute == null || !mounted) return;
    setState(() => _sleep = changed(minute));
  }

  Future<void> _save(PerchesController controller) async {
    final saved = await controller.save(
      widget.perch,
      name: _name.text,
      sleep: _sleep,
    );
    if (saved && mounted) Navigator.of(context).pop();
  }

  Future<void> _unlink(PerchesController controller) async {
    final confirmed = await showNestConfirm(
      context: context,
      title: PerchCopy.unlinkConfirm,
      message: PerchCopy.unlinkBody(widget.perch.name),
      confirmLabel: PerchCopy.unlink,
      cancelLabel: PerchCopy.keep,
      isDangerous: true,
    );
    if (confirmed != true) return;
    final unlinked = await controller.unlink(widget.perch);
    if (unlinked && mounted) Navigator.of(context).pop();
  }

  @override
  Widget build(BuildContext context) {
    final nest = NestTheme.of(context);
    final controller = context.watch<PerchesController>();
    final failure = controller.actionFailure;
    final isSaving = controller.isSaving;
    return SingleChildScrollView(
      child: Column(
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
          FrameNameField(
            controller: _name,
            enabled: !isSaving,
            onChanged: () => setState(() {}),
          ),
          const SizedBox(height: NestSpace.xl),
          Text(PerchCopy.sleepTitle, style: nest.text.label),
          const SizedBox(height: NestSpace.xs),
          Text(PerchCopy.sleepBody, style: nest.text.caption),
          const SizedBox(height: NestSpace.sm),
          SettingTimeRow(
            title: PerchCopy.windDown,
            time: NestDates.timeOfDay(_sleep.windDown),
            onTap: isSaving
                ? null
                : () => _pick(
                    _sleep.windDown,
                    (minute) => _sleep.copyWith(windDown: minute),
                  ),
          ),
          SettingTimeRow(
            title: PerchCopy.lightsOut,
            time: NestDates.timeOfDay(_sleep.lightsOut),
            onTap: isSaving
                ? null
                : () => _pick(
                    _sleep.lightsOut,
                    (minute) => _sleep.copyWith(lightsOut: minute),
                  ),
          ),
          SettingTimeRow(
            title: PerchCopy.wake,
            time: NestDates.timeOfDay(_sleep.wake),
            onTap: isSaving
                ? null
                : () => _pick(
                    _sleep.wake,
                    (minute) => _sleep.copyWith(wake: minute),
                  ),
          ),
          const SizedBox(height: NestSpace.xl),
          NestButton(
            label: PerchCopy.save,
            isLoading: isSaving,
            onPressed: PerchesController.isValidName(_name.text)
                ? () => _save(controller)
                : null,
          ),
          const SizedBox(height: NestSpace.sm),
          NestButton(
            label: PerchCopy.unlink,
            icon: LucideIcons.unlink,
            variant: NestButtonVariant.ghost,
            onPressed: isSaving ? null : () => _unlink(controller),
          ),
        ],
      ),
    );
  }
}

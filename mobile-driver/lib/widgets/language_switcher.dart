import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:flutter/material.dart';

import '../services/locale_controller.dart';

/// Compact EN / ខ្មែរ language switcher backed by [LocaleController].
class LanguageSwitcher extends StatelessWidget {
  const LanguageSwitcher({
    super.key,
    required this.controller,
    this.compact = true,
  });

  final LocaleController controller;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return ListenableBuilder(
      listenable: controller,
      builder: (context, _) {
        return SegmentedButton<String>(
          showSelectedIcon: false,
          selected: {controller.code},
          onSelectionChanged: (selection) {
            if (selection.isNotEmpty) {
              controller.setLanguage(selection.first);
            }
          },
          style: ButtonStyle(
            visualDensity: compact
                ? const VisualDensity(horizontal: -3, vertical: -3)
                : VisualDensity.compact,
            tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            padding: WidgetStatePropertyAll(
              compact
                  ? const EdgeInsets.symmetric(horizontal: 8, vertical: 0)
                  : const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            ),
            minimumSize: WidgetStatePropertyAll(
              compact ? const Size(0, 34) : const Size(0, 40),
            ),
            textStyle: WidgetStatePropertyAll(
              TextStyle(
                fontSize: compact ? 12 : 13,
                fontWeight: FontWeight.w700,
                fontFamilyFallback: const ['NotoSansKhmer'],
              ),
            ),
          ),
          segments: [
            ButtonSegment<String>(
              value: 'en',
              tooltip: l10n.languageNameEnglish,
              label: Semantics(
                label: l10n.languageNameEnglish,
                child: const Text('EN', maxLines: 1, softWrap: false),
              ),
            ),
            ButtonSegment<String>(
              value: 'km',
              tooltip: l10n.languageNameKhmer,
              label: Semantics(
                label: l10n.languageNameKhmer,
                child: const Text('ខ្មែរ', maxLines: 1, softWrap: false),
              ),
            ),
          ],
        );
      },
    );
  }
}

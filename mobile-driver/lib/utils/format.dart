import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:flutter/widgets.dart';

import '../config.dart';

/// Picks the Khmer name when Khmer (`km`) is active and [km] is non-empty,
/// falling back to [en] otherwise.
String pickName(BuildContext context, String en, String km) {
  final isKm = Localizations.localeOf(context).languageCode == 'km';
  final trimmedKm = km.trim();
  final trimmedEn = en.trim();
  if (isKm && trimmedKm.isNotEmpty) return trimmedKm;
  return trimmedEn.isNotEmpty ? trimmedEn : trimmedKm;
}

/// Picks the secondary (inactive-language) name when both languages are
/// non-empty and differ, or `null` otherwise.
String? pickSecondaryName(BuildContext context, String en, String km) {
  final isKm = Localizations.localeOf(context).languageCode == 'km';
  final primary = pickName(context, en, km);
  final secondary = (isKm ? en : km).trim();
  if (secondary.isEmpty || secondary == primary) return null;
  return secondary;
}

/// Formats a Cambodian Riel amount like `40,000៛`.
String formatRiel(int? amount) {
  if (amount == null) return '—';
  final negative = amount < 0;
  final digits = amount.abs().toString();
  final buffer = StringBuffer();
  for (var i = 0; i < digits.length; i++) {
    final fromEnd = digits.length - i;
    if (i > 0 && fromEnd % 3 == 0) {
      buffer.write(',');
    }
    buffer.write(digits[i]);
  }
  return '${negative ? '-' : ''}${buffer.toString()}៛';
}

String _two(int n) => n.toString().padLeft(2, '0');

/// Formats a backend `HH:MM:SS` or `HH:MM` pickup time string into `HH:MM`.
String formatTimeString(String raw) {
  final parts = raw.split(':');
  if (parts.length >= 2) {
    return '${parts[0].padLeft(2, '0')}:${parts[1].padLeft(2, '0')}';
  }
  return raw;
}

String formatDurationMinutes(int minutes, AppLocalizations l10n) {
  if (minutes < 60) return l10n.durationMinutes(minutes);
  final hours = minutes ~/ 60;
  final rem = minutes % 60;
  if (rem == 0) return l10n.durationHours(hours);
  return l10n.durationHoursMinutes(hours, rem);
}

String formatDate(DateTime dt) {
  final local = dt.toLocal();
  return '${local.year}-${_two(local.month)}-${_two(local.day)}';
}

String formatDateTime(DateTime? dt) {
  if (dt == null) return '—';
  final local = dt.toLocal();
  return '${local.year}-${_two(local.month)}-${_two(local.day)} '
      '${_two(local.hour)}:${_two(local.minute)}';
}

String formatTimeOfDay(int hour, int minute) => '${_two(hour)}:${_two(minute)}';

/// Returns a short localized countdown like `14m 20s` or `Expired`.
String formatCountdown(
  DateTime? expiresAt,
  AppLocalizations l10n, {
  DateTime? now,
}) {
  if (expiresAt == null) return '';
  final diff = expiresAt.difference(now ?? DateTime.now());
  if (diff.isNegative || diff.inSeconds == 0) return l10n.countdownExpired;
  final mins = diff.inMinutes;
  final secs = diff.inSeconds % 60;
  if (mins >= 60) {
    final hours = mins ~/ 60;
    final remMins = mins % 60;
    return l10n.countdownHoursMinutes(hours, remMins);
  }
  return l10n.countdownMinutesSeconds(mins, _two(secs));
}

String vehicleTypeLabel(String type, AppLocalizations l10n) {
  switch (type) {
    case 'tuk_tuk':
      return l10n.vehicleTukTuk;
    case 'passapp':
      return l10n.vehiclePassApp;
    case 'remorque':
      return l10n.vehicleRemorque;
    default:
      return type;
  }
}

/// Resolves relative media paths (e.g. `/media/...`) against the active server URL.
String? resolveMediaUrl(String? raw, String baseUrl) {
  if (raw == null || raw.trim().isEmpty) return null;
  final trimmed = raw.trim();
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    return trimmed;
  }
  final origin = AppConfig.normalizeBaseUrl(baseUrl);
  final path = trimmed.startsWith('/') ? trimmed : '/$trimmed';
  return '$origin$path';
}

String maskPhone(String phone) {
  final cleaned = phone.trim();
  if (cleaned.length <= 6) return cleaned;
  final prefix = cleaned.substring(0, 4);
  final suffix = cleaned.substring(cleaned.length - 3);
  return '$prefix ••• ••$suffix';
}

String relativeTime(DateTime? dt, AppLocalizations l10n, {DateTime? now}) {
  if (dt == null) return '';
  final diff = (now ?? DateTime.now()).difference(dt.toLocal());
  if (diff.inSeconds < 60) return l10n.relativeJustNow;
  if (diff.inMinutes < 60) return l10n.relativeMinutesAgo(diff.inMinutes);
  if (diff.inHours < 24) return l10n.relativeHoursAgo(diff.inHours);
  if (diff.inDays < 7) return l10n.relativeDaysAgo(diff.inDays);
  return formatDate(dt);
}

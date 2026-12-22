import '../config.dart';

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

String formatDurationMinutes(int minutes) {
  if (minutes < 60) return '$minutes min';
  final hours = minutes ~/ 60;
  final rem = minutes % 60;
  if (rem == 0) return '$hours hr';
  return '$hours hr $rem min';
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

/// Returns a short countdown like `14m 20s` or `Expired`.
String formatCountdown(DateTime? expiresAt, {DateTime? now}) {
  if (expiresAt == null) return '';
  final diff = expiresAt.difference(now ?? DateTime.now());
  if (diff.isNegative || diff.inSeconds == 0) return 'Expired';
  final mins = diff.inMinutes;
  final secs = diff.inSeconds % 60;
  if (mins >= 60) {
    final hours = mins ~/ 60;
    final remMins = mins % 60;
    return '${hours}h ${remMins}m';
  }
  return '${mins}m ${_two(secs)}s';
}

String vehicleTypeLabel(String type) {
  switch (type) {
    case 'tuk_tuk':
      return 'Tuk-tuk';
    case 'passapp':
      return 'PassApp';
    case 'remorque':
      return 'Remorque';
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

String relativeTime(DateTime? dt, {DateTime? now}) {
  if (dt == null) return '';
  final diff = (now ?? DateTime.now()).difference(dt.toLocal());
  if (diff.inSeconds < 60) return 'Just now';
  if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
  if (diff.inHours < 24) return '${diff.inHours}h ago';
  if (diff.inDays < 7) return '${diff.inDays}d ago';
  return formatDate(dt);
}

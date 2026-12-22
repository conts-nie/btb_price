import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:flutter/material.dart';

/// Compact pill badge matching the 7 booking statuses and 4 driver approval statuses.
class StatusBadge extends StatelessWidget {
  const StatusBadge({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final style = _styleFor(status, l10n);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: style.background,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: style.border),
      ),
      child: Text(
        style.label,
        maxLines: 1,
        softWrap: false,
        overflow: TextOverflow.ellipsis,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: style.foreground,
        ),
      ),
    );
  }

  static _BadgeStyle _styleFor(String raw, AppLocalizations l10n) {
    switch (raw.toLowerCase()) {
      case 'pending':
        return _BadgeStyle(
          label: l10n.statusPending,
          background: const Color(0xFFFEF3C7),
          border: const Color(0xFFF59E0B),
          foreground: const Color(0xFF92400E),
        );
      case 'accepted':
        return _BadgeStyle(
          label: l10n.statusAccepted,
          background: const Color(0xFFDBEAFE),
          border: const Color(0xFF3B82F6),
          foreground: const Color(0xFF1E40AF),
        );
      case 'confirmed':
        return _BadgeStyle(
          label: l10n.statusConfirmed,
          background: const Color(0xFFD1FAE5),
          border: const Color(0xFF10B981),
          foreground: const Color(0xFF065F46),
        );
      case 'approved':
        return _BadgeStyle(
          label: l10n.statusApproved,
          background: const Color(0xFFD1FAE5),
          border: const Color(0xFF10B981),
          foreground: const Color(0xFF065F46),
        );
      case 'completed':
        return _BadgeStyle(
          label: l10n.statusCompleted,
          background: const Color(0xFFE0E7FF),
          border: const Color(0xFF6366F1),
          foreground: const Color(0xFF3730A3),
        );
      case 'rejected':
        return _BadgeStyle(
          label: l10n.statusRejected,
          background: const Color(0xFFFEE2E2),
          border: const Color(0xFFEF4444),
          foreground: const Color(0xFF991B1B),
        );
      case 'suspended':
        return _BadgeStyle(
          label: l10n.statusSuspended,
          background: const Color(0xFFFEE2E2),
          border: const Color(0xFFEF4444),
          foreground: const Color(0xFF991B1B),
        );
      case 'cancelled':
        return _BadgeStyle(
          label: l10n.statusCancelled,
          background: const Color(0xFFF3F4F6),
          border: const Color(0xFF9CA3AF),
          foreground: const Color(0xFF374151),
        );
      case 'expired':
        return _BadgeStyle(
          label: l10n.statusExpired,
          background: const Color(0xFFF3F4F6),
          border: const Color(0xFFD1D5DB),
          foreground: const Color(0xFF6B7280),
        );
      default:
        return _BadgeStyle(
          label: raw.isEmpty ? l10n.statusUnknown : raw,
          background: const Color(0xFFF3F4F6),
          border: const Color(0xFFD1D5DB),
          foreground: const Color(0xFF374151),
        );
    }
  }
}

class _BadgeStyle {
  const _BadgeStyle({
    required this.label,
    required this.background,
    required this.border,
    required this.foreground,
  });

  final String label;
  final Color background;
  final Color border;
  final Color foreground;
}

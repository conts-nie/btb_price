import 'package:flutter/material.dart';

/// Compact pill badge matching the 7 booking statuses and 4 driver approval statuses.
class StatusBadge extends StatelessWidget {
  const StatusBadge({super.key, required this.status});

  final String status;

  @override
  Widget build(BuildContext context) {
    final style = _styleFor(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: style.background,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: style.border),
      ),
      child: Text(
        style.label,
        style: TextStyle(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: style.foreground,
        ),
      ),
    );
  }

  static _BadgeStyle _styleFor(String raw) {
    switch (raw.toLowerCase()) {
      case 'pending':
        return const _BadgeStyle(
          label: 'Pending',
          background: Color(0xFFFEF3C7),
          border: Color(0xFFF59E0B),
          foreground: Color(0xFF92400E),
        );
      case 'accepted':
        return const _BadgeStyle(
          label: 'Accepted',
          background: Color(0xFFDBEAFE),
          border: Color(0xFF3B82F6),
          foreground: Color(0xFF1E40AF),
        );
      case 'confirmed':
        return const _BadgeStyle(
          label: 'Confirmed',
          background: Color(0xFFD1FAE5),
          border: Color(0xFF10B981),
          foreground: Color(0xFF065F46),
        );
      case 'approved':
        return const _BadgeStyle(
          label: 'Approved',
          background: Color(0xFFD1FAE5),
          border: Color(0xFF10B981),
          foreground: Color(0xFF065F46),
        );
      case 'completed':
        return const _BadgeStyle(
          label: 'Completed',
          background: Color(0xFFE0E7FF),
          border: Color(0xFF6366F1),
          foreground: Color(0xFF3730A3),
        );
      case 'rejected':
      case 'suspended':
        return _BadgeStyle(
          label: raw.toLowerCase() == 'suspended' ? 'Suspended' : 'Rejected',
          background: const Color(0xFFFEE2E2),
          border: const Color(0xFFEF4444),
          foreground: const Color(0xFF991B1B),
        );
      case 'cancelled':
        return const _BadgeStyle(
          label: 'Cancelled',
          background: Color(0xFFF3F4F6),
          border: Color(0xFF9CA3AF),
          foreground: Color(0xFF374151),
        );
      case 'expired':
        return const _BadgeStyle(
          label: 'Expired',
          background: Color(0xFFF3F4F6),
          border: Color(0xFFD1D5DB),
          foreground: Color(0xFF6B7280),
        );
      default:
        return _BadgeStyle(
          label: raw.isEmpty ? 'Unknown' : raw,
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

import 'package:flutter/material.dart';

enum BannerTone { error, warning, info, success }

class InfoBanner extends StatelessWidget {
  const InfoBanner({
    super.key,
    required this.message,
    this.tone = BannerTone.error,
    this.title,
  });

  final String message;
  final BannerTone tone;
  final String? title;

  @override
  Widget build(BuildContext context) {
    final (bg, border, fg, icon) = switch (tone) {
      BannerTone.error => (
        const Color(0xFFFEF2F2),
        const Color(0xFFFCA5A5),
        const Color(0xFF991B1B),
        Icons.error_outline,
      ),
      BannerTone.warning => (
        const Color(0xFFFFFBEB),
        const Color(0xFFFCD34D),
        const Color(0xFF92400E),
        Icons.warning_amber_rounded,
      ),
      BannerTone.info => (
        const Color(0xFFEFF6FF),
        const Color(0xFF93C5FD),
        const Color(0xFF1E40AF),
        Icons.info_outline,
      ),
      BannerTone.success => (
        const Color(0xFFECFDF5),
        const Color(0xFF6EE7B7),
        const Color(0xFF065F46),
        Icons.check_circle_outline,
      ),
    };

    return Container(
      width: double.infinity,
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(10),
        border: Border.all(color: border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: fg, size: 20),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (title != null && title!.isNotEmpty) ...[
                  Text(
                    title!,
                    style: TextStyle(
                      color: fg,
                      fontWeight: FontWeight.w700,
                      fontSize: 13,
                    ),
                  ),
                  const SizedBox(height: 2),
                ],
                Text(message, style: TextStyle(color: fg, fontSize: 13)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

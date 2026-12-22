import 'package:flutter/material.dart';

import '../utils/format.dart';

/// Displays a public or token-protected backend image with a safe placeholder.
class AuthNetworkImage extends StatelessWidget {
  const AuthNetworkImage({
    super.key,
    required this.rawUrl,
    required this.baseUrl,
    this.token,
    this.sendAuthHeader = false,
    this.width,
    this.height,
    this.fit = BoxFit.cover,
    this.borderRadius = const BorderRadius.all(Radius.circular(10)),
    this.placeholderIcon = Icons.image_outlined,
  });

  final String? rawUrl;
  final String baseUrl;
  final String? token;
  final bool sendAuthHeader;
  final double? width;
  final double? height;
  final BoxFit fit;
  final BorderRadius borderRadius;
  final IconData placeholderIcon;

  @override
  Widget build(BuildContext context) {
    final resolved = resolveMediaUrl(rawUrl, baseUrl);
    Widget placeholder() => Container(
      width: width,
      height: height,
      decoration: BoxDecoration(
        color: Colors.grey.shade200,
        borderRadius: borderRadius,
      ),
      alignment: Alignment.center,
      child: Icon(placeholderIcon, color: Colors.grey.shade500, size: 28),
    );

    if (resolved == null) return placeholder();

    final headers = <String, String>{};
    if (sendAuthHeader && token != null && token!.isNotEmpty) {
      headers['Authorization'] = 'Token $token';
    }

    return ClipRRect(
      borderRadius: borderRadius,
      child: Image.network(
        resolved,
        width: width,
        height: height,
        fit: fit,
        headers: headers.isEmpty ? null : headers,
        errorBuilder: (_, _, _) => placeholder(),
        loadingBuilder: (context, child, progress) {
          if (progress == null) return child;
          return Container(
            width: width,
            height: height,
            color: Colors.grey.shade100,
            alignment: Alignment.center,
            child: const SizedBox(
              width: 20,
              height: 20,
              child: CircularProgressIndicator(strokeWidth: 2),
            ),
          );
        },
      ),
    );
  }
}

import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:flutter/material.dart';

import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_state.dart';
import '../utils/format.dart';
import '../widgets/error_banner.dart';
import 'booking_detail_screen.dart';

class NotificationsScreen extends StatefulWidget {
  const NotificationsScreen({
    super.key,
    required this.auth,
    required this.onUnreadChanged,
  });

  final AuthState auth;
  final void Function(int unreadCount) onUnreadChanged;

  @override
  State<NotificationsScreen> createState() => NotificationsScreenState();
}

class NotificationsScreenState extends State<NotificationsScreen> {
  List<NotificationModel> _items = const [];
  int _unread = 0;
  bool _loading = true;
  bool _markingAll = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    reload();
  }

  Future<void> reload() async {
    setState(() {
      if (_items.isEmpty) _loading = true;
      _error = null;
    });
    try {
      final feed = await widget.auth.api.getNotifications(limit: 30);
      if (!mounted) return;
      setState(() {
        _items = feed.results;
        _unread = feed.unreadCount;
        _loading = false;
      });
      widget.onUnreadChanged(feed.unreadCount);
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _loading = false;
      });
    }
  }

  Future<void> _markAllRead() async {
    setState(() => _markingAll = true);
    try {
      await widget.auth.api.markAllNotificationsRead();
      if (!mounted) return;
      setState(() {
        _items = _items.map((n) => n.copyWith(isRead: true)).toList();
        _unread = 0;
      });
      widget.onUnreadChanged(0);
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } finally {
      if (mounted) setState(() => _markingAll = false);
    }
  }

  Future<void> _openNotification(NotificationModel item) async {
    if (!item.isRead) {
      try {
        final nextUnread = await widget.auth.api.markNotificationRead(item.id);
        if (mounted) {
          setState(() {
            _items = _items
                .map((n) => n.id == item.id ? n.copyWith(isRead: true) : n)
                .toList();
            _unread = nextUnread;
          });
          widget.onUnreadChanged(nextUnread);
        }
      } catch (_) {
        // Still allow navigating to the booking.
      }
    }

    if (!mounted) return;
    if (
      item.kind == 'driver_reviewed' ||
      item.kind == 'destination_request_reviewed'
    ) {
      await widget.auth.refreshProfile();
      return;
    }
    final bookingId = item.bookingId;
    if (bookingId != null && bookingId > 0) {
      await Navigator.of(context).push(
        MaterialPageRoute<bool>(
          builder: (_) =>
              BookingDetailScreen(auth: widget.auth, bookingId: bookingId),
        ),
      );
    }
  }

  IconData _iconFor(String kind) {
    switch (kind) {
      case 'booking_requested':
        return Icons.notifications_active_outlined;
      case 'booking_confirmed':
        return Icons.check_circle_outline;
      case 'booking_cancelled':
        return Icons.cancel_outlined;
      case 'booking_completed':
        return Icons.flag_outlined;
      case 'booking_expired':
        return Icons.timer_off_outlined;
      case 'driver_reviewed':
        return Icons.verified_user_outlined;
      case 'destination_request_reviewed':
        return Icons.add_location_alt_outlined;
      default:
        return Icons.notifications_none;
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.notificationsTitle, overflow: TextOverflow.ellipsis),
        actions: [
          if (_unread > 0)
            TextButton(
              onPressed: _markingAll ? null : _markAllRead,
              child: ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 160),
                child: Text(
                  l10n.notificationsMarkAllRead,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ),
            ),
          IconButton(
            tooltip: l10n.commonRefresh,
            icon: const Icon(Icons.refresh),
            onPressed: _loading ? null : reload,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : RefreshIndicator(
              onRefresh: reload,
              child: _items.isEmpty
                  ? ListView(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(32),
                      children: [
                        if (_error != null) ...[
                          InfoBanner(message: _error!),
                          const SizedBox(height: 16),
                        ],
                        const SizedBox(height: 48),
                        Icon(
                          Icons.notifications_off_outlined,
                          size: 48,
                          color: Colors.grey.shade400,
                        ),
                        const SizedBox(height: 12),
                        Text(
                          l10n.notificationsEmptyTitle,
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w700),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          l10n.notificationsEmptySubtitle,
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            color: Colors.grey.shade600,
                            fontSize: 13,
                          ),
                        ),
                      ],
                    )
                  : ListView.separated(
                      physics: const AlwaysScrollableScrollPhysics(),
                      padding: const EdgeInsets.all(12),
                      itemCount: _items.length + (_error != null ? 1 : 0),
                      separatorBuilder: (_, _) => const SizedBox(height: 6),
                      itemBuilder: (context, index) {
                        if (_error != null && index == 0) {
                          return InfoBanner(message: _error!);
                        }
                        final item = _items[index - (_error != null ? 1 : 0)];
                        return Card(
                          color: item.isRead ? null : const Color(0xFFFFFBEB),
                          clipBehavior: Clip.antiAlias,
                          child: ListTile(
                            leading: Icon(
                              _iconFor(item.kind),
                              color: item.isRead
                                  ? Colors.grey.shade600
                                  : const Color(0xFFB45309),
                            ),
                            title: Text(
                              item.title,
                              style: TextStyle(
                                fontSize: 14,
                                fontWeight: item.isRead
                                    ? FontWeight.w600
                                    : FontWeight.w800,
                              ),
                            ),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                if (item.message.isNotEmpty) ...[
                                  const SizedBox(height: 2),
                                  Text(
                                    item.message,
                                    style: const TextStyle(fontSize: 13),
                                  ),
                                ],
                                const SizedBox(height: 4),
                                Text(
                                  relativeTime(item.createdAt, l10n),
                                  style: TextStyle(
                                    fontSize: 11,
                                    color: Colors.grey.shade600,
                                  ),
                                ),
                              ],
                            ),
                            trailing: item.bookingId != null
                                ? const Icon(Icons.chevron_right)
                                : null,
                            onTap: () => _openNotification(item),
                          ),
                        );
                      },
                    ),
            ),
    );
  }
}

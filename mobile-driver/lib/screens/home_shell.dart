import 'dart:async';

import 'package:flutter/material.dart';

import '../services/auth_state.dart';
import 'availability_screen.dart';
import 'bookings_screen.dart';
import 'notifications_screen.dart';
import 'profile_screen.dart';

/// Main bottom-navigation shell for approved tuk-tuk drivers.
class HomeShell extends StatefulWidget {
  const HomeShell({
    super.key,
    required this.auth,
    this.pollInterval = const Duration(seconds: 20),
  });

  final AuthState auth;
  final Duration pollInterval;

  @override
  State<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends State<HomeShell> {
  final _notificationsKey = GlobalKey<NotificationsScreenState>();
  int _index = 0;
  int _unreadCount = 0;
  Timer? _unreadTimer;

  @override
  void initState() {
    super.initState();
    _pollUnread();
    if (widget.pollInterval > Duration.zero) {
      _unreadTimer = Timer.periodic(widget.pollInterval, (_) => _pollUnread());
    }
  }

  @override
  void dispose() {
    _unreadTimer?.cancel();
    super.dispose();
  }

  Future<void> _pollUnread() async {
    try {
      final count = await widget.auth.api.getMyUnreadNotificationCount();
      if (mounted && count != _unreadCount) {
        setState(() => _unreadCount = count);
      }
    } catch (_) {
      // Ignore transient background polling errors.
    }
  }

  void _onTabSelected(int next) {
    setState(() => _index = next);
    if (next == 2) {
      _notificationsKey.currentState?.reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: IndexedStack(
        index: _index,
        children: [
          BookingsScreen(
            auth: widget.auth,
            pollInterval: widget.pollInterval,
            onDataRefreshed: _pollUnread,
          ),
          AvailabilityScreen(auth: widget.auth),
          NotificationsScreen(
            key: _notificationsKey,
            auth: widget.auth,
            onUnreadChanged: (count) {
              if (mounted && count != _unreadCount) {
                setState(() => _unreadCount = count);
              }
            },
          ),
          ProfileScreen(auth: widget.auth),
        ],
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: _index,
        onDestinationSelected: _onTabSelected,
        destinations: [
          const NavigationDestination(
            icon: Icon(Icons.assignment_outlined),
            selectedIcon: Icon(Icons.assignment),
            label: 'Bookings',
          ),
          const NavigationDestination(
            icon: Icon(Icons.map_outlined),
            selectedIcon: Icon(Icons.map),
            label: 'Routes',
          ),
          NavigationDestination(
            icon: Badge(
              isLabelVisible: _unreadCount > 0,
              label: Text(_unreadCount > 9 ? '9+' : '$_unreadCount'),
              child: const Icon(Icons.notifications_outlined),
            ),
            selectedIcon: Badge(
              isLabelVisible: _unreadCount > 0,
              label: Text(_unreadCount > 9 ? '9+' : '$_unreadCount'),
              child: const Icon(Icons.notifications),
            ),
            label: 'Alerts',
          ),
          const NavigationDestination(
            icon: Icon(Icons.person_outline),
            selectedIcon: Icon(Icons.person),
            label: 'Profile',
          ),
        ],
      ),
    );
  }
}

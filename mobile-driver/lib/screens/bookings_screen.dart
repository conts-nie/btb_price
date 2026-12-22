import 'dart:async';

import 'package:flutter/material.dart';

import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_state.dart';
import '../utils/format.dart';
import '../widgets/error_banner.dart';
import '../widgets/status_badge.dart';
import 'booking_detail_screen.dart';

class BookingsScreen extends StatefulWidget {
  const BookingsScreen({
    super.key,
    required this.auth,
    this.onDataRefreshed,
    this.pollInterval = const Duration(seconds: 20),
  });

  final AuthState auth;
  final VoidCallback? onDataRefreshed;
  final Duration pollInterval;

  @override
  State<BookingsScreen> createState() => _BookingsScreenState();
}

class _BookingsScreenState extends State<BookingsScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabController;
  Timer? _pollTimer;

  List<BookingModel> _pending = const [];
  List<BookingModel> _accepted = const [];
  List<BookingModel> _confirmed = const [];
  List<BookingModel> _history = const [];
  int _pendingCount = 0;

  String _historyFilter = '';
  int _historyPage = 1;
  bool _historyHasNext = false;
  bool _loadingMoreHistory = false;

  bool _loading = true;
  String? _error;

  @override
  void initState() {
    super.initState();
    _tabController = TabController(length: 4, vsync: this);
    _loadAll();
    if (widget.pollInterval > Duration.zero) {
      _pollTimer = Timer.periodic(
        widget.pollInterval,
        (_) => _loadAll(silent: true),
      );
    }
  }

  @override
  void dispose() {
    _pollTimer?.cancel();
    _tabController.dispose();
    super.dispose();
  }

  Future<void> _loadAll({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final results = await Future.wait([
        widget.auth.api.getDriverBookings(status: 'pending'),
        widget.auth.api.getDriverBookings(status: 'accepted'),
        widget.auth.api.getDriverBookings(status: 'confirmed'),
        widget.auth.api.getDriverBookings(
          status: _historyFilter.isEmpty ? null : _historyFilter,
          page: 1,
        ),
      ]);
      if (!mounted) return;
      final historyPage = results[3];
      setState(() {
        _pending = results[0].results;
        _pendingCount = results[0].count;
        _accepted = results[1].results;
        _confirmed = results[2].results;
        _history = _historyFilter.isEmpty
            ? historyPage.results.where((b) => b.isHistory).toList()
            : historyPage.results;
        _historyPage = 1;
        _historyHasNext = historyPage.hasNext;
        _loading = false;
        _error = null;
      });
      widget.onDataRefreshed?.call();
    } on ApiException catch (err) {
      if (!mounted) return;
      if (err.statusCode == 403) {
        // Driver may have been suspended; reload profile so AuthGate updates.
        await widget.auth.refreshProfile();
        return;
      }
      setState(() {
        _loading = false;
        if (!silent) _error = err.message;
      });
    }
  }

  Future<void> _changeHistoryFilter(String status) async {
    if (_historyFilter == status) return;
    setState(() {
      _historyFilter = status;
      _loadingMoreHistory = true;
    });
    try {
      final page = await widget.auth.api.getDriverBookings(
        status: status.isEmpty ? null : status,
        page: 1,
      );
      if (!mounted) return;
      setState(() {
        _history = status.isEmpty
            ? page.results.where((b) => b.isHistory).toList()
            : page.results;
        _historyPage = 1;
        _historyHasNext = page.hasNext;
        _loadingMoreHistory = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _loadingMoreHistory = false;
      });
    }
  }

  Future<void> _loadMoreHistory() async {
    if (_loadingMoreHistory || !_historyHasNext) return;
    setState(() => _loadingMoreHistory = true);
    try {
      final nextPage = _historyPage + 1;
      final page = await widget.auth.api.getDriverBookings(
        status: _historyFilter.isEmpty ? null : _historyFilter,
        page: nextPage,
      );
      if (!mounted) return;
      final incoming = _historyFilter.isEmpty
          ? page.results.where((b) => b.isHistory).toList()
          : page.results;
      setState(() {
        _history = [..._history, ...incoming];
        _historyPage = nextPage;
        _historyHasNext = page.hasNext;
        _loadingMoreHistory = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loadingMoreHistory = false);
    }
  }

  Future<void> _openBooking(BookingModel booking) async {
    final changed = await Navigator.of(context).push<bool>(
      MaterialPageRoute<bool>(
        builder: (_) => BookingDetailScreen(
          auth: widget.auth,
          bookingId: booking.id,
          initialBooking: booking,
        ),
      ),
    );
    if (changed == true && mounted) {
      await _loadAll();
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = widget.auth.driverProfile;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Bookings'),
        actions: [
          if (profile != null && !profile.isAcceptingBookings)
            const Padding(
              padding: EdgeInsets.only(right: 4),
              child: Chip(
                label: Text('Paused', style: TextStyle(fontSize: 11)),
                visualDensity: VisualDensity.compact,
              ),
            ),
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: _loading ? null : () => _loadAll(),
          ),
        ],
        bottom: TabBar(
          controller: _tabController,
          isScrollable: true,
          tabAlignment: TabAlignment.start,
          tabs: [
            Tab(
              text: _pendingCount > 0 ? 'Pending ($_pendingCount)' : 'Pending',
            ),
            Tab(
              text: _accepted.isNotEmpty
                  ? 'Accepted (${_accepted.length})'
                  : 'Accepted',
            ),
            Tab(
              text: _confirmed.isNotEmpty
                  ? 'Confirmed (${_confirmed.length})'
                  : 'Confirmed',
            ),
            const Tab(text: 'History'),
          ],
        ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : Column(
              children: [
                if (_error != null)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: InfoBanner(message: _error!),
                  ),
                Expanded(
                  child: TabBarView(
                    controller: _tabController,
                    children: [
                      _BookingList(
                        items: _pending,
                        emptyTitle: 'No new booking requests',
                        emptySubtitle:
                            'Pull down to refresh. New visitor requests appear here automatically.',
                        onRefresh: _loadAll,
                        onTap: _openBooking,
                      ),
                      _BookingList(
                        items: _accepted,
                        emptyTitle: 'No quotes waiting',
                        emptySubtitle:
                            'Accepted bookings waiting for the passenger to confirm appear here.',
                        onRefresh: _loadAll,
                        onTap: _openBooking,
                      ),
                      _BookingList(
                        items: _confirmed,
                        emptyTitle: 'No upcoming confirmed trips',
                        emptySubtitle:
                            'Once a passenger confirms your quote, the trip and their phone number appear here.',
                        onRefresh: _loadAll,
                        onTap: _openBooking,
                      ),
                      _buildHistoryTab(),
                    ],
                  ),
                ),
              ],
            ),
    );
  }

  Widget _buildHistoryTab() {
    const filters = [
      ('', 'All'),
      ('completed', 'Completed'),
      ('cancelled', 'Cancelled'),
      ('rejected', 'Rejected'),
      ('expired', 'Expired'),
    ];
    return Column(
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 4),
          child: Row(
            children: filters.map((entry) {
              final (value, label) = entry;
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(label),
                  selected: _historyFilter == value,
                  onSelected: (_) => _changeHistoryFilter(value),
                ),
              );
            }).toList(),
          ),
        ),
        Expanded(
          child: _BookingList(
            items: _history,
            emptyTitle: 'No past bookings yet',
            emptySubtitle:
                'Completed, cancelled, rejected, and expired trips are recorded here.',
            onRefresh: _loadAll,
            onTap: _openBooking,
            footer: _historyHasNext
                ? Padding(
                    padding: const EdgeInsets.symmetric(vertical: 12),
                    child: Center(
                      child: OutlinedButton(
                        onPressed: _loadingMoreHistory
                            ? null
                            : _loadMoreHistory,
                        child: Text(
                          _loadingMoreHistory ? 'Loading…' : 'Load more',
                        ),
                      ),
                    ),
                  )
                : null,
          ),
        ),
      ],
    );
  }
}

class _BookingList extends StatelessWidget {
  const _BookingList({
    required this.items,
    required this.emptyTitle,
    required this.emptySubtitle,
    required this.onRefresh,
    required this.onTap,
    this.footer,
  });

  final List<BookingModel> items;
  final String emptyTitle;
  final String emptySubtitle;
  final Future<void> Function() onRefresh;
  final void Function(BookingModel) onTap;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    if (items.isEmpty) {
      return RefreshIndicator(
        onRefresh: onRefresh,
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: const EdgeInsets.all(32),
          children: [
            const SizedBox(height: 48),
            Icon(
              Icons.event_available_outlined,
              size: 48,
              color: Colors.grey.shade400,
            ),
            const SizedBox(height: 12),
            Text(
              emptyTitle,
              textAlign: TextAlign.center,
              style: Theme.of(
                context,
              ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 6),
            Text(
              emptySubtitle,
              textAlign: TextAlign.center,
              style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
            ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: onRefresh,
      child: ListView.separated(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: const EdgeInsets.all(16),
        itemCount: items.length + (footer != null ? 1 : 0),
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (context, index) {
          if (footer != null && index == items.length) return footer!;
          final booking = items[index];
          final countdown = (booking.isPending || booking.isAccepted)
              ? formatCountdown(booking.expiresAt)
              : '';
          return Card(
            clipBehavior: Clip.antiAlias,
            child: InkWell(
              onTap: () => onTap(booking),
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            booking.destinationNameEn,
                            style: const TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        const SizedBox(width: 8),
                        StatusBadge(status: booking.status),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Icon(
                          Icons.schedule,
                          size: 16,
                          color: Colors.grey.shade600,
                        ),
                        const SizedBox(width: 6),
                        Text(
                          '${booking.travelDate} · ${formatTimeString(booking.pickupTime)} '
                          '(${formatDurationMinutes(booking.durationMinutes)})',
                          style: const TextStyle(
                            fontSize: 13,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Icon(
                          Icons.place_outlined,
                          size: 16,
                          color: Colors.grey.shade600,
                        ),
                        const SizedBox(width: 6),
                        Expanded(
                          child: Text(
                            booking.pickupLocation,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 13,
                              color: Colors.grey.shade700,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Row(
                      children: [
                        Text(
                          '${booking.visitorName} · ${booking.passengerCount} pax',
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey.shade600,
                          ),
                        ),
                        const Spacer(),
                        if (booking.displayFareRiel != null)
                          Text(
                            formatRiel(booking.displayFareRiel),
                            style: const TextStyle(
                              fontSize: 14,
                              fontWeight: FontWeight.w800,
                            ),
                          )
                        else if (countdown.isNotEmpty)
                          Text(
                            countdown == 'Expired'
                                ? 'Expired'
                                : 'Ends in $countdown',
                            style: const TextStyle(
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                              color: Color(0xFFB45309),
                            ),
                          ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}

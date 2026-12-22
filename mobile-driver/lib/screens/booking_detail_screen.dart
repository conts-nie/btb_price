import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_state.dart';
import '../utils/format.dart';
import '../widgets/error_banner.dart';
import '../widgets/status_badge.dart';

class BookingDetailScreen extends StatefulWidget {
  const BookingDetailScreen({
    super.key,
    required this.auth,
    required this.bookingId,
    this.initialBooking,
  });

  final AuthState auth;
  final int bookingId;
  final BookingModel? initialBooking;

  @override
  State<BookingDetailScreen> createState() => _BookingDetailScreenState();
}

class _BookingDetailScreenState extends State<BookingDetailScreen> {
  BookingModel? _booking;
  bool _loading = true;
  bool _acting = false;
  bool _changed = false;
  String? _error;
  Timer? _tick;

  @override
  void initState() {
    super.initState();
    _booking = widget.initialBooking;
    _loading = _booking == null;
    _load();
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  void _syncTicker() {
    _tick?.cancel();
    final b = _booking;
    if (b == null || b.expiresAt == null) return;
    if (!(b.isPending || b.isAccepted)) return;
    if (DateTime.now().isAfter(b.expiresAt!)) return;
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      setState(() {});
    });
  }

  Future<void> _load() async {
    setState(() {
      if (_booking == null) _loading = true;
      _error = null;
    });
    try {
      final fresh = await widget.auth.api.getBookingDetail(widget.bookingId);
      if (!mounted) return;
      setState(() {
        _booking = fresh;
        _loading = false;
      });
      _syncTicker();
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _loading = false;
      });
    }
  }

  Future<void> _callVisitor(String phone) async {
    final cleaned = phone.replaceAll(' ', '');
    final uri = Uri(scheme: 'tel', path: cleaned);
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && mounted) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text('Phone number: $phone')));
    }
  }

  Future<void> _accept() async {
    final booking = _booking;
    if (booking == null) return;
    final defaultFare = widget.auth.driverProfile?.defaultFareForDestination(
      booking.destinationId,
    );
    final fareController = TextEditingController(
      text: defaultFare?.toString() ?? '',
    );
    final noteController = TextEditingController();
    String? fareError;

    final result = await showDialog<(int, String)>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setLocal) => AlertDialog(
          title: const Text('Accept & Quote Fare'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              TextField(
                controller: fareController,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                decoration: InputDecoration(
                  labelText: 'Quoted fare (KHR / ៛) *',
                  hintText: '40000',
                  errorText: fareError,
                ),
              ),
              const SizedBox(height: 12),
              TextField(
                controller: noteController,
                maxLines: 2,
                maxLength: 400,
                decoration: const InputDecoration(
                  labelText: 'Note to passenger (optional)',
                  hintText: 'I will wait at the hotel lobby.',
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: const Text('Cancel'),
            ),
            FilledButton(
              onPressed: () {
                final fare = int.tryParse(fareController.text.trim());
                if (fare == null || fare < 1 || fare > 10000000) {
                  setLocal(
                    () => fareError = 'Enter a fare between 1 and 10,000,000៛.',
                  );
                  return;
                }
                Navigator.of(context).pop((fare, noteController.text.trim()));
              },
              child: const Text('Send quote'),
            ),
          ],
        ),
      ),
    );
    fareController.dispose();
    noteController.dispose();
    if (result == null) return;

    await _runAction(
      () => widget.auth.api.acceptBooking(
        booking.id,
        quotedFareRiel: result.$1,
        driverNote: result.$2,
      ),
      successMessage: 'Quote sent! Waiting for the passenger to confirm.',
    );
  }

  Future<void> _reject() async {
    final booking = _booking;
    if (booking == null) return;
    final reason = await _promptReason(
      title: 'Reject booking request?',
      label: 'Reason (optional)',
      hint: 'e.g. Another trip overlaps',
      confirmLabel: 'Reject request',
      destructive: true,
    );
    if (reason == null) return;
    await _runAction(
      () => widget.auth.api.rejectBooking(booking.id, reason: reason),
      successMessage: 'Booking request rejected.',
    );
  }

  Future<void> _cancel() async {
    final booking = _booking;
    if (booking == null) return;
    final reason = await _promptReason(
      title: 'Cancel this booking?',
      label: 'Cancellation reason (optional)',
      hint: 'e.g. Vehicle issue',
      confirmLabel: 'Cancel booking',
      destructive: true,
    );
    if (reason == null) return;
    await _runAction(
      () => widget.auth.api.cancelBooking(booking.id, reason: reason),
      successMessage: 'Booking cancelled.',
    );
  }

  Future<void> _complete() async {
    final booking = _booking;
    if (booking == null) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Mark trip completed?'),
        content: Text(
          'Confirm that you completed the trip to ${booking.destinationNameEn} with ${booking.visitorName}.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Not yet'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Mark completed'),
          ),
        ],
      ),
    );
    if (confirmed != true) return;
    await _runAction(
      () => widget.auth.api.completeBooking(booking.id),
      successMessage: 'Trip marked as completed.',
    );
  }

  Future<String?> _promptReason({
    required String title,
    required String label,
    required String hint,
    required String confirmLabel,
    bool destructive = false,
  }) async {
    final controller = TextEditingController();
    final result = await showDialog<String>(
      context: context,
      builder: (context) => AlertDialog(
        title: Text(title),
        content: TextField(
          controller: controller,
          maxLines: 2,
          maxLength: 300,
          decoration: InputDecoration(labelText: label, hintText: hint),
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(),
            child: const Text('Back'),
          ),
          FilledButton(
            style: destructive
                ? FilledButton.styleFrom(
                    backgroundColor: const Color(0xFFDC2626),
                    foregroundColor: Colors.white,
                  )
                : null,
            onPressed: () => Navigator.of(context).pop(controller.text.trim()),
            child: Text(confirmLabel),
          ),
        ],
      ),
    );
    controller.dispose();
    return result;
  }

  Future<void> _runAction(
    Future<BookingModel> Function() call, {
    required String successMessage,
  }) async {
    setState(() {
      _acting = true;
      _error = null;
    });
    try {
      final updated = await call();
      if (!mounted) return;
      _changed = true;
      setState(() => _booking = updated);
      _syncTicker();
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(SnackBar(content: Text(successMessage)));
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() => _error = err.message);
      if (err.isConflict) {
        _changed = true;
        await _load();
      }
    } finally {
      if (mounted) setState(() => _acting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final booking = _booking;
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.of(context).pop(_changed);
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text('Booking #${widget.bookingId}'),
          actions: [
            IconButton(
              icon: const Icon(Icons.refresh),
              tooltip: 'Refresh',
              onPressed: _loading || _acting ? null : _load,
            ),
          ],
        ),
        body: _loading
            ? const Center(child: CircularProgressIndicator())
            : booking == null
            ? Center(
                child: Padding(
                  padding: const EdgeInsets.all(24),
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    children: [
                      InfoBanner(message: _error ?? 'Booking not found.'),
                      const SizedBox(height: 12),
                      FilledButton(
                        onPressed: _load,
                        child: const Text('Retry'),
                      ),
                    ],
                  ),
                ),
              )
            : RefreshIndicator(
                onRefresh: _load,
                child: ListView(
                  padding: const EdgeInsets.all(16),
                  children: [
                    if (_error != null) ...[
                      InfoBanner(message: _error!),
                      const SizedBox(height: 12),
                    ],
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        booking.destinationNameEn,
                                        style: Theme.of(context)
                                            .textTheme
                                            .titleLarge
                                            ?.copyWith(
                                              fontWeight: FontWeight.w800,
                                            ),
                                      ),
                                      if (booking.destinationNameKm.isNotEmpty)
                                        Text(
                                          booking.destinationNameKm,
                                          style: TextStyle(
                                            color: Colors.grey.shade600,
                                          ),
                                        ),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 8),
                                StatusBadge(status: booking.status),
                              ],
                            ),
                            if ((booking.isPending || booking.isAccepted) &&
                                booking.expiresAt != null) ...[
                              const SizedBox(height: 12),
                              InfoBanner(
                                tone: BannerTone.warning,
                                message: booking.isPending
                                    ? 'Respond within ${formatCountdown(booking.expiresAt)} before this request expires.'
                                    : 'Waiting for passenger confirmation (${formatCountdown(booking.expiresAt)} left).',
                              ),
                            ],
                            const Divider(height: 24),
                            _DetailRow(
                              icon: Icons.calendar_today_outlined,
                              label: 'Travel date',
                              value: booking.travelDate,
                            ),
                            _DetailRow(
                              icon: Icons.access_time_outlined,
                              label: 'Pickup time',
                              value:
                                  '${formatTimeString(booking.pickupTime)} (${formatDurationMinutes(booking.durationMinutes)})',
                            ),
                            _DetailRow(
                              icon: Icons.place_outlined,
                              label: 'Pickup location',
                              value: booking.pickupAreaName.isNotEmpty
                                  ? '${booking.pickupLocation} (${booking.pickupAreaName})'
                                  : booking.pickupLocation,
                            ),
                            _DetailRow(
                              icon: Icons.person_outline,
                              label: 'Passenger',
                              value:
                                  '${booking.visitorName} · ${booking.passengerCount} passenger(s)',
                            ),
                            if (booking.displayFareRiel != null)
                              _DetailRow(
                                icon: Icons.payments_outlined,
                                label: booking.isConfirmed
                                    ? 'Agreed fare'
                                    : 'Quoted fare',
                                value: formatRiel(booking.displayFareRiel),
                                emphasize: true,
                              ),
                            if (booking.visitorMessage.isNotEmpty) ...[
                              const Divider(height: 20),
                              Text(
                                'Passenger note',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: Colors.grey.shade600,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(booking.visitorMessage),
                            ],
                            if (booking.driverNote.isNotEmpty) ...[
                              const Divider(height: 20),
                              Text(
                                'Your note',
                                style: TextStyle(
                                  fontSize: 12,
                                  fontWeight: FontWeight.w600,
                                  color: Colors.grey.shade600,
                                ),
                              ),
                              const SizedBox(height: 4),
                              Text(booking.driverNote),
                            ],
                            if (booking.cancellationReason.isNotEmpty ||
                                booking.cancelledByRole.isNotEmpty) ...[
                              const Divider(height: 20),
                              InfoBanner(
                                tone: BannerTone.info,
                                title: booking.cancelledByRole.isNotEmpty
                                    ? 'Cancelled by ${booking.cancelledByRole}'
                                    : 'Cancellation note',
                                message: booking.cancellationReason.isNotEmpty
                                    ? booking.cancellationReason
                                    : 'No reason provided.',
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                    if (booking.isConfirmed &&
                        booking.visitorPhone.isNotEmpty) ...[
                      const SizedBox(height: 12),
                      Card(
                        color: const Color(0xFFECFDF5),
                        child: Padding(
                          padding: const EdgeInsets.all(16),
                          child: Row(
                            children: [
                              const Icon(
                                Icons.phone_in_talk_rounded,
                                color: Color(0xFF065F46),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    const Text(
                                      'Passenger phone (confirmed)',
                                      style: TextStyle(
                                        fontSize: 12,
                                        color: Color(0xFF065F46),
                                      ),
                                    ),
                                    Text(
                                      booking.visitorPhone,
                                      style: const TextStyle(
                                        fontSize: 16,
                                        fontWeight: FontWeight.w700,
                                        color: Color(0xFF064E3B),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              FilledButton.icon(
                                style: FilledButton.styleFrom(
                                  backgroundColor: const Color(0xFF059669),
                                  foregroundColor: Colors.white,
                                ),
                                onPressed: () =>
                                    _callVisitor(booking.visitorPhone),
                                icon: const Icon(Icons.call, size: 18),
                                label: const Text('Call'),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ] else if (booking.isPending || booking.isAccepted) ...[
                      const SizedBox(height: 12),
                      const InfoBanner(
                        tone: BannerTone.info,
                        message:
                            'For privacy, the passenger’s phone number is revealed only after they confirm your booking.',
                      ),
                    ],
                    const SizedBox(height: 18),
                    if (booking.isPending) ...[
                      FilledButton.icon(
                        onPressed: _acting ? null : _accept,
                        icon: const Icon(Icons.check_circle_outline),
                        label: const Text('Accept & Quote Fare'),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: const Color(0xFFDC2626),
                        ),
                        onPressed: _acting ? null : _reject,
                        icon: const Icon(Icons.close_rounded),
                        label: const Text('Reject Request'),
                      ),
                    ] else if (booking.isAccepted) ...[
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: const Color(0xFFDC2626),
                        ),
                        onPressed: _acting ? null : _cancel,
                        icon: const Icon(Icons.cancel_outlined),
                        label: const Text('Cancel Booking'),
                      ),
                    ] else if (booking.isConfirmed) ...[
                      FilledButton.icon(
                        onPressed: _acting ? null : _complete,
                        icon: const Icon(Icons.flag_outlined),
                        label: const Text('Mark Trip Completed'),
                      ),
                      const SizedBox(height: 10),
                      OutlinedButton.icon(
                        style: OutlinedButton.styleFrom(
                          foregroundColor: const Color(0xFFDC2626),
                        ),
                        onPressed: _acting ? null : _cancel,
                        icon: const Icon(Icons.cancel_outlined),
                        label: const Text('Cancel Booking'),
                      ),
                    ],
                  ],
                ),
              ),
      ),
    );
  }
}

class _DetailRow extends StatelessWidget {
  const _DetailRow({
    required this.icon,
    required this.label,
    required this.value,
    this.emphasize = false,
  });

  final IconData icon;
  final String label;
  final String value;
  final bool emphasize;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 6),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 18, color: Colors.grey.shade600),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  label,
                  style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                ),
                Text(
                  value,
                  style: TextStyle(
                    fontSize: emphasize ? 16 : 14,
                    fontWeight: emphasize ? FontWeight.w800 : FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

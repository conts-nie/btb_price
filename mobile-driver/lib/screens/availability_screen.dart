import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_state.dart';
import '../utils/format.dart';
import '../widgets/error_banner.dart';

class AvailabilityScreen extends StatefulWidget {
  const AvailabilityScreen({super.key, required this.auth});

  final AuthState auth;

  @override
  State<AvailabilityScreen> createState() => _AvailabilityScreenState();
}

class _AvailabilityScreenState extends State<AvailabilityScreen> {
  List<DestinationModel> _destinations = const [];
  List<BlockedSlotModel> _blockedSlots = const [];
  final Set<int> _selectedIds = <int>{};
  final Map<int, TextEditingController> _fareControllers = {};

  bool _loading = true;
  bool _togglingAccept = false;
  bool _savingRoutes = false;
  bool _addingSlot = false;
  String? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    for (final c in _fareControllers.values) {
      c.dispose();
    }
    super.dispose();
  }

  TextEditingController _controllerFor(int destId, {int? initialFare}) {
    final existing = _fareControllers[destId];
    if (existing != null) return existing;
    final created = TextEditingController(text: initialFare?.toString() ?? '');
    _fareControllers[destId] = created;
    return created;
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final results = await Future.wait([
        widget.auth.api.getDestinations(),
        widget.auth.api.getBlockedSlots(),
      ]);
      if (!mounted) return;
      final destinations = results[0] as List<DestinationModel>;
      final slots = results[1] as List<BlockedSlotModel>;
      final currentRoutes = widget.auth.driverProfile?.destinations ?? const [];

      _selectedIds
        ..clear()
        ..addAll(currentRoutes.map((r) => r.destinationId));

      for (final dest in destinations) {
        final existingFare = widget.auth.driverProfile
            ?.defaultFareForDestination(dest.id);
        final controller = _controllerFor(dest.id, initialFare: existingFare);
        controller.text = existingFare?.toString() ?? '';
      }

      setState(() {
        _destinations = destinations;
        _blockedSlots = slots;
        _loading = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _error = err.message;
        _loading = false;
      });
    }
  }

  Future<void> _toggleAccepting(bool value) async {
    setState(() {
      _togglingAccept = true;
      _error = null;
    });
    try {
      final updated = await widget.auth.api.updateDriverProfile(
        isAcceptingBookings: value,
      );
      if (!mounted) return;
      widget.auth.setDriverProfile(updated);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            value
                ? 'You are now visible and accepting booking requests.'
                : 'New bookings paused. Existing confirmed trips stay active.',
          ),
        ),
      );
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } finally {
      if (mounted) setState(() => _togglingAccept = false);
    }
  }

  Future<void> _saveRoutes() async {
    setState(() {
      _savingRoutes = true;
      _error = null;
    });
    try {
      final entries = <DriverDestinationInput>[];
      for (final id in _selectedIds) {
        final rawFare = _fareControllers[id]?.text.trim() ?? '';
        int? fare;
        if (rawFare.isNotEmpty) {
          fare = int.tryParse(rawFare);
          if (fare == null || fare < 1 || fare > 10000000) {
            setState(() {
              _error = 'Default fares must be between 1 and 10,000,000៛.';
              _savingRoutes = false;
            });
            return;
          }
        }
        entries.add(
          DriverDestinationInput(destinationId: id, defaultFareRiel: fare),
        );
      }

      final saved = await widget.auth.api.setDriverDestinations(entries);
      if (!mounted) return;
      final profile = widget.auth.driverProfile;
      if (profile != null) {
        widget.auth.setDriverProfile(profile.copyWith(destinations: saved));
      }
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('Saved ${saved.length} destination route(s).')),
      );
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } finally {
      if (mounted) setState(() => _savingRoutes = false);
    }
  }

  Future<void> _openAddBlockedSlotDialog() async {
    final now = DateTime.now();
    var chosenDate = DateTime(now.year, now.month, now.day);
    var startTime = TimeOfDay(hour: (now.hour + 1) % 24, minute: 0);
    var endTime = TimeOfDay(hour: (now.hour + 3) % 24, minute: 0);
    if (now.hour >= 21) {
      chosenDate = chosenDate.add(const Duration(days: 1));
      startTime = const TimeOfDay(hour: 9, minute: 0);
      endTime = const TimeOfDay(hour: 12, minute: 0);
    }
    final reasonController = TextEditingController();
    String? dialogError;

    final created = await showDialog<(DateTime, DateTime, String)>(
      context: context,
      builder: (context) => StatefulBuilder(
        builder: (context, setLocal) => AlertDialog(
          title: const Text('Block Time Slot'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.calendar_today_outlined),
                title: const Text('Date'),
                subtitle: Text(formatDate(chosenDate)),
                onTap: () async {
                  final picked = await showDatePicker(
                    context: context,
                    initialDate: chosenDate,
                    firstDate: DateTime(now.year, now.month, now.day),
                    lastDate: now.add(const Duration(days: 365)),
                  );
                  if (picked != null) setLocal(() => chosenDate = picked);
                },
              ),
              Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () async {
                        final picked = await showTimePicker(
                          context: context,
                          initialTime: startTime,
                        );
                        if (picked != null) setLocal(() => startTime = picked);
                      },
                      child: Text(
                        'From ${formatTimeOfDay(startTime.hour, startTime.minute)}',
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () async {
                        final picked = await showTimePicker(
                          context: context,
                          initialTime: endTime,
                        );
                        if (picked != null) setLocal(() => endTime = picked);
                      },
                      child: Text(
                        'To ${formatTimeOfDay(endTime.hour, endTime.minute)}',
                      ),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: reasonController,
                maxLength: 150,
                decoration: InputDecoration(
                  labelText: 'Reason (optional)',
                  hintText: 'Lunch break, maintenance, day off…',
                  errorText: dialogError,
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
                final start = DateTime(
                  chosenDate.year,
                  chosenDate.month,
                  chosenDate.day,
                  startTime.hour,
                  startTime.minute,
                );
                final end = DateTime(
                  chosenDate.year,
                  chosenDate.month,
                  chosenDate.day,
                  endTime.hour,
                  endTime.minute,
                );
                if (!end.isAfter(start)) {
                  setLocal(
                    () => dialogError = 'End time must be after start time.',
                  );
                  return;
                }
                if (!end.isAfter(DateTime.now())) {
                  setLocal(
                    () => dialogError = 'Blocked slot must end in the future.',
                  );
                  return;
                }
                Navigator.of(
                  context,
                ).pop((start, end, reasonController.text.trim()));
              },
              child: const Text('Block slot'),
            ),
          ],
        ),
      ),
    );
    reasonController.dispose();
    if (created == null) return;

    setState(() {
      _addingSlot = true;
      _error = null;
    });
    try {
      final slot = await widget.auth.api.createBlockedSlot(
        startAt: created.$1,
        endAt: created.$2,
        reason: created.$3,
      );
      if (!mounted) return;
      setState(() {
        _blockedSlots = [..._blockedSlots, slot]
          ..sort((a, b) => a.startAt.compareTo(b.startAt));
      });
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } finally {
      if (mounted) setState(() => _addingSlot = false);
    }
  }

  Future<void> _deleteSlot(BlockedSlotModel slot) async {
    setState(() => _error = null);
    try {
      await widget.auth.api.deleteBlockedSlot(slot.id);
      if (!mounted) return;
      setState(() {
        _blockedSlots = _blockedSlots.where((s) => s.id != slot.id).toList();
      });
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = widget.auth.driverProfile;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Availability & Routes'),
        actions: [
          IconButton(
            tooltip: 'Refresh',
            icon: const Icon(Icons.refresh),
            onPressed: _loading ? null : _load,
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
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
                    child: SwitchListTile(
                      value: profile?.isAcceptingBookings ?? false,
                      onChanged: _togglingAccept ? null : _toggleAccepting,
                      title: const Text(
                        'Accepting new bookings',
                        style: TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: const Text(
                        'Turn off to pause new requests temporarily. Visitors always check your exact date/time availability against trips and blocked slots.',
                      ),
                    ),
                  ),
                  const SizedBox(height: 18),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Destinations I serve',
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                      ),
                      FilledButton.icon(
                        onPressed: _savingRoutes ? null : _saveRoutes,
                        icon: _savingRoutes
                            ? const SizedBox(
                                width: 14,
                                height: 14,
                                child: CircularProgressIndicator(
                                  strokeWidth: 2,
                                ),
                              )
                            : const Icon(Icons.save_outlined, size: 18),
                        label: const Text('Save routes'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Select the Battambang attractions you drive to and optionally enter your usual fare in riel.',
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                  ),
                  const SizedBox(height: 10),
                  if (_destinations.isEmpty)
                    const Card(
                      child: Padding(
                        padding: EdgeInsets.all(16),
                        child: Text('No active destinations available yet.'),
                      ),
                    )
                  else
                    Card(
                      child: Column(
                        children: [
                          for (var i = 0; i < _destinations.length; i++) ...[
                            if (i > 0) const Divider(height: 1),
                            _buildDestinationRow(_destinations[i]),
                          ],
                        ],
                      ),
                    ),
                  const SizedBox(height: 22),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Blocked time slots',
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                      ),
                      OutlinedButton.icon(
                        onPressed: _addingSlot
                            ? null
                            : _openAddBlockedSlotDialog,
                        icon: const Icon(Icons.add, size: 18),
                        label: const Text('Block time'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Block breaks, vehicle maintenance, or days off so visitors cannot book overlapping times.',
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                  ),
                  const SizedBox(height: 10),
                  if (_blockedSlots.isEmpty)
                    const Card(
                      child: Padding(
                        padding: EdgeInsets.all(16),
                        child: Text('No blocked time slots.'),
                      ),
                    )
                  else
                    Card(
                      child: Column(
                        children: [
                          for (var i = 0; i < _blockedSlots.length; i++) ...[
                            if (i > 0) const Divider(height: 1),
                            ListTile(
                              leading: const Icon(Icons.event_busy_outlined),
                              title: Text(
                                '${formatDateTime(_blockedSlots[i].startAt)} → '
                                '${formatTimeOfDay(_blockedSlots[i].endAt.toLocal().hour, _blockedSlots[i].endAt.toLocal().minute)}',
                                style: const TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w600,
                                ),
                              ),
                              subtitle: _blockedSlots[i].reason.isNotEmpty
                                  ? Text(_blockedSlots[i].reason)
                                  : null,
                              trailing: IconButton(
                                tooltip: 'Remove',
                                icon: const Icon(Icons.delete_outline),
                                onPressed: () => _deleteSlot(_blockedSlots[i]),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                ],
              ),
            ),
    );
  }

  Widget _buildDestinationRow(DestinationModel dest) {
    final checked = _selectedIds.contains(dest.id);
    final controller = _controllerFor(dest.id);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
      child: Column(
        children: [
          CheckboxListTile(
            contentPadding: const EdgeInsets.symmetric(horizontal: 4),
            value: checked,
            onChanged: (val) {
              setState(() {
                if (val == true) {
                  _selectedIds.add(dest.id);
                } else {
                  _selectedIds.remove(dest.id);
                }
              });
            },
            title: Text(
              dest.nameEn,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
            ),
            subtitle: Text(
              [
                if (dest.nameKm.isNotEmpty) dest.nameKm,
                formatDurationMinutes(dest.estimatedDurationMinutes),
                if (dest.suggestedFareRiel != null)
                  'Guide ${formatRiel(dest.suggestedFareRiel)}',
              ].join(' · '),
              style: const TextStyle(fontSize: 12),
            ),
          ),
          if (checked)
            Padding(
              padding: const EdgeInsets.fromLTRB(48, 0, 12, 8),
              child: TextField(
                controller: controller,
                keyboardType: TextInputType.number,
                inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                decoration: InputDecoration(
                  isDense: true,
                  labelText: 'Your default fare (KHR, optional)',
                  hintText: dest.suggestedFareRiel?.toString() ?? '40000',
                ),
              ),
            ),
        ],
      ),
    );
  }
}

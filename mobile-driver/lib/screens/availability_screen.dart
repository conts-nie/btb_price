import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_state.dart';
import '../utils/format.dart';
import '../widgets/error_banner.dart';
import '../widgets/status_badge.dart';

class AvailabilityScreen extends StatefulWidget {
  const AvailabilityScreen({super.key, required this.auth});

  final AuthState auth;

  @override
  State<AvailabilityScreen> createState() => AvailabilityScreenState();
}

class AvailabilityScreenState extends State<AvailabilityScreen> {
  List<DestinationModel> _destinations = const [];
  List<AreaModel> _areas = const [];
  List<DestinationRequestModel> _requests = const [];
  List<BlockedSlotModel> _blockedSlots = const [];
  final Set<int> _selectedIds = <int>{};
  final Map<int, TextEditingController> _fareControllers = {};
  final Map<int, TextEditingController> _durationControllers = {};

  bool _loading = true;
  bool _togglingAccept = false;
  bool _savingRoutes = false;
  bool _submittingRequest = false;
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
    for (final c in _durationControllers.values) {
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

  TextEditingController _durationControllerFor(
    int destId, {
    int? initialDuration,
  }) {
    final existing = _durationControllers[destId];
    if (existing != null) return existing;
    final created = TextEditingController(
      text: initialDuration?.toString() ?? '',
    );
    _durationControllers[destId] = created;
    return created;
  }

  Future<void> reload({bool silent = false}) => _load(silent: silent);

  Future<void> _load({bool silent = false}) async {
    if (!silent) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final results = await Future.wait([
        widget.auth.api.getDestinations(),
        widget.auth.api.getBlockedSlots(),
        widget.auth.api.getDriverProfile(),
        widget.auth.api.getAreas().catchError((_) => <AreaModel>[]),
        widget.auth.api
            .getMyDestinationRequests()
            .catchError((_) => <DestinationRequestModel>[]),
      ]);
      if (!mounted) return;
      final destinations = results[0] as List<DestinationModel>;
      final slots = results[1] as List<BlockedSlotModel>;
      final freshProfile = results[2] as DriverProfileModel?;
      final areas = results[3] as List<AreaModel>;
      final requests = results[4] as List<DestinationRequestModel>;
      if (freshProfile != null) {
        widget.auth.setDriverProfile(freshProfile);
      }
      final activeProfile = freshProfile ?? widget.auth.driverProfile;
      final currentRoutes = activeProfile?.destinations ?? const [];

      _selectedIds
        ..clear()
        ..addAll(currentRoutes.map((r) => r.destinationId));

      for (final dest in destinations) {
        final existingFare = activeProfile?.defaultFareForDestination(dest.id);
        final controller = _controllerFor(dest.id, initialFare: existingFare);
        controller.text = existingFare?.toString() ?? '';

        final existingDuration = activeProfile?.customDurationForDestination(
          dest.id,
        );
        final durController = _durationControllerFor(
          dest.id,
          initialDuration: existingDuration,
        );
        durController.text = existingDuration?.toString() ?? '';
      }

      setState(() {
        _destinations = destinations;
        _blockedSlots = slots;
        _areas = areas;
        _requests = requests;
        _loading = false;
      });
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        if (!silent) _error = err.message;
        _loading = false;
      });
    }
  }

  Future<void> _toggleAccepting(bool value) async {
    final l10n = AppLocalizations.of(context);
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
                ? l10n.availabilityEnabledSnackbar
                : l10n.availabilityPausedSnackbar,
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
    final l10n = AppLocalizations.of(context);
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
              _error = l10n.availabilityDefaultFareError;
              _savingRoutes = false;
            });
            return;
          }
        }
        final rawDur = _durationControllers[id]?.text.trim() ?? '';
        int? customDuration;
        if (rawDur.isNotEmpty) {
          customDuration = int.tryParse(rawDur);
          if (customDuration == null ||
              customDuration < 15 ||
              customDuration > 720) {
            setState(() {
              _error = l10n.availabilityCustomDurationError;
              _savingRoutes = false;
            });
            return;
          }
        }
        entries.add(
          DriverDestinationInput(
            destinationId: id,
            defaultFareRiel: fare,
            estimatedDurationMinutes: customDuration,
          ),
        );
      }

      final profile = widget.auth.driverProfile;
      final result = await widget.auth.api.setDriverDestinations(
        entries,
        expectedVersion: profile?.destinationsVersion,
      );
      if (!mounted) return;
      if (profile != null) {
        widget.auth.setDriverProfile(
          profile.copyWith(
            destinations: result.destinations,
            destinationsVersion: result.destinationsVersion,
          ),
        );
      }
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(
          content: Text(
            l10n.availabilityRoutesSaved(result.destinations.length),
          ),
        ),
      );
    } on ApiException catch (err) {
      if (!mounted) return;
      if (err.isConflict) {
        await _load(silent: true);
        if (!mounted) return;
        setState(() => _error = l10n.availabilityVersionConflict);
      } else {
        setState(() => _error = err.message);
      }
    } finally {
      if (mounted) setState(() => _savingRoutes = false);
    }
  }

  Future<void> _openAddBlockedSlotDialog() async {
    final l10n = AppLocalizations.of(context);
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
          title: Text(l10n.availabilityBlockDialogTitle),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: const Icon(Icons.calendar_today_outlined),
                title: Text(l10n.availabilityDateLabel),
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
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                      ),
                      onPressed: () async {
                        final picked = await showTimePicker(
                          context: context,
                          initialTime: startTime,
                        );
                        if (picked != null) setLocal(() => startTime = picked);
                      },
                      child: Text(
                        l10n.availabilityFromTime(
                          formatTimeOfDay(startTime.hour, startTime.minute),
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: OutlinedButton(
                      style: OutlinedButton.styleFrom(
                        padding: const EdgeInsets.symmetric(horizontal: 8),
                      ),
                      onPressed: () async {
                        final picked = await showTimePicker(
                          context: context,
                          initialTime: endTime,
                        );
                        if (picked != null) setLocal(() => endTime = picked);
                      },
                      child: Text(
                        l10n.availabilityToTime(
                          formatTimeOfDay(endTime.hour, endTime.minute),
                        ),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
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
                  labelText: l10n.bookingReasonOptionalLabel,
                  hintText: l10n.availabilityBlockReasonHint,
                  errorText: dialogError,
                ),
              ),
            ],
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(context).pop(),
              child: Text(l10n.commonCancel),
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
                    () => dialogError = l10n.availabilityEndAfterStartError,
                  );
                  return;
                }
                if (!end.isAfter(DateTime.now())) {
                  setLocal(
                    () => dialogError = l10n.availabilityEndInFutureError,
                  );
                  return;
                }
                Navigator.of(
                  context,
                ).pop((start, end, reasonController.text.trim()));
              },
              child: Text(l10n.availabilityBlockSlotConfirm),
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

  Future<void> _openSuggestDestinationDialog() async {
    final l10n = AppLocalizations.of(context);
    var availableAreas = _areas;
    if (availableAreas.isEmpty) {
      try {
        availableAreas = await widget.auth.api.getAreas();
        if (mounted) setState(() => _areas = availableAreas);
      } catch (_) {}
    }
    if (!mounted) return;

    final payload = await showDialog<Map<String, dynamic>>(
      context: context,
      builder: (context) => _SuggestDestinationDialog(areas: availableAreas),
    );
    if (payload == null) return;
    setState(() {
      _submittingRequest = true;
      _error = null;
    });
    try {
      final created = await widget.auth.api.createDestinationRequest(
        nameEn: payload['name_en'] as String,
        nameKm: payload['name_km'] as String,
        areaId: payload['area_id'] as int,
        address: payload['address'] as String,
        estimatedDurationMinutes: payload['duration'] as int,
        estimatedPriceUsd: payload['price_usd'] as String,
        descriptionEn: payload['description_en'] as String,
        driverNote: payload['driver_note'] as String,
      );
      if (!mounted) return;
      setState(() => _requests = [created, ..._requests]);
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.destRequestSubmittedSnackbar)),
      );
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } finally {
      if (mounted) setState(() => _submittingRequest = false);
    }
  }

  Future<void> _withdrawRequest(DestinationRequestModel req) async {
    final l10n = AppLocalizations.of(context);
    setState(() => _error = null);
    try {
      await widget.auth.api.deleteDestinationRequest(req.id);
      if (!mounted) return;
      setState(() {
        _requests = _requests.where((r) => r.id != req.id).toList();
      });
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text(l10n.destRequestWithdrawnSnackbar)),
      );
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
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
    final l10n = AppLocalizations.of(context);
    final profile = widget.auth.driverProfile;
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.availabilityTitle, overflow: TextOverflow.ellipsis),
        actions: [
          IconButton(
            tooltip: l10n.commonRefresh,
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
                      title: Text(
                        l10n.availabilityAcceptingTitle,
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      subtitle: Text(l10n.availabilityAcceptingSubtitle),
                    ),
                  ),
                  const SizedBox(height: 18),
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      Text(
                        l10n.availabilityDestinationsTitle,
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w800),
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
                        label: Text(l10n.availabilitySaveRoutesButton),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    l10n.availabilityDestinationsHint,
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                  ),
                  const SizedBox(height: 10),
                  if (_destinations.isEmpty)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Text(l10n.availabilityNoDestinations),
                      ),
                    )
                  else
                    Card(
                      child: Column(
                        children: [
                          for (var i = 0; i < _destinations.length; i++) ...[
                            if (i > 0) const Divider(height: 1),
                            _buildDestinationRow(_destinations[i], l10n),
                          ],
                        ],
                      ),
                    ),
                  const SizedBox(height: 22),
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      Text(
                        l10n.destRequestSectionTitle,
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w800),
                      ),
                      OutlinedButton.icon(
                        onPressed: _submittingRequest
                            ? null
                            : _openSuggestDestinationDialog,
                        icon: const Icon(Icons.add_location_alt_outlined, size: 18),
                        label: Text(l10n.destRequestSuggestButton),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    l10n.destRequestSectionHint,
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                  ),
                  const SizedBox(height: 10),
                  if (_requests.isEmpty)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Text(l10n.destRequestEmpty),
                      ),
                    )
                  else
                    Card(
                      child: Column(
                        children: [
                          for (var i = 0; i < _requests.length; i++) ...[
                            if (i > 0) const Divider(height: 1),
                            _buildDestinationRequestRow(_requests[i], l10n),
                          ],
                        ],
                      ),
                    ),
                  const SizedBox(height: 22),
                  Wrap(
                    alignment: WrapAlignment.spaceBetween,
                    crossAxisAlignment: WrapCrossAlignment.center,
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      Text(
                        l10n.availabilityBlockedSlotsTitle,
                        style: Theme.of(context).textTheme.titleMedium
                            ?.copyWith(fontWeight: FontWeight.w800),
                      ),
                      OutlinedButton.icon(
                        onPressed: _addingSlot
                            ? null
                            : _openAddBlockedSlotDialog,
                        icon: const Icon(Icons.add, size: 18),
                        label: Text(l10n.availabilityBlockTimeButton),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    l10n.availabilityBlockedSlotsHint,
                    style: TextStyle(fontSize: 12, color: Colors.grey.shade600),
                  ),
                  const SizedBox(height: 10),
                  if (_blockedSlots.isEmpty)
                    Card(
                      child: Padding(
                        padding: const EdgeInsets.all(16),
                        child: Text(l10n.availabilityNoBlockedSlots),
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
                                tooltip: l10n.availabilityRemoveSlotTooltip,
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

  Widget _buildDestinationRequestRow(
    DestinationRequestModel req,
    AppLocalizations l10n,
  ) {
    final primaryName = pickName(context, req.nameEn, req.nameKm);
    return Padding(
      padding: const EdgeInsets.all(12),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Text(
                  primaryName,
                  style: const TextStyle(
                    fontWeight: FontWeight.w700,
                    fontSize: 14,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              StatusBadge(status: req.status),
              if (req.isPending)
                IconButton(
                  tooltip: l10n.destRequestWithdrawTooltip,
                  visualDensity: VisualDensity.compact,
                  icon: const Icon(Icons.delete_outline, size: 20),
                  onPressed: () => _withdrawRequest(req),
                ),
            ],
          ),
          const SizedBox(height: 4),
          Text(
            [
              if (req.areaName.isNotEmpty) req.areaName,
              if (req.address.isNotEmpty) req.address,
            ].join(' · '),
            style: TextStyle(fontSize: 12, color: Colors.grey.shade700),
          ),
          const SizedBox(height: 4),
          Text(
            [
              if (req.estimatedPriceUsd != null) '\$${req.estimatedPriceUsd}',
              if (req.estimatedFareRiel != null)
                formatRiel(req.estimatedFareRiel),
              formatDurationMinutes(req.estimatedDurationMinutes, l10n),
            ].join(' · '),
            style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
          ),
          if (req.reviewNote.isNotEmpty) ...[
            const SizedBox(height: 6),
            Text(
              l10n.destRequestModeratorNote(req.reviewNote),
              style: TextStyle(
                fontSize: 12,
                color: req.isRejected
                    ? const Color(0xFFB91C1C)
                    : Colors.grey.shade700,
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildDestinationRow(DestinationModel dest, AppLocalizations l10n) {
    final checked = _selectedIds.contains(dest.id);
    final controller = _controllerFor(dest.id);
    final durationController = _durationControllerFor(dest.id);
    final primaryName = pickName(context, dest.nameEn, dest.nameKm);
    final secondaryName = pickSecondaryName(context, dest.nameEn, dest.nameKm);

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
              primaryName,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 14),
            ),
            subtitle: Text(
              [
                ?secondaryName,
                formatDurationMinutes(dest.estimatedDurationMinutes, l10n),
                if (dest.suggestedFareRiel != null)
                  l10n.availabilityGuideFare(
                    formatRiel(dest.suggestedFareRiel),
                  ),
              ].join(' · '),
              style: const TextStyle(fontSize: 12),
            ),
          ),
          if (checked)
            Padding(
              padding: const EdgeInsets.fromLTRB(48, 0, 12, 8),
              child: Column(
                children: [
                  TextField(
                    controller: controller,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    decoration: InputDecoration(
                      isDense: true,
                      labelText: l10n.availabilityDefaultFareLabel,
                      hintText: dest.suggestedFareRiel?.toString() ?? '40000',
                    ),
                  ),
                  const SizedBox(height: 8),
                  TextField(
                    controller: durationController,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    decoration: InputDecoration(
                      isDense: true,
                      labelText: l10n.availabilityCustomDurationLabel,
                      hintText: dest.estimatedDurationMinutes.toString(),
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

class _SuggestDestinationDialog extends StatefulWidget {
  const _SuggestDestinationDialog({required this.areas});

  final List<AreaModel> areas;

  @override
  State<_SuggestDestinationDialog> createState() =>
      _SuggestDestinationDialogState();
}

class _SuggestDestinationDialogState extends State<_SuggestDestinationDialog> {
  final _nameEnCtrl = TextEditingController();
  final _nameKmCtrl = TextEditingController();
  final _addressCtrl = TextEditingController();
  final _durationCtrl = TextEditingController(text: '120');
  final _priceUsdCtrl = TextEditingController();
  final _descCtrl = TextEditingController();
  final _noteCtrl = TextEditingController();

  int? _selectedAreaId;
  String? _dialogError;

  @override
  void initState() {
    super.initState();
    _selectedAreaId = widget.areas.isNotEmpty ? widget.areas.first.id : null;
  }

  @override
  void dispose() {
    _nameEnCtrl.dispose();
    _nameKmCtrl.dispose();
    _addressCtrl.dispose();
    _durationCtrl.dispose();
    _priceUsdCtrl.dispose();
    _descCtrl.dispose();
    _noteCtrl.dispose();
    super.dispose();
  }

  void _submit(AppLocalizations l10n) {
    final nameEn = _nameEnCtrl.text.trim();
    final address = _addressCtrl.text.trim();
    final dur = int.tryParse(_durationCtrl.text.trim());
    final usd = double.tryParse(_priceUsdCtrl.text.trim());

    if (nameEn.length < 2 || address.length < 2 || _selectedAreaId == null) {
      setState(() => _dialogError = l10n.commonRequired);
      return;
    }
    if (dur == null || dur < 15 || dur > 720) {
      setState(() => _dialogError = l10n.destRequestDurationError);
      return;
    }
    if (usd == null || usd < 0.01 || usd > 2500) {
      setState(() => _dialogError = l10n.destRequestPriceUsdError);
      return;
    }
    Navigator.of(context).pop({
      'name_en': nameEn,
      'name_km': _nameKmCtrl.text.trim(),
      'area_id': _selectedAreaId,
      'address': address,
      'duration': dur,
      'price_usd': usd.toStringAsFixed(2),
      'description_en': _descCtrl.text.trim(),
      'driver_note': _noteCtrl.text.trim(),
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    return AlertDialog(
      title: Text(l10n.destRequestDialogTitle),
      content: SingleChildScrollView(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (_dialogError != null) ...[
              InfoBanner(message: _dialogError!),
              const SizedBox(height: 10),
            ],
            TextField(
              controller: _nameEnCtrl,
              decoration: InputDecoration(
                labelText: l10n.destRequestNameEnLabel,
              ),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _nameKmCtrl,
              decoration: InputDecoration(
                labelText: l10n.destRequestNameKmLabel,
              ),
            ),
            const SizedBox(height: 10),
            DropdownButtonFormField<int>(
              initialValue: _selectedAreaId,
              isExpanded: true,
              decoration: InputDecoration(labelText: l10n.destRequestAreaLabel),
              items: widget.areas
                  .map(
                    (a) =>
                        DropdownMenuItem<int>(value: a.id, child: Text(a.name)),
                  )
                  .toList(),
              onChanged: (v) => setState(() => _selectedAreaId = v),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _addressCtrl,
              decoration: InputDecoration(
                labelText: l10n.destRequestLocationLabel,
              ),
            ),
            const SizedBox(height: 10),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _durationCtrl,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    decoration: InputDecoration(
                      labelText: l10n.destRequestDurationLabel,
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _priceUsdCtrl,
                    keyboardType: const TextInputType.numberWithOptions(
                      decimal: true,
                    ),
                    decoration: InputDecoration(
                      labelText: l10n.destRequestPriceUsdLabel,
                      hintText: '10.00',
                    ),
                  ),
                ),
              ],
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _descCtrl,
              maxLines: 2,
              decoration: InputDecoration(labelText: l10n.destRequestDescLabel),
            ),
            const SizedBox(height: 10),
            TextField(
              controller: _noteCtrl,
              maxLines: 2,
              maxLength: 400,
              decoration: InputDecoration(
                labelText: l10n.destRequestAdditionalInfoLabel,
              ),
            ),
          ],
        ),
      ),
      actions: [
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(l10n.commonCancel),
        ),
        FilledButton(
          onPressed: () => _submit(l10n),
          child: Text(l10n.destRequestSubmitButton),
        ),
      ],
    );
  }
}

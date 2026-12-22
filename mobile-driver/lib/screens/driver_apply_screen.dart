import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../config.dart';
import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_state.dart';
import '../utils/format.dart';
import '../widgets/auth_image.dart';
import '../widgets/error_banner.dart';
import '../widgets/status_badge.dart';
import '../widgets/telegram_verify_card.dart';

/// Shown to logged-in users whose driver profile is not yet `approved`.
///
/// Handles:
/// 1. Legacy unverified accounts (`!user.phoneVerified && !user.isModerator`)
/// 2. First-time application form (`profile == null`)
/// 3. Pending review waiting screen (`profile.isPending`)
/// 4. Rejected application with admin reason + resubmit form (`profile.isRejected`)
/// 5. Suspended account notice (`profile.isSuspended`)
class DriverApplyScreen extends StatefulWidget {
  const DriverApplyScreen({super.key, required this.auth});

  final AuthState auth;

  @override
  State<DriverApplyScreen> createState() => _DriverApplyScreenState();
}

class _DriverApplyScreenState extends State<DriverApplyScreen> {
  final _formKey = GlobalKey<FormState>();
  final _picker = ImagePicker();

  late final TextEditingController _displayName;
  late final TextEditingController _vehiclePlate;
  late final TextEditingController _nationalId;
  late final TextEditingController _license;
  late final TextEditingController _languages;
  late final TextEditingController _bio;
  late final TextEditingController _verifyPhoneController;

  String _vehicleType = 'tuk_tuk';
  int _maxPassengers = 4;
  UploadFile? _avatar;
  UploadFile? _vehiclePhoto;
  UploadFile? _idDocPhoto;

  bool _showResubmitForm = false;
  bool _submitting = false;
  bool _refreshing = false;
  String? _error;
  Map<String, String> _fieldErrors = const {};

  TelegramVerificationState? _phoneVerifyState;

  @override
  void initState() {
    super.initState();
    final p = widget.auth.driverProfile;
    _displayName = TextEditingController(
      text: p?.displayName ?? widget.auth.user?.username ?? '',
    );
    _vehiclePlate = TextEditingController(text: p?.vehiclePlate ?? '');
    _nationalId = TextEditingController(text: p?.nationalIdNumber ?? '');
    _license = TextEditingController(text: p?.licenseNumber ?? '');
    _languages = TextEditingController(
      text: p?.languagesSpoken.isNotEmpty == true
          ? p!.languagesSpoken
          : 'Khmer, English',
    );
    _bio = TextEditingController(text: p?.bio ?? '');
    _vehicleType = p?.vehicleType ?? 'tuk_tuk';
    _maxPassengers = p?.maxPassengers ?? 4;
    _verifyPhoneController = TextEditingController(
      text: widget.auth.user?.phone ?? '',
    );
    if (widget.auth.user != null &&
        !widget.auth.user!.phoneVerified &&
        !widget.auth.user!.isModerator) {
      _loadPhoneVerificationStatus();
    }
  }

  @override
  void dispose() {
    _displayName.dispose();
    _vehiclePlate.dispose();
    _nationalId.dispose();
    _license.dispose();
    _languages.dispose();
    _bio.dispose();
    _verifyPhoneController.dispose();
    super.dispose();
  }

  Future<void> _loadPhoneVerificationStatus() async {
    try {
      final state = await widget.auth.api.getPhoneVerificationStatus();
      if (mounted && state.hasActiveVerification && !state.isExpired) {
        setState(() => _phoneVerifyState = state);
      }
    } catch (_) {
      // User can tap "Get Telegram code" manually.
    }
  }

  Future<void> _startPhoneVerify() async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final state = await widget.auth.api.startPhoneVerification(
        phone: _verifyPhoneController.text.trim(),
      );
      if (mounted) setState(() => _phoneVerifyState = state);
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _confirmPhoneVerify(String code) async {
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      final updatedUser = await widget.auth.api.confirmPhoneVerification(code);
      if (!mounted) return;
      widget.auth.setUser(updatedUser);
      setState(() => _phoneVerifyState = null);
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _pickImage(void Function(UploadFile) assign) async {
    final picked = await _picker.pickImage(
      source: ImageSource.gallery,
      maxWidth: 1600,
      imageQuality: 85,
    );
    if (picked == null) return;
    final bytes = await picked.readAsBytes();
    if (bytes.length > AppConfig.maxImageBytes) {
      if (mounted) {
        setState(() => _error = 'Image must be 5 MB or smaller.');
      }
      return;
    }
    if (!mounted) return;
    setState(() {
      _error = null;
      assign(
        UploadFile(
          filename: picked.name.isEmpty ? 'upload.jpg' : picked.name,
          bytes: bytes,
          mimeType: picked.mimeType,
        ),
      );
    });
  }

  Future<void> _refreshStatus() async {
    setState(() {
      _refreshing = true;
      _error = null;
    });
    try {
      await widget.auth.refreshProfile();
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } finally {
      if (mounted) setState(() => _refreshing = false);
    }
  }

  Future<void> _submitApplication() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _submitting = true;
      _error = null;
      _fieldErrors = const {};
    });
    try {
      final profile = await widget.auth.api.applyAsDriver(
        displayName: _displayName.text.trim(),
        vehicleType: _vehicleType,
        vehiclePlate: _vehiclePlate.text.trim(),
        maxPassengers: _maxPassengers,
        nationalIdNumber: _nationalId.text.trim(),
        licenseNumber: _license.text.trim(),
        languagesSpoken: _languages.text.trim(),
        bio: _bio.text.trim(),
        avatar: _avatar,
        vehiclePhoto: _vehiclePhoto,
        idDocumentPhoto: _idDocPhoto,
      );
      if (!mounted) return;
      _showResubmitForm = false;
      _avatar = null;
      _vehiclePhoto = null;
      _idDocPhoto = null;
      widget.auth.setDriverProfile(profile);
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _fieldErrors = err.fieldErrors;
        _error = err.message;
      });
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = widget.auth.user!;
    final profile = widget.auth.driverProfile;
    final needsPhoneVerify = !user.phoneVerified && !user.isModerator;

    String title = 'Driver Application';
    if (needsPhoneVerify) {
      title = 'Verify Phone Number';
    } else if (profile?.isPending == true) {
      title = 'Application Under Review';
    } else if (profile?.isSuspended == true) {
      title = 'Account Suspended';
    } else if (profile?.isRejected == true) {
      title = 'Application Needs Update';
    }

    return Scaffold(
      appBar: AppBar(
        title: Text(title),
        actions: [
          IconButton(
            tooltip: 'Log out',
            icon: const Icon(Icons.logout),
            onPressed: _submitting ? null : () => widget.auth.logout(),
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 520),
              child: needsPhoneVerify
                  ? _buildPhoneVerifyBody()
                  : (profile == null ||
                        (profile.isRejected && _showResubmitForm))
                  ? _buildApplicationForm(profile)
                  : _buildStatusView(profile),
            ),
          ),
        ),
      ),
    );
  }

  Widget _buildPhoneVerifyBody() {
    if (_phoneVerifyState != null && _phoneVerifyState!.hasActiveVerification) {
      return TelegramVerifyCard(
        state: _phoneVerifyState!,
        confirming: _submitting,
        error: _error,
        changeDetailsLabel: 'Change phone',
        onConfirm: _confirmPhoneVerify,
        onRestart: _startPhoneVerify,
        onChangeDetails: () => setState(() => _phoneVerifyState = null),
      );
    }
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const InfoBanner(
              tone: BannerTone.warning,
              title: 'Phone verification required',
              message:
                  'Before applying as a driver, please verify your phone number via Telegram.',
            ),
            const SizedBox(height: 14),
            TextField(
              controller: _verifyPhoneController,
              keyboardType: TextInputType.phone,
              decoration: const InputDecoration(
                labelText: 'Phone number',
                hintText: '012 345 678',
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 10),
              InfoBanner(message: _error!),
            ],
            const SizedBox(height: 14),
            FilledButton(
              onPressed: _submitting ? null : _startPhoneVerify,
              child: const Text('Get Telegram code'),
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildStatusView(DriverProfileModel profile) {
    final isSuspended = profile.isSuspended;
    final isRejected = profile.isRejected;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (_error != null) ...[
          InfoBanner(message: _error!),
          const SizedBox(height: 12),
        ],
        Card(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(
                      isSuspended
                          ? Icons.block_rounded
                          : isRejected
                          ? Icons.error_outline_rounded
                          : Icons.hourglass_top_rounded,
                      size: 32,
                      color: (isSuspended || isRejected)
                          ? const Color(0xFFDC2626)
                          : const Color(0xFFD97706),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            profile.displayName,
                            style: Theme.of(context).textTheme.titleMedium
                                ?.copyWith(fontWeight: FontWeight.w700),
                          ),
                          const SizedBox(height: 4),
                          StatusBadge(status: profile.approvalStatus),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Text(
                  isSuspended
                      ? 'Your driver profile is currently suspended and hidden from visitors. Please contact a BTB Price Guide administrator.'
                      : isRejected
                      ? 'An administrator asked you to update your application before approving it.'
                      : 'Thank you for applying! An administrator is reviewing your details. Once approved, you will automatically access your bookings inbox.',
                ),
                if (profile.reviewNote.isNotEmpty) ...[
                  const SizedBox(height: 12),
                  InfoBanner(
                    tone: (isSuspended || isRejected)
                        ? BannerTone.error
                        : BannerTone.info,
                    title: 'Admin note',
                    message: profile.reviewNote,
                  ),
                ],
                const Divider(height: 28),
                _SummaryRow(
                  label: 'Vehicle',
                  value:
                      '${vehicleTypeLabel(profile.vehicleType)} (${profile.vehiclePlate})',
                ),
                _SummaryRow(
                  label: 'Max passengers',
                  value: '${profile.maxPassengers}',
                ),
                _SummaryRow(
                  label: 'National ID',
                  value: profile.nationalIdNumber,
                ),
                if (profile.licenseNumber.isNotEmpty)
                  _SummaryRow(label: 'License #', value: profile.licenseNumber),
                if (profile.hasIdDocument && profile.idDocumentUrl != null) ...[
                  const SizedBox(height: 12),
                  Text(
                    'Uploaded ID document (private)',
                    style: Theme.of(context).textTheme.bodySmall?.copyWith(
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  const SizedBox(height: 6),
                  AuthNetworkImage(
                    rawUrl: profile.idDocumentUrl,
                    baseUrl: widget.auth.baseUrl,
                    token: widget.auth.token,
                    sendAuthHeader: true,
                    height: 140,
                    width: double.infinity,
                  ),
                ],
                const SizedBox(height: 18),
                if (isRejected)
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: () => setState(() => _showResubmitForm = true),
                      icon: const Icon(Icons.edit_outlined),
                      label: const Text('Edit & Resubmit Application'),
                    ),
                  )
                else
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      onPressed: _refreshing ? null : _refreshStatus,
                      icon: const Icon(Icons.refresh),
                      label: Text(
                        _refreshing ? 'Checking…' : 'Check approval status',
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ],
    );
  }

  Widget _buildApplicationForm(DriverProfileModel? existing) {
    return Form(
      key: _formKey,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (existing?.isRejected == true && existing!.reviewNote.isNotEmpty) ...[
            InfoBanner(
              tone: BannerTone.warning,
              title: 'Previous rejection reason',
              message: existing.reviewNote,
            ),
            const SizedBox(height: 12),
          ] else ...[
            const InfoBanner(
              tone: BannerTone.info,
              message:
                  'Submit your tuk-tuk and ID details for admin verification. Your ID number and document photo are kept private and are never shown to visitors.',
            ),
            const SizedBox(height: 12),
          ],
          if (_error != null) ...[
            InfoBanner(message: _error!),
            const SizedBox(height: 12),
          ],
          TextFormField(
            controller: _displayName,
            enabled: !_submitting,
            decoration: InputDecoration(
              labelText: 'Display name (shown to visitors) *',
              errorText: _fieldErrors['display_name'],
            ),
            validator: (v) =>
                (v == null || v.trim().isEmpty) ? 'Required.' : null,
          ),
          const SizedBox(height: 12),
          DropdownButtonFormField<String>(
            initialValue: _vehicleType,
            decoration: InputDecoration(
              labelText: 'Vehicle type *',
              errorText: _fieldErrors['vehicle_type'],
            ),
            items: const [
              DropdownMenuItem(value: 'tuk_tuk', child: Text('Tuk-tuk')),
              DropdownMenuItem(value: 'passapp', child: Text('PassApp')),
              DropdownMenuItem(value: 'remorque', child: Text('Remorque')),
            ],
            onChanged: _submitting
                ? null
                : (v) {
                    if (v != null) setState(() => _vehicleType = v);
                  },
          ),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(
                flex: 3,
                child: TextFormField(
                  controller: _vehiclePlate,
                  enabled: !_submitting,
                  decoration: InputDecoration(
                    labelText: 'License plate *',
                    hintText: 'BTB 1A-2345',
                    errorText: _fieldErrors['vehicle_plate'],
                  ),
                  validator: (v) =>
                      (v == null || v.trim().isEmpty) ? 'Required.' : null,
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                flex: 2,
                child: DropdownButtonFormField<int>(
                  initialValue: _maxPassengers,
                  decoration: InputDecoration(
                    labelText: 'Max seats *',
                    errorText: _fieldErrors['max_passengers'],
                  ),
                  items: [1, 2, 3, 4, 5, 6]
                      .map((n) => DropdownMenuItem(value: n, child: Text('$n')))
                      .toList(),
                  onChanged: _submitting
                      ? null
                      : (v) {
                          if (v != null) setState(() => _maxPassengers = v);
                        },
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          TextFormField(
            controller: _languages,
            enabled: !_submitting,
            decoration: InputDecoration(
              labelText: 'Languages spoken',
              hintText: 'Khmer, English',
              errorText: _fieldErrors['languages_spoken'],
            ),
          ),
          const SizedBox(height: 12),
          TextFormField(
            controller: _bio,
            enabled: !_submitting,
            maxLines: 2,
            maxLength: 400,
            decoration: InputDecoration(
              labelText: 'Short intro / bio (optional)',
              errorText: _fieldErrors['bio'],
            ),
          ),
          const Divider(height: 24),
          Text(
            'Private verification details',
            style: Theme.of(
              context,
            ).textTheme.titleSmall?.copyWith(fontWeight: FontWeight.w700),
          ),
          const SizedBox(height: 10),
          TextFormField(
            controller: _nationalId,
            enabled: !_submitting,
            decoration: InputDecoration(
              labelText: 'National ID number *',
              errorText: _fieldErrors['national_id_number'],
            ),
            validator: (v) =>
                (v == null || v.trim().isEmpty) ? 'Required.' : null,
          ),
          const SizedBox(height: 12),
          TextFormField(
            controller: _license,
            enabled: !_submitting,
            decoration: InputDecoration(
              labelText: 'Driver license number (optional)',
              errorText: _fieldErrors['license_number'],
            ),
          ),
          const SizedBox(height: 14),
          _PhotoPickerTile(
            label: 'Profile photo (optional)',
            file: _avatar,
            existingLabel: existing?.avatarUrl != null
                ? 'Existing photo kept'
                : null,
            onPick: _submitting
                ? null
                : () => _pickImage((f) => _avatar = f),
          ),
          const SizedBox(height: 8),
          _PhotoPickerTile(
            label: 'Vehicle photo (optional)',
            file: _vehiclePhoto,
            existingLabel: existing?.vehiclePhotoUrl != null
                ? 'Existing photo kept'
                : null,
            onPick: _submitting
                ? null
                : () => _pickImage((f) => _vehiclePhoto = f),
          ),
          const SizedBox(height: 8),
          _PhotoPickerTile(
            label: 'ID / license photo (private, optional)',
            file: _idDocPhoto,
            existingLabel: existing?.hasIdDocument == true
                ? 'Existing ID kept'
                : null,
            onPick: _submitting
                ? null
                : () => _pickImage((f) => _idDocPhoto = f),
          ),
          const SizedBox(height: 20),
          FilledButton(
            onPressed: _submitting ? null : _submitApplication,
            child: _submitting
                ? const SizedBox(
                    height: 18,
                    width: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Text(
                    existing?.isRejected == true
                        ? 'Resubmit application'
                        : 'Submit for admin approval',
                  ),
          ),
          if (existing?.isRejected == true) ...[
            const SizedBox(height: 8),
            TextButton(
              onPressed: _submitting
                  ? null
                  : () => setState(() => _showResubmitForm = false),
              child: const Text('Cancel'),
            ),
          ],
        ],
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          SizedBox(
            width: 120,
            child: Text(
              label,
              style: TextStyle(color: Colors.grey.shade600, fontSize: 13),
            ),
          ),
          Expanded(
            child: Text(
              value,
              style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13),
            ),
          ),
        ],
      ),
    );
  }
}

class _PhotoPickerTile extends StatelessWidget {
  const _PhotoPickerTile({
    required this.label,
    required this.file,
    required this.onPick,
    this.existingLabel,
  });

  final String label;
  final UploadFile? file;
  final VoidCallback? onPick;
  final String? existingLabel;

  @override
  Widget build(BuildContext context) {
    return OutlinedButton(
      onPressed: onPick,
      style: OutlinedButton.styleFrom(
        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        alignment: Alignment.centerLeft,
      ),
      child: Row(
        children: [
          if (file != null)
            ClipRRect(
              borderRadius: BorderRadius.circular(6),
              child: Image.memory(
                file!.bytes,
                width: 36,
                height: 36,
                fit: BoxFit.cover,
              ),
            )
          else
            const Icon(Icons.add_a_photo_outlined, size: 22),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(label, style: const TextStyle(fontSize: 13)),
                if (file != null)
                  Text(
                    file!.filename,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(fontSize: 11, color: Colors.grey.shade600),
                  )
                else if (existingLabel != null)
                  Text(
                    existingLabel!,
                    style: const TextStyle(
                      fontSize: 11,
                      color: Color(0xFF059669),
                    ),
                  ),
              ],
            ),
          ),
          const Icon(Icons.chevron_right),
        ],
      ),
    );
  }
}

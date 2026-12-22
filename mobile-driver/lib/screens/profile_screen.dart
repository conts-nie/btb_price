import 'package:flutter/material.dart';
import 'package:image_picker/image_picker.dart';

import '../config.dart';
import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_state.dart';
import '../widgets/auth_image.dart';
import '../widgets/error_banner.dart';
import '../widgets/status_badge.dart';

class ProfileScreen extends StatefulWidget {
  const ProfileScreen({super.key, required this.auth});

  final AuthState auth;

  @override
  State<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends State<ProfileScreen> {
  final _formKey = GlobalKey<FormState>();
  final _picker = ImagePicker();

  late final TextEditingController _displayName;
  late final TextEditingController _vehiclePlate;
  late final TextEditingController _languages;
  late final TextEditingController _bio;

  String _vehicleType = 'tuk_tuk';
  int _maxPassengers = 4;
  UploadFile? _newAvatar;
  UploadFile? _newVehiclePhoto;

  bool _saving = false;
  bool _loggingOut = false;
  String? _error;
  Map<String, String> _fieldErrors = const {};

  @override
  void initState() {
    super.initState();
    final p = widget.auth.driverProfile;
    _displayName = TextEditingController(text: p?.displayName ?? '');
    _vehiclePlate = TextEditingController(text: p?.vehiclePlate ?? '');
    _languages = TextEditingController(text: p?.languagesSpoken ?? '');
    _bio = TextEditingController(text: p?.bio ?? '');
    _vehicleType = p?.vehicleType ?? 'tuk_tuk';
    _maxPassengers = p?.maxPassengers ?? 4;
  }

  @override
  void dispose() {
    _displayName.dispose();
    _vehiclePlate.dispose();
    _languages.dispose();
    _bio.dispose();
    super.dispose();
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

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _saving = true;
      _error = null;
      _fieldErrors = const {};
    });
    try {
      final updated = await widget.auth.api.updateDriverProfile(
        displayName: _displayName.text.trim(),
        vehicleType: _vehicleType,
        vehiclePlate: _vehiclePlate.text.trim(),
        maxPassengers: _maxPassengers,
        languagesSpoken: _languages.text.trim(),
        bio: _bio.text.trim(),
        avatar: _newAvatar,
        vehiclePhoto: _newVehiclePhoto,
      );
      if (!mounted) return;
      _newAvatar = null;
      _newVehiclePhoto = null;
      widget.auth.setDriverProfile(updated);
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Driver profile updated.')));
      setState(() {});
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _fieldErrors = err.fieldErrors;
        _error = err.message;
      });
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _confirmLogout() async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Log out?'),
        content: const Text(
          'Your mobile token will be revoked. You can log back in anytime.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.of(context).pop(false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            onPressed: () => Navigator.of(context).pop(true),
            child: const Text('Log out'),
          ),
        ],
      ),
    );
    if (yes != true) return;
    setState(() => _loggingOut = true);
    await widget.auth.logout();
  }

  @override
  Widget build(BuildContext context) {
    final profile = widget.auth.driverProfile;
    final user = widget.auth.user;
    if (profile == null) {
      return const Scaffold(body: Center(child: CircularProgressIndicator()));
    }

    return Scaffold(
      appBar: AppBar(title: const Text('Driver Profile')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  GestureDetector(
                    onTap: _saving
                        ? null
                        : () => _pickImage((f) => _newAvatar = f),
                    child: _newAvatar != null
                        ? ClipRRect(
                            borderRadius: BorderRadius.circular(999),
                            child: Image.memory(
                              _newAvatar!.bytes,
                              width: 64,
                              height: 64,
                              fit: BoxFit.cover,
                            ),
                          )
                        : AuthNetworkImage(
                            rawUrl: profile.avatarUrl,
                            baseUrl: widget.auth.baseUrl,
                            width: 64,
                            height: 64,
                            borderRadius: BorderRadius.circular(999),
                            placeholderIcon: Icons.person_outline,
                          ),
                  ),
                  const SizedBox(width: 14),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          profile.displayName,
                          style: Theme.of(context).textTheme.titleMedium
                              ?.copyWith(fontWeight: FontWeight.w800),
                        ),
                        Text(
                          '@${user?.username ?? profile.username} · ${profile.phone}',
                          style: TextStyle(
                            fontSize: 12,
                            color: Colors.grey.shade600,
                          ),
                        ),
                        const SizedBox(height: 6),
                        StatusBadge(status: profile.approvalStatus),
                      ],
                    ),
                  ),
                  TextButton(
                    onPressed: _saving
                        ? null
                        : () => _pickImage((f) => _newAvatar = f),
                    child: const Text('Photo'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 12),
          if (_error != null) ...[
            InfoBanner(message: _error!),
            const SizedBox(height: 12),
          ],
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      'Public listing details',
                      style: Theme.of(context).textTheme.titleSmall?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _displayName,
                      enabled: !_saving,
                      decoration: InputDecoration(
                        labelText: 'Display name *',
                        errorText: _fieldErrors['display_name'],
                      ),
                      validator: (v) =>
                          (v == null || v.trim().isEmpty) ? 'Required.' : null,
                    ),
                    const SizedBox(height: 12),
                    DropdownButtonFormField<String>(
                      initialValue: _vehicleType,
                      decoration: InputDecoration(
                        labelText: 'Vehicle type',
                        errorText: _fieldErrors['vehicle_type'],
                      ),
                      items: const [
                        DropdownMenuItem(
                          value: 'tuk_tuk',
                          child: Text('Tuk-tuk'),
                        ),
                        DropdownMenuItem(
                          value: 'passapp',
                          child: Text('PassApp'),
                        ),
                        DropdownMenuItem(
                          value: 'remorque',
                          child: Text('Remorque'),
                        ),
                      ],
                      onChanged: _saving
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
                            enabled: !_saving,
                            decoration: InputDecoration(
                              labelText: 'License plate *',
                              errorText: _fieldErrors['vehicle_plate'],
                            ),
                            validator: (v) => (v == null || v.trim().isEmpty)
                                ? 'Required.'
                                : null,
                          ),
                        ),
                        const SizedBox(width: 12),
                        Expanded(
                          flex: 2,
                          child: DropdownButtonFormField<int>(
                            initialValue: _maxPassengers,
                            decoration: InputDecoration(
                              labelText: 'Max seats',
                              errorText: _fieldErrors['max_passengers'],
                            ),
                            items: [1, 2, 3, 4, 5, 6]
                                .map(
                                  (n) => DropdownMenuItem(
                                    value: n,
                                    child: Text('$n'),
                                  ),
                                )
                                .toList(),
                            onChanged: _saving
                                ? null
                                : (v) {
                                    if (v != null) {
                                      setState(() => _maxPassengers = v);
                                    }
                                  },
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _languages,
                      enabled: !_saving,
                      decoration: InputDecoration(
                        labelText: 'Languages spoken',
                        errorText: _fieldErrors['languages_spoken'],
                      ),
                    ),
                    const SizedBox(height: 12),
                    TextFormField(
                      controller: _bio,
                      enabled: !_saving,
                      maxLines: 3,
                      maxLength: 400,
                      decoration: InputDecoration(
                        labelText: 'Short intro / bio',
                        errorText: _fieldErrors['bio'],
                      ),
                    ),
                    const SizedBox(height: 10),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            'Vehicle photo',
                            style: TextStyle(
                              fontSize: 13,
                              fontWeight: FontWeight.w600,
                              color: Colors.grey.shade700,
                            ),
                          ),
                        ),
                        TextButton.icon(
                          onPressed: _saving
                              ? null
                              : () => _pickImage((f) => _newVehiclePhoto = f),
                          icon: const Icon(Icons.photo_camera_outlined),
                          label: const Text('Change'),
                        ),
                      ],
                    ),
                    if (_newVehiclePhoto != null)
                      ClipRRect(
                        borderRadius: BorderRadius.circular(10),
                        child: Image.memory(
                          _newVehiclePhoto!.bytes,
                          height: 140,
                          width: double.infinity,
                          fit: BoxFit.cover,
                        ),
                      )
                    else
                      AuthNetworkImage(
                        rawUrl: profile.vehiclePhotoUrl,
                        baseUrl: widget.auth.baseUrl,
                        height: 140,
                        width: double.infinity,
                        placeholderIcon: Icons.electric_rickshaw_outlined,
                      ),
                    const SizedBox(height: 16),
                    FilledButton(
                      onPressed: _saving ? null : _save,
                      child: _saving
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : const Text('Save changes'),
                    ),
                  ],
                ),
              ),
            ),
          ),
          const SizedBox(height: 12),
          Card(
            clipBehavior: Clip.antiAlias,
            child: ExpansionTile(
              leading: const Icon(Icons.lock_outline),
              title: const Text('Private verification info'),
              subtitle: const Text('Hidden from visitors (admin & you only)'),
              childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
              children: [
                ListTile(
                  dense: true,
                  contentPadding: EdgeInsets.zero,
                  title: const Text('National ID'),
                  trailing: Text(profile.nationalIdNumber),
                ),
                if (profile.licenseNumber.isNotEmpty)
                  ListTile(
                    dense: true,
                    contentPadding: EdgeInsets.zero,
                    title: const Text('Driver license'),
                    trailing: Text(profile.licenseNumber),
                  ),
                if (profile.hasIdDocument && profile.idDocumentUrl != null) ...[
                  const SizedBox(height: 8),
                  AuthNetworkImage(
                    rawUrl: profile.idDocumentUrl,
                    baseUrl: widget.auth.baseUrl,
                    token: widget.auth.token,
                    sendAuthHeader: true,
                    height: 150,
                    width: double.infinity,
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 16),
          OutlinedButton.icon(
            style: OutlinedButton.styleFrom(
              foregroundColor: const Color(0xFFDC2626),
            ),
            onPressed: _loggingOut ? null : _confirmLogout,
            icon: const Icon(Icons.logout),
            label: Text(_loggingOut ? 'Logging out…' : 'Log out'),
          ),
          const SizedBox(height: 8),
          Text(
            'Server: ${widget.auth.baseUrl}',
            textAlign: TextAlign.center,
            style: TextStyle(fontSize: 11, color: Colors.grey.shade500),
          ),
        ],
      ),
    );
  }
}

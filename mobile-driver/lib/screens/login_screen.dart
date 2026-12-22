import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:flutter/material.dart';

import '../config.dart';
import '../services/api_client.dart';
import '../services/auth_state.dart';
import '../services/locale_controller.dart';
import '../widgets/error_banner.dart';
import '../widgets/language_switcher.dart';
import 'register_screen.dart';

class LoginScreen extends StatefulWidget {
  const LoginScreen({
    super.key,
    required this.auth,
    this.localeController,
  });

  final AuthState auth;
  final LocaleController? localeController;

  @override
  State<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends State<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _usernameController = TextEditingController();
  final _passwordController = TextEditingController();
  bool _obscurePassword = true;
  bool _submitting = false;
  String? _error;
  bool _unexpectedError = false;

  @override
  void dispose() {
    _usernameController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _submitting = true;
      _error = null;
      _unexpectedError = false;
    });
    widget.auth.clearSessionNotice();
    try {
      await widget.auth.login(
        username: _usernameController.text,
        password: _passwordController.text,
      );
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } catch (_) {
      if (mounted) {
        setState(() => _unexpectedError = true);
      }
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  Future<void> _editServerUrl() async {
    final l10n = AppLocalizations.of(context);
    final controller = TextEditingController(text: widget.auth.baseUrl);
    String? dialogError;
    final saved = await showDialog<String>(
      context: context,
      builder: (context) {
        return StatefulBuilder(
          builder: (context, setLocal) => AlertDialog(
            title: Text(l10n.serverDialogTitle),
            content: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  l10n.serverDialogHelper(AppConfig.defaultBaseUrl),
                  style: Theme.of(context).textTheme.bodySmall,
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: controller,
                  keyboardType: TextInputType.url,
                  decoration: InputDecoration(
                    labelText: l10n.serverDialogUrlLabel,
                    hintText: 'http://10.0.2.2:8000',
                    errorText: dialogError,
                  ),
                ),
              ],
            ),
            actions: [
              TextButton(
                onPressed: () => Navigator.of(context).pop(''),
                child: Text(l10n.serverDialogReset),
              ),
              TextButton(
                onPressed: () => Navigator.of(context).pop(),
                child: Text(l10n.commonCancel),
              ),
              FilledButton(
                onPressed: () {
                  final val = controller.text.trim();
                  if (val.isNotEmpty &&
                      !val.startsWith('http://') &&
                      !val.startsWith('https://')) {
                    setLocal(
                      () => dialogError = l10n.serverDialogInvalidScheme,
                    );
                    return;
                  }
                  Navigator.of(context).pop(val);
                },
                child: Text(l10n.commonSave),
              ),
            ],
          ),
        );
      },
    );
    controller.dispose();
    if (saved != null) {
      await widget.auth.setBaseUrl(saved);
      if (mounted) setState(() {});
    }
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final notice = widget.auth.sessionNotice;
    final errorText = _unexpectedError ? l10n.loginUnexpectedError : _error;

    return Scaffold(
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (widget.localeController != null) ...[
                      Align(
                        alignment: AlignmentDirectional.centerEnd,
                        child: LanguageSwitcher(
                          controller: widget.localeController!,
                        ),
                      ),
                      const SizedBox(height: 12),
                    ],
                    Center(
                      child: Container(
                        width: 64,
                        height: 64,
                        decoration: BoxDecoration(
                          color: Theme.of(context).colorScheme.primary,
                          borderRadius: BorderRadius.circular(16),
                        ),
                        alignment: Alignment.center,
                        child: const Icon(
                          Icons.electric_rickshaw_rounded,
                          size: 36,
                          color: Color(0xFF18181B),
                        ),
                      ),
                    ),
                    const SizedBox(height: 16),
                    Text(
                      l10n.appTitle,
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.headlineSmall
                          ?.copyWith(fontWeight: FontWeight.w800),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      l10n.loginSubtitle,
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                        color: Colors.grey.shade600,
                      ),
                    ),
                    const SizedBox(height: 24),
                    if (notice != null && notice.isNotEmpty) ...[
                      InfoBanner(tone: BannerTone.warning, message: notice),
                      const SizedBox(height: 12),
                    ],
                    if (errorText != null) ...[
                      InfoBanner(message: errorText),
                      const SizedBox(height: 12),
                    ],
                    TextFormField(
                      controller: _usernameController,
                      enabled: !_submitting,
                      textInputAction: TextInputAction.next,
                      decoration: InputDecoration(
                        labelText: l10n.loginIdentifierLabel,
                        prefixIcon: const Icon(Icons.person_outline),
                      ),
                      validator: (v) => (v == null || v.trim().isEmpty)
                          ? l10n.loginIdentifierRequired
                          : null,
                    ),
                    const SizedBox(height: 14),
                    TextFormField(
                      controller: _passwordController,
                      enabled: !_submitting,
                      obscureText: _obscurePassword,
                      textInputAction: TextInputAction.done,
                      onFieldSubmitted: (_) => _submit(),
                      decoration: InputDecoration(
                        labelText: l10n.loginPasswordLabel,
                        prefixIcon: const Icon(Icons.lock_outline),
                        suffixIcon: IconButton(
                          tooltip: _obscurePassword
                              ? l10n.loginShowPasswordTooltip
                              : l10n.loginHidePasswordTooltip,
                          icon: Icon(
                            _obscurePassword
                                ? Icons.visibility_outlined
                                : Icons.visibility_off_outlined,
                          ),
                          onPressed: () => setState(
                            () => _obscurePassword = !_obscurePassword,
                          ),
                        ),
                      ),
                      validator: (v) => (v == null || v.isEmpty)
                          ? l10n.loginPasswordRequired
                          : null,
                    ),
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: _submitting ? null : _submit,
                      child: _submitting
                          ? const SizedBox(
                              height: 18,
                              width: 18,
                              child: CircularProgressIndicator(strokeWidth: 2),
                            )
                          : Text(l10n.loginButton),
                    ),
                    const SizedBox(height: 12),
                    OutlinedButton(
                      onPressed: _submitting
                          ? null
                          : () {
                              Navigator.of(context).push(
                                MaterialPageRoute<void>(
                                  builder: (_) => RegisterScreen(
                                    auth: widget.auth,
                                    localeController: widget.localeController,
                                  ),
                                ),
                              );
                            },
                      child: Text(l10n.loginCreateAccountButton),
                    ),
                    const SizedBox(height: 20),
                    TextButton.icon(
                      onPressed: _editServerUrl,
                      icon: const Icon(Icons.dns_outlined, size: 16),
                      label: Text(
                        l10n.serverLabel(widget.auth.baseUrl),
                        overflow: TextOverflow.ellipsis,
                        maxLines: 1,
                        style: const TextStyle(fontSize: 12),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

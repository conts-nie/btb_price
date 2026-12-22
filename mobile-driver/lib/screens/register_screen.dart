import 'dart:async';

import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:flutter/material.dart';

import '../models/models.dart';
import '../services/api_client.dart';
import '../services/auth_state.dart';
import '../services/locale_controller.dart';
import '../widgets/error_banner.dart';
import '../widgets/language_switcher.dart';
import '../widgets/telegram_verify_card.dart';

/// 2-step driver registration:
/// Step 1 — account details (validated server-side without creating a User).
/// Step 2 — Telegram 6-digit OTP verification (creates `role="driver"` + token).
class RegisterScreen extends StatefulWidget {
  const RegisterScreen({
    super.key,
    required this.auth,
    this.localeController,
  });

  final AuthState auth;
  final LocaleController? localeController;

  @override
  State<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends State<RegisterScreen> {
  final _formKey = GlobalKey<FormState>();
  final _usernameController = TextEditingController();
  final _phoneController = TextEditingController();
  final _emailController = TextEditingController();
  final _passwordController = TextEditingController();
  final _confirmController = TextEditingController();

  bool _submitting = false;
  String? _error;
  Map<String, String> _fieldErrors = const {};
  TelegramVerificationState? _verification;
  Timer? _pollTimer;

  @override
  void dispose() {
    _pollTimer?.cancel();
    _usernameController.dispose();
    _phoneController.dispose();
    _emailController.dispose();
    _passwordController.dispose();
    _confirmController.dispose();
    super.dispose();
  }

  Future<void> _startRegistration() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _submitting = true;
      _error = null;
      _fieldErrors = const {};
    });
    try {
      final state = await widget.auth.registerStart(
        username: _usernameController.text,
        phone: _phoneController.text,
        email: _emailController.text,
        password: _passwordController.text,
        language: widget.localeController?.code,
      );
      if (!mounted) return;
      setState(() => _verification = state);
      _startPolling();
    } on ApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _fieldErrors = err.fieldErrors;
        _error = err.fieldErrors.isEmpty ? err.message : null;
      });
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  void _startPolling() {
    _pollTimer?.cancel();
    _pollTimer = Timer.periodic(const Duration(seconds: 4), (_) async {
      final current = _verification;
      if (!mounted || current == null || current.codeSent || current.isExpired) {
        _pollTimer?.cancel();
        return;
      }
      if (current.registrationKey.isEmpty) return;
      try {
        final next = await widget.auth.registerStatus(current.registrationKey);
        if (!mounted) return;
        if (next.step == 'details') {
          final l10n = AppLocalizations.of(context);
          _pollTimer?.cancel();
          setState(() {
            _verification = null;
            _passwordController.clear();
            _confirmController.clear();
            _error = l10n.registerExpiredNotice;
          });
          return;
        }
        setState(() => _verification = next);
        if (next.codeSent) _pollTimer?.cancel();
      } catch (_) {
        // Ignore transient polling hiccups.
      }
    });
  }

  Future<void> _confirmCode(String code) async {
    final current = _verification;
    if (current == null || current.registrationKey.isEmpty) {
      _backToDetails(notice: AppLocalizations.of(context).registerRestartNotice);
      return;
    }
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await widget.auth.registerConfirm(
        registrationKey: current.registrationKey,
        code: code,
      );
      _pollTimer?.cancel();
      if (mounted) {
        Navigator.of(context).popUntil((route) => route.isFirst);
      }
    } on ApiException catch (err) {
      if (mounted) setState(() => _error = err.message);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  void _backToDetails({String? notice}) {
    _pollTimer?.cancel();
    _passwordController.clear();
    _confirmController.clear();
    setState(() {
      _verification = null;
      _error = notice;
      _fieldErrors = const {};
    });
  }

  @override
  Widget build(BuildContext context) {
    final l10n = AppLocalizations.of(context);
    final onVerifyStep = _verification != null;
    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.registerTitle, overflow: TextOverflow.ellipsis),
        actions: [
          if (widget.localeController != null)
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: Center(
                child: LanguageSwitcher(controller: widget.localeController!),
              ),
            ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(20),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 460),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Flexible(
                        child: _StepChip(
                          number: '1',
                          label: l10n.registerStepDetails,
                          active: !onVerifyStep,
                          done: onVerifyStep,
                        ),
                      ),
                      const SizedBox(
                        width: 24,
                        child: Divider(indent: 6, endIndent: 6),
                      ),
                      Flexible(
                        child: _StepChip(
                          number: '2',
                          label: l10n.registerStepVerify,
                          active: onVerifyStep,
                          done: false,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 18),
                  if (onVerifyStep)
                    TelegramVerifyCard(
                      state: _verification!,
                      confirming: _submitting,
                      error: _error,
                      confirmLabel: l10n.registerConfirmCreateButton,
                      onConfirm: _confirmCode,
                      onRestart: () => _backToDetails(),
                      onChangeDetails: () => _backToDetails(),
                    )
                  else
                    Form(
                      key: _formKey,
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          if (_error != null) ...[
                            InfoBanner(message: _error!),
                            const SizedBox(height: 12),
                          ],
                          TextFormField(
                            controller: _usernameController,
                            enabled: !_submitting,
                            textInputAction: TextInputAction.next,
                            decoration: InputDecoration(
                              labelText: l10n.registerUsernameLabel,
                              hintText: l10n.registerUsernameHint,
                              errorText: _fieldErrors['username'],
                            ),
                            validator: (v) => (v == null || v.trim().isEmpty)
                                ? l10n.registerUsernameRequired
                                : null,
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _phoneController,
                            enabled: !_submitting,
                            keyboardType: TextInputType.phone,
                            textInputAction: TextInputAction.next,
                            decoration: InputDecoration(
                              labelText: l10n.registerPhoneLabel,
                              hintText: '012 345 678',
                              errorText: _fieldErrors['phone'],
                            ),
                            validator: (v) => (v == null || v.trim().isEmpty)
                                ? l10n.registerPhoneRequired
                                : null,
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _emailController,
                            enabled: !_submitting,
                            keyboardType: TextInputType.emailAddress,
                            textInputAction: TextInputAction.next,
                            decoration: InputDecoration(
                              labelText: l10n.registerEmailLabel,
                              errorText: _fieldErrors['email'],
                            ),
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _passwordController,
                            enabled: !_submitting,
                            obscureText: true,
                            textInputAction: TextInputAction.next,
                            decoration: InputDecoration(
                              labelText: l10n.registerPasswordLabel,
                              helperText: l10n.registerPasswordHelper,
                              errorText: _fieldErrors['password'],
                            ),
                            validator: (v) {
                              if (v == null || v.length < 8) {
                                return l10n.registerPasswordTooShort;
                              }
                              return null;
                            },
                          ),
                          const SizedBox(height: 12),
                          TextFormField(
                            controller: _confirmController,
                            enabled: !_submitting,
                            obscureText: true,
                            textInputAction: TextInputAction.done,
                            onFieldSubmitted: (_) => _startRegistration(),
                            decoration: InputDecoration(
                              labelText: l10n.registerConfirmPasswordLabel,
                            ),
                            validator: (v) => v != _passwordController.text
                                ? l10n.registerPasswordsMismatch
                                : null,
                          ),
                          const SizedBox(height: 18),
                          FilledButton(
                            onPressed: _submitting ? null : _startRegistration,
                            child: _submitting
                                ? const SizedBox(
                                    height: 18,
                                    width: 18,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                    ),
                                  )
                                : Text(l10n.registerContinueButton),
                          ),
                          const SizedBox(height: 10),
                          Text(
                            l10n.registerFooterNote,
                            style: Theme.of(context).textTheme.bodySmall
                                ?.copyWith(color: Colors.grey.shade600),
                            textAlign: TextAlign.center,
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _StepChip extends StatelessWidget {
  const _StepChip({
    required this.number,
    required this.label,
    required this.active,
    required this.done,
  });

  final String number;
  final String label;
  final bool active;
  final bool done;

  @override
  Widget build(BuildContext context) {
    final primary = Theme.of(context).colorScheme.primary;
    final bg = done
        ? const Color(0xFF10B981)
        : (active ? primary : Colors.grey.shade300);
    final fg = done ? Colors.white : const Color(0xFF18181B);
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        CircleAvatar(
          radius: 13,
          backgroundColor: bg,
          foregroundColor: fg,
          child: done
              ? const Icon(Icons.check, size: 16)
              : Text(
                  number,
                  style: const TextStyle(
                    fontSize: 12,
                    fontWeight: FontWeight.w700,
                  ),
                ),
        ),
        const SizedBox(width: 6),
        Flexible(
          child: Text(
            label,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 13,
              fontWeight: active ? FontWeight.w700 : FontWeight.w500,
            ),
          ),
        ),
      ],
    );
  }
}

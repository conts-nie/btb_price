import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import '../models/models.dart';
import '../utils/format.dart';
import 'error_banner.dart';

/// Shared 6-digit Telegram OTP verification step used by both driver
/// registration (step 2) and legacy unverified accounts.
class TelegramVerifyCard extends StatefulWidget {
  const TelegramVerifyCard({
    super.key,
    required this.state,
    required this.onConfirm,
    this.onRestart,
    this.onChangeDetails,
    this.changeDetailsLabel = 'Edit details',
    this.confirmLabel = 'Verify code',
    this.confirming = false,
    this.error,
  });

  final TelegramVerificationState state;
  final Future<void> Function(String code) onConfirm;
  final VoidCallback? onRestart;
  final VoidCallback? onChangeDetails;
  final String changeDetailsLabel;
  final String confirmLabel;
  final bool confirming;
  final String? error;

  @override
  State<TelegramVerifyCard> createState() => _TelegramVerifyCardState();
}

class _TelegramVerifyCardState extends State<TelegramVerifyCard> {
  final _codeController = TextEditingController();
  Timer? _tick;
  String? _localError;

  @override
  void initState() {
    super.initState();
    _startTicker();
  }

  @override
  void didUpdateWidget(covariant TelegramVerifyCard oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.state.expiresAt != widget.state.expiresAt) {
      _tick?.cancel();
      _startTicker();
    }
  }

  void _startTicker() {
    if (widget.state.expiresAt == null || widget.state.isExpired) return;
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (!mounted) return;
      if (widget.state.isExpired) {
        _tick?.cancel();
      }
      setState(() {});
    });
  }

  @override
  void dispose() {
    _tick?.cancel();
    _codeController.dispose();
    super.dispose();
  }

  Future<void> _openBot() async {
    final raw = widget.state.botLink;
    if (raw.isEmpty) return;
    final uri = Uri.tryParse(raw);
    if (uri == null) return;
    final launched = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!launched && mounted) {
      setState(() {
        _localError = 'Could not open Telegram. Open this link manually: $raw';
      });
    }
  }

  Future<void> _submit() async {
    final code = _codeController.text.trim();
    if (!RegExp(r'^\d{6}$').hasMatch(code)) {
      setState(() {
        _localError = 'Enter the 6-digit code from Telegram.';
      });
      return;
    }
    setState(() => _localError = null);
    await widget.onConfirm(code);
  }

  @override
  Widget build(BuildContext context) {
    final state = widget.state;
    final expired = state.isExpired;
    final countdown = formatCountdown(state.expiresAt);
    final errorText = _localError ?? widget.error;

    return Card(
      child: Padding(
        padding: const EdgeInsets.all(16),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(
              'Verify your phone via Telegram',
              style: Theme.of(
                context,
              ).textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
            ),
            const SizedBox(height: 6),
            Text(
              'Phone: ${maskPhone(state.pendingPhone)}',
              style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
              ),
            ),
            const SizedBox(height: 4),
            Text(
              '1. Tap "Open Telegram Bot" and press Start.\n'
              '2. Share your contact in Telegram to receive a 6-digit code.\n'
              '3. Enter the code below within ${state.ttlMinutes} minutes.',
              style: Theme.of(context).textTheme.bodySmall,
            ),
            const SizedBox(height: 12),
            if (!state.botReady)
              const InfoBanner(
                tone: BannerTone.warning,
                message:
                    'Telegram bot is not configured on the server yet. Ask an admin to set TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME in backend/.env.',
              )
            else ...[
              FilledButton.icon(
                onPressed: expired || state.botLink.isEmpty ? null : _openBot,
                icon: const Icon(Icons.send_rounded),
                label: const Text('Open Telegram Bot'),
              ),
              if (state.devMode) ...[
                const SizedBox(height: 10),
                const InfoBanner(
                  tone: BannerTone.info,
                  message:
                      'Dev mode is active: tapping Start in the bot sends a test code without checking your shared phone contact.',
                ),
              ],
            ],
            const SizedBox(height: 12),
            if (expired)
              const InfoBanner(
                tone: BannerTone.warning,
                message: 'This verification code has expired. Please start again.',
              )
            else
              Row(
                children: [
                  Icon(
                    state.codeSent
                        ? Icons.mark_chat_read_outlined
                        : Icons.hourglass_bottom_rounded,
                    size: 18,
                    color: state.codeSent
                        ? const Color(0xFF059669)
                        : Colors.grey.shade600,
                  ),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      state.codeSent
                          ? 'Code sent — check Telegram!'
                          : 'Waiting for Telegram confirmation…',
                      style: TextStyle(
                        fontSize: 13,
                        fontWeight: state.codeSent
                            ? FontWeight.w600
                            : FontWeight.normal,
                        color: state.codeSent
                            ? const Color(0xFF065F46)
                            : Colors.grey.shade700,
                      ),
                    ),
                  ),
                  if (countdown.isNotEmpty)
                    Text(
                      countdown,
                      style: TextStyle(
                        fontSize: 12,
                        fontWeight: FontWeight.w600,
                        color: Colors.grey.shade700,
                      ),
                    ),
                ],
              ),
            const SizedBox(height: 14),
            TextField(
              controller: _codeController,
              enabled: !widget.confirming && !expired,
              keyboardType: TextInputType.number,
              maxLength: 6,
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 22,
                letterSpacing: 8,
                fontWeight: FontWeight.w700,
              ),
              autofillHints: const [AutofillHints.oneTimeCode],
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(
                labelText: '6-digit code',
                counterText: '',
              ),
              onSubmitted: (_) => _submit(),
            ),
            if (errorText != null && errorText.isNotEmpty) ...[
              const SizedBox(height: 10),
              InfoBanner(message: errorText),
            ],
            const SizedBox(height: 14),
            FilledButton(
              onPressed: widget.confirming || expired ? null : _submit,
              child: widget.confirming
                  ? const SizedBox(
                      height: 18,
                      width: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : Text(widget.confirmLabel),
            ),
            const SizedBox(height: 8),
            Wrap(
              alignment: WrapAlignment.spaceBetween,
              children: [
                if (widget.onRestart != null)
                  TextButton(
                    onPressed: widget.confirming ? null : widget.onRestart,
                    child: const Text('Start again'),
                  ),
                if (widget.onChangeDetails != null)
                  TextButton(
                    onPressed: widget.confirming
                        ? null
                        : widget.onChangeDetails,
                    child: Text(widget.changeDetailsLabel),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

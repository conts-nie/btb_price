import 'dart:ui';

import 'package:flutter/foundation.dart';

import 'auth_state.dart';
import 'token_storage.dart';

/// Manages the active app locale (`en` or `km`), persists the driver's choice
/// on the device, and keeps it synchronized with `User.language` on the backend.
class LocaleController extends ChangeNotifier {
  LocaleController({
    TokenStorage? storage,
    String? initialLanguage,
    Locale Function()? deviceLocaleProvider,
  }) : _storage = storage ?? SharedPreferencesTokenStorage(),
       _deviceLocaleProvider =
           deviceLocaleProvider ?? (() => PlatformDispatcher.instance.locale) {
    if (initialLanguage != null && supported.contains(initialLanguage)) {
      _locale = Locale(initialLanguage);
      _hasSavedChoice = true;
      _initialized = true;
    }
  }

  static const supported = ['en', 'km'];

  final TokenStorage _storage;
  final Locale Function() _deviceLocaleProvider;

  AuthState? _auth;
  Locale _locale = const Locale('km');
  bool _initialized = false;
  bool _hasSavedChoice = false;

  Locale get locale => _locale;
  String get code => _locale.languageCode;
  bool get initialized => _initialized;
  bool get hasSavedChoice => _hasSavedChoice;

  void attachAuth(AuthState? auth) {
    _auth = auth;
  }

  /// Resolves the startup language in priority order:
  /// 1. Language saved on device
  /// 2. Device locale if `km` or `en`
  /// 3. Khmer (`km`) default
  Future<void> load() async {
    try {
      final saved = await _storage.readLanguage();
      if (saved != null && supported.contains(saved)) {
        _locale = Locale(saved);
        _hasSavedChoice = true;
      } else {
        _hasSavedChoice = false;
        final deviceCode = _deviceLocaleProvider().languageCode.toLowerCase();
        if (supported.contains(deviceCode)) {
          _locale = Locale(deviceCode);
        } else {
          _locale = const Locale('km');
        }
      }
    } finally {
      _initialized = true;
      notifyListeners();
    }
  }

  /// Switches the active language immediately, saves it on device, and syncs
  /// it to `PATCH /api/auth/me/` when authenticated.
  Future<void> setLanguage(String code, {bool syncToServer = true}) async {
    final normalized = code.trim().toLowerCase();
    if (!supported.contains(normalized)) return;

    final changed = _locale.languageCode != normalized;
    _locale = Locale(normalized);
    _hasSavedChoice = true;
    _initialized = true;
    if (changed) {
      notifyListeners();
    }

    await _storage.writeLanguage(normalized);

    final auth = _auth;
    if (syncToServer && auth != null && auth.isAuthenticated) {
      try {
        final updated = await auth.api.updateMyLanguage(normalized);
        auth.setUser(updated);
      } catch (_) {
        // Keep the local switch silently if syncing fails.
      }
    }
  }

  /// Reconciles local and server language after login or session bootstrap:
  /// - If there is no saved local choice, adopt `user.language` when supported.
  /// - Otherwise keep the local choice and push it to the server if it differs.
  Future<void> syncWithAuthenticatedUser(AuthState auth) async {
    final user = auth.user;
    if (user == null) return;
    final serverLang = user.language.trim().toLowerCase();

    if (!_hasSavedChoice) {
      if (supported.contains(serverLang) &&
          _locale.languageCode != serverLang) {
        _locale = Locale(serverLang);
        notifyListeners();
      }
      return;
    }

    if (serverLang != _locale.languageCode) {
      try {
        final updated = await auth.api.updateMyLanguage(_locale.languageCode);
        auth.setUser(updated);
      } catch (_) {
        // Keep the local choice silently if syncing fails.
      }
    }
  }
}

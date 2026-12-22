import 'dart:ui';

import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:flutter/foundation.dart';
import 'package:http/http.dart' as http;

import '../config.dart';
import '../models/models.dart';
import 'api_client.dart';
import 'locale_controller.dart';
import 'token_storage.dart';

/// App-wide session & driver profile state backed by [ApiClient] and [TokenStorage].
class AuthState extends ChangeNotifier {
  AuthState({
    TokenStorage? storage,
    http.Client? httpClient,
    String? initialBaseUrl,
    String Function()? languageCode,
  }) : _storage = storage ?? SharedPreferencesTokenStorage(),
       _languageCode = languageCode,
       _baseUrl = AppConfig.normalizeBaseUrl(
         initialBaseUrl ?? AppConfig.defaultBaseUrl,
       ) {
    _api = ApiClient(
      baseUrl: _baseUrl,
      httpClient: httpClient,
      onUnauthorized: handleUnauthorized,
      languageCode: _currentLanguageCode,
    );
  }

  final TokenStorage _storage;
  final String Function()? _languageCode;
  LocaleController? _localeController;
  late final ApiClient _api;

  String _baseUrl;
  String? _token;
  UserModel? _user;
  DriverProfileModel? _driverProfile;
  bool _initialized = false;
  String? _sessionNotice;

  TokenStorage get storage => _storage;
  ApiClient get api => _api;
  String get baseUrl => _baseUrl;
  String? get token => _token;
  UserModel? get user => _user;
  DriverProfileModel? get driverProfile => _driverProfile;
  bool get initialized => _initialized;
  bool get isAuthenticated => _token != null && _user != null;
  String? get sessionNotice => _sessionNotice;

  void attachLocaleController(LocaleController? controller) {
    _localeController = controller;
  }

  String _currentLanguageCode() {
    final code = _localeController?.code ?? _languageCode?.call() ?? 'en';
    return (code == 'km' || code == 'en') ? code : 'en';
  }

  AppLocalizations get _l10n =>
      lookupAppLocalizations(Locale(_currentLanguageCode()));

  void clearSessionNotice() {
    if (_sessionNotice != null) {
      _sessionNotice = null;
      notifyListeners();
    }
  }

  /// Restores any saved server URL and auth token when the app starts.
  Future<void> bootstrap() async {
    try {
      final savedUrl = await _storage.readBaseUrl();
      if (savedUrl != null && savedUrl.trim().isNotEmpty) {
        _baseUrl = AppConfig.normalizeBaseUrl(savedUrl);
        _api.updateConfig(baseUrl: _baseUrl);
      }

      final savedToken = await _storage.readToken();
      if (savedToken != null && savedToken.isNotEmpty) {
        _token = savedToken;
        _api.updateConfig(token: savedToken);
        try {
          _user = await _api.getMe();
          _driverProfile = await _api.getDriverProfile();
          await _localeController?.syncWithAuthenticatedUser(this);
        } on ApiException catch (err) {
          if (err.isUnauthorized) {
            await _clearLocalSession(notice: _l10n.errorSessionExpired);
          } else {
            // Keep the token cleared if startup check fails so the driver can
            // adjust the Server URL and retry cleanly.
            _token = null;
            _user = null;
            _driverProfile = null;
            _api.updateConfig(clearToken: true);
            _sessionNotice = err.message;
          }
        }
      }
    } finally {
      _initialized = true;
      notifyListeners();
    }
  }

  Future<void> setBaseUrl(String rawUrl) async {
    final normalized = AppConfig.normalizeBaseUrl(rawUrl);
    if (normalized.isEmpty) {
      await _storage.deleteBaseUrl();
      _baseUrl = AppConfig.defaultBaseUrl;
    } else {
      await _storage.writeBaseUrl(normalized);
      _baseUrl = normalized;
    }
    _api.updateConfig(baseUrl: _baseUrl);
    notifyListeners();
  }

  Future<void> login({
    required String username,
    required String password,
  }) async {
    _sessionNotice = null;
    final res = await _api.mobileLogin(
      username: username.trim(),
      password: password,
    );
    await _applyAuthResponse(res);
  }

  Future<TelegramVerificationState> registerStart({
    required String username,
    required String phone,
    required String password,
    String email = '',
    String? language,
  }) {
    return _api.mobileRegisterStart(
      username: username.trim(),
      phone: phone.trim(),
      password: password,
      email: email.trim(),
      language: language ?? _currentLanguageCode(),
    );
  }

  Future<TelegramVerificationState> registerStatus(String registrationKey) {
    return _api.mobileRegisterStatus(registrationKey);
  }

  Future<void> registerConfirm({
    required String registrationKey,
    required String code,
  }) async {
    _sessionNotice = null;
    final res = await _api.mobileRegisterConfirm(
      registrationKey: registrationKey,
      code: code.trim(),
    );
    await _applyAuthResponse(res, skipProfileFetch: true);
  }

  Future<void> _applyAuthResponse(
    AuthResponse res, {
    bool skipProfileFetch = false,
  }) async {
    _token = res.token;
    _user = res.user;
    _api.updateConfig(token: res.token);
    await _storage.writeToken(res.token);
    if (skipProfileFetch) {
      _driverProfile = null;
    } else {
      try {
        _driverProfile = await _api.getDriverProfile();
      } catch (_) {
        _driverProfile = null;
      }
    }
    await _localeController?.syncWithAuthenticatedUser(this);
    notifyListeners();
  }

  Future<void> refreshProfile() async {
    if (!isAuthenticated) return;
    _user = await _api.getMe();
    _driverProfile = await _api.getDriverProfile();
    notifyListeners();
  }

  void setUser(UserModel user) {
    _user = user;
    notifyListeners();
  }

  void setDriverProfile(DriverProfileModel? profile) {
    _driverProfile = profile;
    notifyListeners();
  }

  Future<void> logout() async {
    if (_token != null && _token!.isNotEmpty) {
      try {
        await _api.mobileLogout();
      } catch (_) {
        // Always clear local credentials even if the server is temporarily offline.
      }
    }
    await _clearLocalSession();
    notifyListeners();
  }

  void handleUnauthorized() {
    if (_token == null && _user == null) return;
    _clearLocalSession(notice: _l10n.errorSessionExpired);
    notifyListeners();
  }

  Future<void> _clearLocalSession({String? notice}) async {
    _token = null;
    _user = null;
    _driverProfile = null;
    _sessionNotice = notice;
    _api.updateConfig(clearToken: true);
    await _storage.deleteToken();
  }
}

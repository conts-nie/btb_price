import 'package:shared_preferences/shared_preferences.dart';

/// Persistence boundary for the driver auth token and custom backend URL.
///
/// For a production app-store release, swap [SharedPreferencesTokenStorage] for
/// an encrypted keystore/keychain implementation (such as `flutter_secure_storage`)
/// without changing any caller code.
abstract class TokenStorage {
  Future<String?> readToken();
  Future<void> writeToken(String token);
  Future<void> deleteToken();

  Future<String?> readBaseUrl();
  Future<void> writeBaseUrl(String baseUrl);
  Future<void> deleteBaseUrl();
}

class SharedPreferencesTokenStorage implements TokenStorage {
  static const _tokenKey = 'btb_driver_auth_token';
  static const _baseUrlKey = 'btb_driver_api_base_url';

  @override
  Future<String?> readToken() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_tokenKey);
  }

  @override
  Future<void> writeToken(String token) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_tokenKey, token);
  }

  @override
  Future<void> deleteToken() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_tokenKey);
  }

  @override
  Future<String?> readBaseUrl() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_baseUrlKey);
  }

  @override
  Future<void> writeBaseUrl(String baseUrl) async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_baseUrlKey, baseUrl);
  }

  @override
  Future<void> deleteBaseUrl() async {
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_baseUrlKey);
  }
}

/// Simple in-memory implementation used by automated unit and widget tests.
class MemoryTokenStorage implements TokenStorage {
  MemoryTokenStorage({this.token, this.baseUrl});

  String? token;
  String? baseUrl;

  @override
  Future<String?> readToken() async => token;

  @override
  Future<void> writeToken(String value) async {
    token = value;
  }

  @override
  Future<void> deleteToken() async {
    token = null;
  }

  @override
  Future<String?> readBaseUrl() async => baseUrl;

  @override
  Future<void> writeBaseUrl(String value) async {
    baseUrl = value;
  }

  @override
  Future<void> deleteBaseUrl() async {
    baseUrl = null;
  }
}

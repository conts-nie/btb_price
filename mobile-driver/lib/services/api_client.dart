import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

import '../config.dart';
import '../models/models.dart';

class ApiException implements Exception {
  const ApiException(
    this.message, {
    this.statusCode,
    this.fieldErrors = const {},
  });

  final String message;
  final int? statusCode;
  final Map<String, String> fieldErrors;

  bool get isUnauthorized => statusCode == 401;
  bool get isNotFound => statusCode == 404;
  bool get isConflict => statusCode == 409;

  @override
  String toString() => message;
}

/// HTTP client for the shared BTB Price Guide Django REST API.
///
/// Uses DRF `TokenAuthentication` (`Authorization: Token <key>`) so the mobile
/// app never relies on browser cookies or CSRF tokens.
class ApiClient {
  ApiClient({
    required String baseUrl,
    String? token,
    http.Client? httpClient,
    this.onUnauthorized,
    this.timeout = const Duration(seconds: 20),
  }) : _baseUrl = AppConfig.normalizeBaseUrl(baseUrl),
       _token = token,
       _http = httpClient ?? http.Client();

  String _baseUrl;
  String? _token;
  final http.Client _http;
  final void Function()? onUnauthorized;
  final Duration timeout;

  String get baseUrl => _baseUrl;
  String? get token => _token;

  void updateConfig({String? baseUrl, String? token, bool clearToken = false}) {
    if (baseUrl != null) {
      _baseUrl = AppConfig.normalizeBaseUrl(baseUrl);
    }
    if (clearToken) {
      _token = null;
    } else if (token != null) {
      _token = token;
    }
  }

  Uri _uri(String path, [Map<String, String>? query]) {
    final normalizedPath = path.startsWith('/') ? path : '/$path';
    final uri = Uri.parse('$_baseUrl$normalizedPath');
    if (query == null || query.isEmpty) return uri;
    return uri.replace(queryParameters: query);
  }

  Map<String, String> _headers({bool auth = true, bool jsonBody = false}) {
    final headers = <String, String>{'Accept': 'application/json'};
    if (jsonBody) {
      headers['Content-Type'] = 'application/json';
    }
    if (auth && _token != null && _token!.isNotEmpty) {
      headers['Authorization'] = 'Token $_token';
    }
    return headers;
  }

  Future<dynamic> _send(
    Future<http.Response> Function() request, {
    required bool auth,
  }) async {
    http.Response response;
    try {
      response = await request().timeout(timeout);
    } on TimeoutException {
      throw ApiException(
        'Request timed out. Check that the server at $_baseUrl is reachable.',
      );
    } on Exception {
      throw ApiException(
        'Could not reach the server at $_baseUrl. Make sure Django is running and the Server URL is correct.',
      );
    }

    if (response.statusCode == 204) return null;

    dynamic decoded;
    if (response.bodyBytes.isNotEmpty) {
      final text = utf8.decode(response.bodyBytes, allowMalformed: true);
      try {
        decoded = jsonDecode(text);
      } catch (_) {
        decoded = null;
      }
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return decoded;
    }

    if (response.statusCode == 401 && auth) {
      onUnauthorized?.call();
    }

    throw parseApiError(response.statusCode, decoded);
  }

  Future<dynamic> _sendMultipart(http.MultipartRequest request) async {
    http.StreamedResponse streamed;
    try {
      streamed = await _http.send(request).timeout(timeout);
    } on TimeoutException {
      throw ApiException(
        'Upload timed out. Check your connection and try a smaller image.',
      );
    } on Exception {
      throw ApiException(
        'Could not reach the server at $_baseUrl. Make sure Django is running and the Server URL is correct.',
      );
    }
    final response = await http.Response.fromStream(streamed);
    if (response.statusCode == 204) return null;

    dynamic decoded;
    if (response.bodyBytes.isNotEmpty) {
      final text = utf8.decode(response.bodyBytes, allowMalformed: true);
      try {
        decoded = jsonDecode(text);
      } catch (_) {
        decoded = null;
      }
    }

    if (response.statusCode >= 200 && response.statusCode < 300) {
      return decoded;
    }

    if (response.statusCode == 401) {
      onUnauthorized?.call();
    }

    throw parseApiError(response.statusCode, decoded);
  }

  /// Extracts a human-readable message and per-field errors from a DRF payload.
  static ApiException parseApiError(int statusCode, dynamic body) {
    final fieldErrors = <String, String>{};
    String? message;

    if (body is Map<String, dynamic>) {
      if (body['detail'] != null) {
        message = body['detail'].toString();
      } else if (body['non_field_errors'] is List &&
          (body['non_field_errors'] as List).isNotEmpty) {
        message = (body['non_field_errors'] as List).first.toString();
      }

      for (final entry in body.entries) {
        if (entry.key == 'detail' || entry.key == 'non_field_errors') continue;
        final val = entry.value;
        String? first;
        if (val is List && val.isNotEmpty) {
          first = val.first.toString();
        } else if (val is String && val.trim().isNotEmpty) {
          first = val;
        }
        if (first != null) {
          fieldErrors[entry.key] = first;
          message ??= first;
        }
      }
    } else if (body is List && body.isNotEmpty) {
      message = body.first.toString();
    }

    if (statusCode == 429 && message == null) {
      message = 'Too many attempts. Please wait a moment and try again.';
    } else if (statusCode == 401 && message == null) {
      message = 'Your session expired. Please log in again.';
    }

    return ApiException(
      message ?? 'Request failed (HTTP $statusCode).',
      statusCode: statusCode,
      fieldErrors: fieldErrors,
    );
  }

  /// Picks an explicit image MIME type because Django rejects `application/octet-stream`.
  static MediaType mediaTypeForImage(UploadFile file) {
    final rawMime = file.mimeType?.toLowerCase().trim() ?? '';
    if (rawMime == 'image/jpeg' ||
        rawMime == 'image/png' ||
        rawMime == 'image/webp') {
      return MediaType.parse(rawMime);
    }
    final lower = file.filename.toLowerCase();
    if (lower.endsWith('.png')) return MediaType('image', 'png');
    if (lower.endsWith('.webp')) return MediaType('image', 'webp');
    return MediaType('image', 'jpeg');
  }

  // ----- Mobile Auth -----

  Future<AuthResponse> mobileLogin({
    required String username,
    required String password,
  }) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/auth/mobile/login/'),
        headers: _headers(auth: false, jsonBody: true),
        body: jsonEncode({'username': username, 'password': password}),
      ),
      auth: false,
    );
    final map = data as Map<String, dynamic>;
    return AuthResponse(
      token: map['token'].toString(),
      user: UserModel.fromJson(map['user'] as Map<String, dynamic>),
    );
  }

  Future<void> mobileLogout() async {
    await _send(
      () => _http.post(
        _uri('/api/auth/mobile/logout/'),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
  }

  Future<TelegramVerificationState> mobileRegisterStart({
    required String username,
    required String phone,
    required String password,
    String email = '',
    String language = 'en',
  }) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/auth/mobile/register/start/'),
        headers: _headers(auth: false, jsonBody: true),
        body: jsonEncode({
          'username': username,
          'phone': phone,
          'password': password,
          'email': email,
          'language': language,
        }),
      ),
      auth: false,
    );
    return TelegramVerificationState.fromJson(data as Map<String, dynamic>);
  }

  Future<TelegramVerificationState> mobileRegisterStatus(
    String registrationKey,
  ) async {
    final data = await _send(
      () => _http.get(
        _uri('/api/auth/mobile/register/status/', {'key': registrationKey}),
        headers: _headers(auth: false),
      ),
      auth: false,
    );
    return TelegramVerificationState.fromJson(
      data as Map<String, dynamic>,
      fallbackKey: registrationKey,
    );
  }

  Future<AuthResponse> mobileRegisterConfirm({
    required String registrationKey,
    required String code,
  }) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/auth/mobile/register/confirm/'),
        headers: _headers(auth: false, jsonBody: true),
        body: jsonEncode({'registration_key': registrationKey, 'code': code}),
      ),
      auth: false,
    );
    final map = data as Map<String, dynamic>;
    return AuthResponse(
      token: map['token'].toString(),
      user: UserModel.fromJson(map['user'] as Map<String, dynamic>),
    );
  }

  Future<UserModel> getMe() async {
    final data = await _send(
      () => _http.get(_uri('/api/auth/me/'), headers: _headers(auth: true)),
      auth: true,
    );
    return UserModel.fromJson(data as Map<String, dynamic>);
  }

  // ----- Existing-account phone verification (for legacy unverified accounts) -----

  Future<TelegramVerificationState> getPhoneVerificationStatus() async {
    final data = await _send(
      () => _http.get(
        _uri('/api/auth/verify-phone/'),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
    return TelegramVerificationState.fromJson(data as Map<String, dynamic>);
  }

  Future<TelegramVerificationState> startPhoneVerification({
    String? phone,
  }) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/auth/verify-phone/start/'),
        headers: _headers(auth: true, jsonBody: true),
        body: jsonEncode(phone != null ? {'phone': phone} : <String, dynamic>{}),
      ),
      auth: true,
    );
    return TelegramVerificationState.fromJson(data as Map<String, dynamic>);
  }

  Future<UserModel> confirmPhoneVerification(String code) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/auth/verify-phone/confirm/'),
        headers: _headers(auth: true, jsonBody: true),
        body: jsonEncode({'code': code}),
      ),
      auth: true,
    );
    final map = data as Map<String, dynamic>;
    return UserModel.fromJson(map['user'] as Map<String, dynamic>);
  }

  // ----- Driver Profile & Onboarding -----

  /// Returns `null` when the logged-in user has not applied as a driver yet (404).
  Future<DriverProfileModel?> getDriverProfile() async {
    try {
      final data = await _send(
        () => _http.get(
          _uri('/api/bookings/driver/profile/'),
          headers: _headers(auth: true),
        ),
        auth: true,
      );
      return DriverProfileModel.fromJson(data as Map<String, dynamic>);
    } on ApiException catch (err) {
      if (err.isNotFound) return null;
      rethrow;
    }
  }

  Future<DriverProfileModel> applyAsDriver({
    required String displayName,
    required String vehicleType,
    required String vehiclePlate,
    required int maxPassengers,
    required String nationalIdNumber,
    String bio = '',
    String languagesSpoken = '',
    String licenseNumber = '',
    UploadFile? avatar,
    UploadFile? vehiclePhoto,
    UploadFile? idDocumentPhoto,
  }) async {
    final request = http.MultipartRequest(
      'POST',
      _uri('/api/bookings/driver/apply/'),
    );
    request.headers.addAll(_headers(auth: true));
    request.fields.addAll({
      'display_name': displayName,
      'bio': bio,
      'languages_spoken': languagesSpoken,
      'vehicle_type': vehicleType,
      'vehicle_plate': vehiclePlate,
      'max_passengers': maxPassengers.toString(),
      'national_id_number': nationalIdNumber,
      'license_number': licenseNumber,
    });
    _attachImage(request, 'avatar', avatar);
    _attachImage(request, 'vehicle_photo', vehiclePhoto);
    _attachImage(request, 'id_document_photo', idDocumentPhoto);

    final data = await _sendMultipart(request);
    return DriverProfileModel.fromJson(data as Map<String, dynamic>);
  }

  Future<DriverProfileModel> updateDriverProfile({
    String? displayName,
    String? bio,
    String? languagesSpoken,
    String? vehicleType,
    String? vehiclePlate,
    int? maxPassengers,
    bool? isAcceptingBookings,
    UploadFile? avatar,
    UploadFile? vehiclePhoto,
  }) async {
    if (avatar != null || vehiclePhoto != null) {
      final request = http.MultipartRequest(
        'PATCH',
        _uri('/api/bookings/driver/profile/'),
      );
      request.headers.addAll(_headers(auth: true));
      if (displayName != null) request.fields['display_name'] = displayName;
      if (bio != null) request.fields['bio'] = bio;
      if (languagesSpoken != null) {
        request.fields['languages_spoken'] = languagesSpoken;
      }
      if (vehicleType != null) request.fields['vehicle_type'] = vehicleType;
      if (vehiclePlate != null) request.fields['vehicle_plate'] = vehiclePlate;
      if (maxPassengers != null) {
        request.fields['max_passengers'] = maxPassengers.toString();
      }
      if (isAcceptingBookings != null) {
        request.fields['is_accepting_bookings'] = isAcceptingBookings
            .toString();
      }
      _attachImage(request, 'avatar', avatar);
      _attachImage(request, 'vehicle_photo', vehiclePhoto);
      final data = await _sendMultipart(request);
      return DriverProfileModel.fromJson(data as Map<String, dynamic>);
    }

    final payload = <String, dynamic>{};
    if (displayName != null) payload['display_name'] = displayName;
    if (bio != null) payload['bio'] = bio;
    if (languagesSpoken != null) payload['languages_spoken'] = languagesSpoken;
    if (vehicleType != null) payload['vehicle_type'] = vehicleType;
    if (vehiclePlate != null) payload['vehicle_plate'] = vehiclePlate;
    if (maxPassengers != null) payload['max_passengers'] = maxPassengers;
    if (isAcceptingBookings != null) {
      payload['is_accepting_bookings'] = isAcceptingBookings;
    }

    final data = await _send(
      () => _http.patch(
        _uri('/api/bookings/driver/profile/'),
        headers: _headers(auth: true, jsonBody: true),
        body: jsonEncode(payload),
      ),
      auth: true,
    );
    return DriverProfileModel.fromJson(data as Map<String, dynamic>);
  }

  void _attachImage(
    http.MultipartRequest request,
    String field,
    UploadFile? file,
  ) {
    if (file == null) return;
    request.files.add(
      http.MultipartFile.fromBytes(
        field,
        file.bytes,
        filename: file.filename,
        contentType: mediaTypeForImage(file),
      ),
    );
  }

  // ----- Destinations & Blocked Slots -----

  Future<List<DestinationModel>> getDestinations() async {
    final data = await _send(
      () => _http.get(
        _uri('/api/bookings/destinations/'),
        headers: _headers(auth: false),
      ),
      auth: false,
    );
    final list = data is List ? data : <dynamic>[];
    return list
        .whereType<Map<String, dynamic>>()
        .map(DestinationModel.fromJson)
        .toList();
  }

  Future<List<DriverDestinationModel>> setDriverDestinations(
    List<DriverDestinationInput> entries,
  ) async {
    final data = await _send(
      () => _http.put(
        _uri('/api/bookings/driver/destinations/'),
        headers: _headers(auth: true, jsonBody: true),
        body: jsonEncode({
          'destinations': entries.map((e) => e.toJson()).toList(),
        }),
      ),
      auth: true,
    );
    final list = data is List ? data : <dynamic>[];
    return list
        .whereType<Map<String, dynamic>>()
        .map(DriverDestinationModel.fromJson)
        .toList();
  }

  Future<List<BlockedSlotModel>> getBlockedSlots() async {
    final data = await _send(
      () => _http.get(
        _uri('/api/bookings/driver/blocked-slots/'),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
    final list = data is List ? data : <dynamic>[];
    return list
        .whereType<Map<String, dynamic>>()
        .map(BlockedSlotModel.fromJson)
        .toList();
  }

  Future<BlockedSlotModel> createBlockedSlot({
    required DateTime startAt,
    required DateTime endAt,
    String reason = '',
  }) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/bookings/driver/blocked-slots/'),
        headers: _headers(auth: true, jsonBody: true),
        body: jsonEncode({
          'start_at': startAt.toUtc().toIso8601String(),
          'end_at': endAt.toUtc().toIso8601String(),
          'reason': reason,
        }),
      ),
      auth: true,
    );
    return BlockedSlotModel.fromJson(data as Map<String, dynamic>);
  }

  Future<void> deleteBlockedSlot(int id) async {
    await _send(
      () => _http.delete(
        _uri('/api/bookings/driver/blocked-slots/$id/'),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
  }

  // ----- Bookings -----

  Future<PaginatedBookings> getDriverBookings({
    String? status,
    int page = 1,
  }) async {
    final query = <String, String>{'page': page.toString()};
    if (status != null && status.isNotEmpty) {
      query['status'] = status;
    }
    final data = await _send(
      () => _http.get(
        _uri('/api/bookings/driver/bookings/', query),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
    if (data is Map<String, dynamic>) {
      final rawResults = data['results'] is List
          ? data['results'] as List
          : <dynamic>[];
      return PaginatedBookings(
        count: (data['count'] as num?)?.toInt() ?? rawResults.length,
        hasNext: data['next'] != null,
        results: rawResults
            .whereType<Map<String, dynamic>>()
            .map(BookingModel.fromJson)
            .toList(),
      );
    }
    return const PaginatedBookings(count: 0, hasNext: false, results: []);
  }

  Future<BookingModel> getBookingDetail(int id) async {
    final data = await _send(
      () => _http.get(
        _uri('/api/bookings/$id/'),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
    return BookingModel.fromJson(data as Map<String, dynamic>);
  }

  Future<BookingModel> acceptBooking(
    int id, {
    required int quotedFareRiel,
    String driverNote = '',
  }) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/bookings/$id/accept/'),
        headers: _headers(auth: true, jsonBody: true),
        body: jsonEncode({
          'quoted_fare_riel': quotedFareRiel,
          'driver_note': driverNote,
        }),
      ),
      auth: true,
    );
    return BookingModel.fromJson(data as Map<String, dynamic>);
  }

  Future<BookingModel> rejectBooking(int id, {String reason = ''}) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/bookings/$id/reject/'),
        headers: _headers(auth: true, jsonBody: true),
        body: jsonEncode({'reason': reason}),
      ),
      auth: true,
    );
    return BookingModel.fromJson(data as Map<String, dynamic>);
  }

  Future<BookingModel> completeBooking(int id) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/bookings/$id/complete/'),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
    return BookingModel.fromJson(data as Map<String, dynamic>);
  }

  Future<BookingModel> cancelBooking(int id, {String reason = ''}) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/bookings/$id/cancel/'),
        headers: _headers(auth: true, jsonBody: true),
        body: jsonEncode({'reason': reason}),
      ),
      auth: true,
    );
    return BookingModel.fromJson(data as Map<String, dynamic>);
  }

  // ----- Notifications -----

  Future<int> getMyUnreadNotificationCount() async {
    final data = await _send(
      () => _http.get(
        _uri('/api/notifications/my-unread-count/'),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
    if (data is Map<String, dynamic>) {
      return (data['unread_count'] as num?)?.toInt() ?? 0;
    }
    return 0;
  }

  Future<NotificationFeed> getNotifications({int limit = 30}) async {
    final data = await _send(
      () => _http.get(
        _uri('/api/notifications/', {'limit': limit.toString()}),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
    if (data is Map<String, dynamic>) {
      final raw = data['results'] is List ? data['results'] as List : <dynamic>[];
      return NotificationFeed(
        unreadCount: (data['unread_count'] as num?)?.toInt() ?? 0,
        results: raw
            .whereType<Map<String, dynamic>>()
            .map(NotificationModel.fromJson)
            .toList(),
      );
    }
    return const NotificationFeed(unreadCount: 0, results: []);
  }

  Future<int> markNotificationRead(int id) async {
    final data = await _send(
      () => _http.post(
        _uri('/api/notifications/$id/read/'),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
    if (data is Map<String, dynamic>) {
      return (data['unread_count'] as num?)?.toInt() ?? 0;
    }
    return 0;
  }

  Future<void> markAllNotificationsRead() async {
    await _send(
      () => _http.post(
        _uri('/api/notifications/read-all/'),
        headers: _headers(auth: true),
      ),
      auth: true,
    );
  }
}

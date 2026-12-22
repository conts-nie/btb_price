import 'dart:convert';
import 'dart:typed_data';

import 'package:btb_driver/config.dart';
import 'package:btb_driver/models/models.dart';
import 'package:btb_driver/services/api_client.dart';
import 'package:btb_driver/utils/format.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('Formatting helpers', () {
    test('formatRiel inserts thousands separators', () {
      expect(formatRiel(null), '—');
      expect(formatRiel(500), '500៛');
      expect(formatRiel(40000), '40,000៛');
      expect(formatRiel(1250000), '1,250,000៛');
    });

    test('formatTimeString and formatDurationMinutes format cleanly', () {
      expect(formatTimeString('09:30:00'), '09:30');
      expect(formatTimeString('8:05'), '08:05');
      expect(formatDurationMinutes(45), '45 min');
      expect(formatDurationMinutes(120), '2 hr');
      expect(formatDurationMinutes(150), '2 hr 30 min');
    });

    test('formatCountdown reports remaining time or Expired', () {
      final now = DateTime.utc(2026, 12, 16, 10, 0, 0);
      expect(
        formatCountdown(now.add(const Duration(minutes: 5, seconds: 9)), now: now),
        '5m 09s',
      );
      expect(
        formatCountdown(now.subtract(const Duration(seconds: 1)), now: now),
        'Expired',
      );
    });

    test('maskPhone and resolveMediaUrl normalize cleanly', () {
      expect(maskPhone('+85512345678'), '+855 ••• ••678');
      expect(AppConfig.normalizeBaseUrl('http://10.0.2.2:8000///'), 'http://10.0.2.2:8000');
      expect(
        resolveMediaUrl('/media/drivers/a.jpg', 'http://10.0.2.2:8000/'),
        'http://10.0.2.2:8000/media/drivers/a.jpg',
      );
      expect(
        resolveMediaUrl('https://cdn.example.com/a.jpg', 'http://10.0.2.2:8000'),
        'https://cdn.example.com/a.jpg',
      );
      expect(resolveMediaUrl('', 'http://10.0.2.2:8000'), isNull);
    });
  });

  group('ApiClient helpers & HTTP contract', () {
    test('parseApiError extracts detail and DRF field errors', () {
      final detailErr = ApiClient.parseApiError(400, {'detail': 'Invalid login'});
      expect(detailErr.message, 'Invalid login');
      expect(detailErr.fieldErrors, isEmpty);

      final fieldErr = ApiClient.parseApiError(400, {
        'phone': ['Already registered.'],
        'password': ['Too short.'],
      });
      expect(fieldErr.fieldErrors['phone'], 'Already registered.');
      expect(fieldErr.fieldErrors['password'], 'Too short.');
      expect(fieldErr.message, 'Already registered.');
    });

    test('mediaTypeForImage uses explicit image MIME types', () {
      final bytes = Uint8List.fromList([1, 2, 3]);
      expect(
        ApiClient.mediaTypeForImage(UploadFile(filename: 'id.png', bytes: bytes)).mimeType,
        'image/png',
      );
      expect(
        ApiClient.mediaTypeForImage(UploadFile(filename: 'tuk.webp', bytes: bytes)).mimeType,
        'image/webp',
      );
      expect(
        ApiClient.mediaTypeForImage(UploadFile(filename: 'photo.jpg', bytes: bytes)).mimeType,
        'image/jpeg',
      );
    });

    test('sends Token header, returns null on 404 profile, and calls onUnauthorized on 401', () async {
      var unauthorizedCalls = 0;
      String? capturedAuthHeader;

      final mock = MockClient((request) async {
        capturedAuthHeader = request.headers['Authorization'];
        if (request.url.path == '/api/notifications/my-unread-count/') {
          return http.Response(jsonEncode({'unread_count': 3, 'badge': '3'}), 200);
        }
        if (request.url.path == '/api/bookings/driver/profile/') {
          return http.Response(jsonEncode({'detail': 'Not found.'}), 404);
        }
        if (request.url.path == '/api/bookings/driver/bookings/') {
          return http.Response.bytes(
            utf8.encode(
              jsonEncode({
                'count': 1,
                'next': null,
                'previous': null,
                'results': [
                  {
                    'id': 42,
                    'status': 'pending',
                    'destination': 1,
                    'destination_name_en': 'Bamboo Train',
                    'destination_name_km': 'ណូរី',
                    'visitor_name': 'Alice',
                    'pickup_location': 'Classy Hotel',
                    'pickup_area_name': 'Battambang City',
                    'travel_date': '2026-12-20',
                    'pickup_time': '09:00:00',
                    'duration_minutes': 120,
                    'passenger_count': 2,
                    'visitor_message': 'Two backpacks',
                    'quoted_fare_riel': null,
                    'agreed_fare_riel': null,
                    'driver_note': '',
                    'visitor_phone': '',
                  },
                ],
              }),
            ),
            200,
            headers: {'content-type': 'application/json; charset=utf-8'},
          );
        }
        return http.Response(jsonEncode({'detail': 'Invalid token.'}), 401);
      });

      final api = ApiClient(
        baseUrl: 'http://localhost:8000',
        token: 'secret-token',
        httpClient: mock,
        onUnauthorized: () => unauthorizedCalls++,
      );

      final unread = await api.getMyUnreadNotificationCount();
      expect(unread, 3);
      expect(capturedAuthHeader, 'Token secret-token');

      final profile = await api.getDriverProfile();
      expect(profile, isNull);

      final bookings = await api.getDriverBookings(status: 'pending');
      expect(bookings.count, 1);
      expect(bookings.hasNext, isFalse);
      expect(bookings.results.single.destinationNameEn, 'Bamboo Train');
      expect(bookings.results.single.visitorPhone, isEmpty);

      await expectLater(api.getMe(), throwsA(isA<ApiException>()));
      expect(unauthorizedCalls, 1);
    });
  });
}

import 'dart:convert';
import 'dart:typed_data';
import 'dart:ui';

import 'package:btb_driver/config.dart';
import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:btb_driver/models/models.dart';
import 'package:btb_driver/services/api_client.dart';
import 'package:btb_driver/utils/format.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  final l10nEn = lookupAppLocalizations(const Locale('en'));
  final l10nKm = lookupAppLocalizations(const Locale('km'));

  group('Formatting helpers', () {
    test('formatRiel inserts thousands separators', () {
      expect(formatRiel(null), '—');
      expect(formatRiel(500), '500៛');
      expect(formatRiel(40000), '40,000៛');
      expect(formatRiel(1250000), '1,250,000៛');
    });

    test('formatTimeString and formatDurationMinutes format cleanly in EN and KM', () {
      expect(formatTimeString('09:30:00'), '09:30');
      expect(formatTimeString('8:05'), '08:05');

      expect(formatDurationMinutes(45, l10nEn), '45 min');
      expect(formatDurationMinutes(120, l10nEn), '2 hr');
      expect(formatDurationMinutes(150, l10nEn), '2 hr 30 min');

      expect(formatDurationMinutes(45, l10nKm), '45 នាទី');
      expect(formatDurationMinutes(120, l10nKm), '2 ម៉ោង');
      expect(formatDurationMinutes(150, l10nKm), '2 ម៉ោង 30 នាទី');
    });

    test('formatCountdown reports remaining time or Expired in EN and KM', () {
      final now = DateTime.utc(2026, 12, 16, 10, 0, 0);
      expect(
        formatCountdown(
          now.add(const Duration(minutes: 5, seconds: 9)),
          l10nEn,
          now: now,
        ),
        '5m 09s',
      );
      expect(
        formatCountdown(
          now.subtract(const Duration(seconds: 1)),
          l10nEn,
          now: now,
        ),
        'Expired',
      );

      expect(
        formatCountdown(
          now.add(const Duration(minutes: 5, seconds: 9)),
          l10nKm,
          now: now,
        ),
        '5 នាទី 09 វិ.',
      );
      expect(
        formatCountdown(
          now.add(const Duration(hours: 2, minutes: 15)),
          l10nKm,
          now: now,
        ),
        '2 ម៉ោង 15 នាទី',
      );
      expect(
        formatCountdown(
          now.subtract(const Duration(seconds: 1)),
          l10nKm,
          now: now,
        ),
        'ផុតកំណត់',
      );
    });

    test('relativeTime and vehicleTypeLabel localize cleanly in EN and KM', () {
      final now = DateTime.utc(2026, 12, 16, 10, 0, 0);
      expect(
        relativeTime(now.subtract(const Duration(seconds: 10)), l10nEn, now: now),
        'Just now',
      );
      expect(
        relativeTime(now.subtract(const Duration(minutes: 7)), l10nEn, now: now),
        '7m ago',
      );
      expect(
        relativeTime(now.subtract(const Duration(hours: 3)), l10nEn, now: now),
        '3h ago',
      );
      expect(
        relativeTime(now.subtract(const Duration(days: 2)), l10nEn, now: now),
        '2d ago',
      );

      expect(
        relativeTime(now.subtract(const Duration(seconds: 10)), l10nKm, now: now),
        'ឥឡូវនេះ',
      );
      expect(
        relativeTime(now.subtract(const Duration(minutes: 7)), l10nKm, now: now),
        '7 នាទីមុន',
      );
      expect(
        relativeTime(now.subtract(const Duration(hours: 3)), l10nKm, now: now),
        '3 ម៉ោងមុន',
      );
      expect(
        relativeTime(now.subtract(const Duration(days: 2)), l10nKm, now: now),
        '2 ថ្ងៃមុន',
      );

      expect(vehicleTypeLabel('tuk_tuk', l10nEn), 'Tuk-tuk');
      expect(vehicleTypeLabel('passapp', l10nEn), 'PassApp');
      expect(vehicleTypeLabel('remorque', l10nEn), 'Remorque');

      expect(vehicleTypeLabel('tuk_tuk', l10nKm), 'តុកតុក');
      expect(vehicleTypeLabel('passapp', l10nKm), 'PassApp');
      expect(vehicleTypeLabel('remorque', l10nKm), 'រ៉ឺម៉ក');
    });

    test('maskPhone and resolveMediaUrl normalize cleanly', () {
      expect(maskPhone('+85512345678'), '+855 ••• ••678');
      expect(
        AppConfig.normalizeBaseUrl('http://10.0.2.2:8000///'),
        'http://10.0.2.2:8000',
      );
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

      final rateLimitKm = ApiClient.parseApiError(429, null, l10n: l10nKm);
      expect(rateLimitKm.message, l10nKm.errorTooManyAttempts);
    });

    test('mediaTypeForImage uses explicit image MIME types', () {
      final bytes = Uint8List.fromList([1, 2, 3]);
      expect(
        ApiClient.mediaTypeForImage(
          UploadFile(filename: 'id.png', bytes: bytes),
        ).mimeType,
        'image/png',
      );
      expect(
        ApiClient.mediaTypeForImage(
          UploadFile(filename: 'tuk.webp', bytes: bytes),
        ).mimeType,
        'image/webp',
      );
      expect(
        ApiClient.mediaTypeForImage(
          UploadFile(filename: 'photo.jpg', bytes: bytes),
        ).mimeType,
        'image/jpeg',
      );
    });

    test(
      'sends Token and Accept-Language headers, returns null on 404 profile, and calls onUnauthorized on 401',
      () async {
        var unauthorizedCalls = 0;
        String? capturedAuthHeader;
        String? capturedLangHeader;

        final mock = MockClient((request) async {
          capturedAuthHeader = request.headers['Authorization'];
          capturedLangHeader = request.headers['Accept-Language'];
          if (request.url.path == '/api/notifications/my-unread-count/') {
            return http.Response(
              jsonEncode({'unread_count': 3, 'badge': '3'}),
              200,
            );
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
          languageCode: () => 'km',
          onUnauthorized: () => unauthorizedCalls++,
        );

        final unread = await api.getMyUnreadNotificationCount();
        expect(unread, 3);
        expect(capturedAuthHeader, 'Token secret-token');
        expect(capturedLangHeader, 'km');

        final profile = await api.getDriverProfile();
        expect(profile, isNull);

        final bookings = await api.getDriverBookings(status: 'pending');
        expect(bookings.count, 1);
        expect(bookings.hasNext, isFalse);
        expect(bookings.results.single.destinationNameEn, 'Bamboo Train');
        expect(bookings.results.single.visitorPhone, isEmpty);

        await expectLater(api.getMe(), throwsA(isA<ApiException>()));
        expect(unauthorizedCalls, 1);
      },
    );

    test(
      'setDriverDestinations sends expected_version, reads X-Destinations-Version, and reports 409 conflict',
      () async {
        Map<String, dynamic>? capturedBody;
        var returnConflict = false;

        final mock = MockClient((req) async {
          if (req.url.path == '/api/bookings/driver/destinations/' &&
              req.method == 'PUT') {
            capturedBody = jsonDecode(req.body) as Map<String, dynamic>;
            if (returnConflict) {
              return http.Response.bytes(
                utf8.encode(
                  jsonEncode({
                    'detail': 'Your destination routes were updated elsewhere.',
                    'destinations_version': 4,
                    'destinations': [],
                  }),
                ),
                409,
                headers: const {
                  'content-type': 'application/json; charset=utf-8',
                },
              );
            }
            return http.Response.bytes(
              utf8.encode(
                jsonEncode([
                  {
                    'destination': 1,
                    'destination_name_en': 'Bamboo Train',
                    'destination_name_km': 'ណូរី',
                    'estimated_duration_minutes': 150,
                    'custom_duration_minutes': 150,
                    'default_fare_riel': 45000,
                  },
                ]),
              ),
              200,
              headers: const {
                'content-type': 'application/json; charset=utf-8',
                'x-destinations-version': '3',
              },
            );
          }
          return http.Response('{}', 404);
        });

        final api = ApiClient(
          baseUrl: 'http://localhost:8000',
          token: 'secret-token',
          httpClient: mock,
        );

        final saved = await api.setDriverDestinations(
          const [
            DriverDestinationInput(
              destinationId: 1,
              defaultFareRiel: 45000,
              estimatedDurationMinutes: 150,
            ),
          ],
          expectedVersion: 2,
        );
        expect(capturedBody?['expected_version'], 2);
        expect(
          (capturedBody?['destinations'] as List).first['estimated_duration_minutes'],
          150,
        );
        expect(saved.destinationsVersion, 3);
        expect(saved.destinations.single.destinationId, 1);
        expect(saved.destinations.single.customDurationMinutes, 150);

        returnConflict = true;
        await expectLater(
          api.setDriverDestinations(
            const [DriverDestinationInput(destinationId: 1)],
            expectedVersion: 2,
          ),
          throwsA(
            isA<ApiException>()
                .having((e) => e.isConflict, 'isConflict', isTrue)
                .having(
                  (e) => e.body?['destinations_version'],
                  'body version',
                  4,
                ),
          ),
        );
      },
    );

    test(
      'destination request endpoints send USD price and location without GPS coordinates, list, and delete cleanly',
      () async {
        Map<String, dynamic>? posted;
        var deleted = false;

        final mock = MockClient((req) async {
          if (req.url.path == '/api/catalog/areas/' && req.method == 'GET') {
            return http.Response(
              jsonEncode([
                {'id': 2, 'name': 'Banan', 'type': 'district'},
              ]),
              200,
            );
          }
          if (req.url.path == '/api/bookings/driver/destination-requests/' &&
              req.method == 'POST') {
            posted = jsonDecode(req.body) as Map<String, dynamic>;
            return http.Response.bytes(
              utf8.encode(
                jsonEncode({
                  'id': 77,
                  'name_en': posted?['name_en'],
                  'name_km': posted?['name_km'],
                  'area': 2,
                  'area_name': 'Banan',
                  'address': posted?['address'],
                  'latitude': null,
                  'longitude': null,
                  'estimated_fare_riel': 50000,
                  'estimated_price_usd': '12.50',
                  'estimated_duration_minutes': 150,
                  'driver_note': posted?['driver_note'],
                  'status': 'pending',
                  'review_note': '',
                }),
              ),
              201,
              headers: const {'content-type': 'application/json; charset=utf-8'},
            );
          }
          if (req.url.path == '/api/bookings/driver/destination-requests/77/' &&
              req.method == 'DELETE') {
            deleted = true;
            return http.Response('', 204);
          }
          return http.Response('{}', 404);
        });

        final api = ApiClient(
          baseUrl: 'http://localhost:8000',
          token: 'secret-token',
          httpClient: mock,
        );

        final areas = await api.getAreas();
        expect(areas.single.name, 'Banan');

        final created = await api.createDestinationRequest(
          nameEn: 'Banan Vineyard',
          areaId: 2,
          address: 'Banan Road',
          estimatedDurationMinutes: 150,
          estimatedPriceUsd: '12.50',
          driverNote: 'Afternoon tour',
        );
        expect(posted?['estimated_price_usd'], '12.50');
        expect(posted?.containsKey('latitude'), isFalse);
        expect(posted?.containsKey('longitude'), isFalse);
        expect(created.status, 'pending');
        expect(created.estimatedPriceUsd, '12.50');

        await api.deleteDestinationRequest(77);
        expect(deleted, isTrue);
      },
    );
  });
}

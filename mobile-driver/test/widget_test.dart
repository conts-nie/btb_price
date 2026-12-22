import 'dart:convert';

import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:btb_driver/main.dart';
import 'package:btb_driver/screens/register_screen.dart';
import 'package:btb_driver/services/auth_state.dart';
import 'package:btb_driver/services/token_storage.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

http.Response _json(Object body, [int status = 200]) => http.Response.bytes(
  utf8.encode(jsonEncode(body)),
  status,
  headers: const {'content-type': 'application/json; charset=utf-8'},
);

Map<String, dynamic> _driverUserJson() => {
  'id': 7,
  'username': 'sokha',
  'email': '',
  'phone': '+85512345678',
  'phone_verified': true,
  'language': 'en',
  'role': 'driver',
  'is_moderator': false,
  'is_driver': true,
  'is_approved_driver': true,
};

Map<String, dynamic> _driverProfileJson({String status = 'approved'}) => {
  'id': 3,
  'user': 7,
  'username': 'sokha',
  'phone': '+85512345678',
  'phone_verified': true,
  'display_name': 'Sokha Tuk-Tuk',
  'avatar_url': null,
  'bio': 'Friendly driver',
  'languages_spoken': 'Khmer, English',
  'vehicle_type': 'tuk_tuk',
  'vehicle_plate': 'BTB 1A-2345',
  'vehicle_photo_url': null,
  'max_passengers': 4,
  'national_id_number': '012345678',
  'license_number': '',
  'has_id_document': false,
  'id_document_url': null,
  'approval_status': status,
  'reviewed_by_username': '',
  'reviewed_at': null,
  'review_note': '',
  'is_accepting_bookings': true,
  'destinations': [
    {
      'destination': 1,
      'destination_name_en': 'Bamboo Train',
      'destination_name_km': 'ណូរី',
      'estimated_duration_minutes': 120,
      'default_fare_riel': 45000,
    },
  ],
};

Map<String, dynamic> _bookingJson({
  int id = 11,
  String status = 'pending',
  int? quotedFare,
  int? agreedFare,
  String visitorPhone = '',
}) => {
  'id': id,
  'status': status,
  'destination': 1,
  'destination_name_en': 'Bamboo Train',
  'destination_name_km': 'ណូរី',
  'visitor_name': 'Dara',
  'pickup_location': 'Maisons Wat Kor',
  'pickup_area_name': 'Wat Kor',
  'travel_date': '2026-12-22',
  'pickup_time': '08:30:00',
  'duration_minutes': 120,
  'passenger_count': 2,
  'visitor_message': 'Please wait at lobby',
  'quoted_fare_riel': quotedFare,
  'agreed_fare_riel': agreedFare,
  'driver_note': '',
  'visitor_phone': visitorPhone,
  'expires_at': status == 'pending' || status == 'accepted'
      ? DateTime.now()
            .add(const Duration(minutes: 25))
            .toUtc()
            .toIso8601String()
      : null,
  'cancelled_by_role': '',
  'cancellation_reason': '',
  'created_at': DateTime.now().toUtc().toIso8601String(),
};

/// Advances animations and async microtasks without hanging on countdown timers.
Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

void main() {
  testWidgets('unauthenticated user sees LoginScreen', (tester) async {
    final auth = AuthState(
      storage: MemoryTokenStorage(language: 'en'),
      httpClient: MockClient((_) async => _json({})),
      initialBaseUrl: 'http://localhost:8000',
    );
    await tester.pumpWidget(
      BtbDriverApp(authState: auth, pollInterval: Duration.zero),
    );
    await _settle(tester);

    expect(find.text('BTB Driver'), findsOneWidget);
    expect(find.text('Log in'), findsOneWidget);
    expect(find.text('Create driver account'), findsOneWidget);
  });

  testWidgets('pending driver is gated at Application Under Review', (
    tester,
  ) async {
    final mock = MockClient((req) async {
      if (req.url.path == '/api/auth/me/') {
        return _json(_driverUserJson());
      }
      if (req.url.path == '/api/bookings/driver/profile/') {
        return _json(_driverProfileJson(status: 'pending'));
      }
      return _json({}, 404);
    });

    final auth = AuthState(
      storage: MemoryTokenStorage(token: 'tok', language: 'en'),
      httpClient: mock,
      initialBaseUrl: 'http://localhost:8000',
    );
    await tester.pumpWidget(
      BtbDriverApp(authState: auth, pollInterval: Duration.zero),
    );
    await _settle(tester);

    expect(find.text('Application Under Review'), findsOneWidget);
    expect(find.text('Check approval status'), findsOneWidget);
  });

  testWidgets(
    'approved driver views pending booking (phone hidden), accepts with default fare, and sees phone only when confirmed',
    (tester) async {
      var acceptedPayload = <String, dynamic>{};
      var booking = _bookingJson(status: 'pending');

      final mock = MockClient((req) async {
        final path = req.url.path;
        if (path == '/api/auth/me/') return _json(_driverUserJson());
        if (path == '/api/bookings/driver/profile/') {
          return _json(_driverProfileJson());
        }
        if (path == '/api/notifications/my-unread-count/') {
          return _json({'unread_count': 2});
        }
        if (path == '/api/notifications/') {
          return _json({'unread_count': 0, 'results': []});
        }
        if (path == '/api/bookings/destinations/' ||
            path == '/api/bookings/driver/blocked-slots/') {
          return _json([]);
        }
        if (path == '/api/bookings/driver/bookings/') {
          final status = req.url.queryParameters['status'];
          if (status == 'pending' && booking['status'] == 'pending') {
            return _json({
              'count': 1,
              'next': null,
              'results': [booking],
            });
          }
          if (status == 'confirmed') {
            return _json({
              'count': 1,
              'next': null,
              'results': [
                _bookingJson(
                  id: 12,
                  status: 'confirmed',
                  quotedFare: 40000,
                  agreedFare: 40000,
                  visitorPhone: '+85599888777',
                ),
              ],
            });
          }
          return _json({'count': 0, 'next': null, 'results': []});
        }
        if (path == '/api/bookings/11/' && req.method == 'GET') {
          return _json(booking);
        }
        if (path == '/api/bookings/11/accept/' && req.method == 'POST') {
          acceptedPayload = jsonDecode(req.body) as Map<String, dynamic>;
          booking = _bookingJson(
            status: 'accepted',
            quotedFare: acceptedPayload['quoted_fare_riel'] as int?,
          );
          return _json(booking);
        }
        if (path == '/api/bookings/12/' && req.method == 'GET') {
          return _json(
            _bookingJson(
              id: 12,
              status: 'confirmed',
              quotedFare: 40000,
              agreedFare: 40000,
              visitorPhone: '+85599888777',
            ),
          );
        }
        return _json({}, 404);
      });

      final auth = AuthState(
        storage: MemoryTokenStorage(token: 'tok', language: 'en'),
        httpClient: mock,
        initialBaseUrl: 'http://localhost:8000',
      );
      await tester.pumpWidget(
        BtbDriverApp(authState: auth, pollInterval: Duration.zero),
      );
      await _settle(tester);

      // Pending tab displays the booking card.
      expect(find.text('Bamboo Train'), findsOneWidget);
      await tester.tap(find.text('Bamboo Train'));
      await _settle(tester);

      // Phone is hidden before confirmation.
      expect(find.text('+85599888777'), findsNothing);
      expect(find.text('Call'), findsNothing);

      // Open Accept dialog; default fare (45000) is pre-filled.
      await tester.ensureVisible(find.text('Accept & Quote Fare'));
      await _settle(tester);
      await tester.tap(find.text('Accept & Quote Fare'));
      await _settle(tester);
      expect(find.text('45000'), findsOneWidget);

      await tester.tap(find.text('Send quote'));
      await _settle(tester);

      expect(acceptedPayload['quoted_fare_riel'], 45000);
      expect(find.text('45,000៛'), findsOneWidget);
      expect(find.text('Accepted'), findsWidgets);

      // Return to inbox, open Confirmed tab, verify phone is unlocked.
      await tester.pageBack();
      await _settle(tester);
      await tester.tap(find.textContaining('Confirmed'));
      await _settle(tester);
      await tester.tap(find.text('Bamboo Train'));
      await _settle(tester);

      expect(find.text('+85599888777'), findsOneWidget);
      expect(find.text('Call'), findsOneWidget);
    },
  );

  testWidgets(
    'RegisterScreen blocks mismatched passwords and moves to Telegram step 2',
    (tester) async {
      final mock = MockClient((req) async {
        if (req.url.path == '/api/auth/mobile/register/start/' &&
            req.method == 'POST') {
          return _json({
            'step': 'verify',
            'registration_key': 'reg-key-123',
            'pending_phone': '+85512345678',
            'bot_ready': true,
            'bot_link': 'https://t.me/btb_test_bot?start=abc',
            'has_active_verification': true,
            'code_sent': false,
            'expires_at': DateTime.now()
                .add(const Duration(minutes: 10))
                .toUtc()
                .toIso8601String(),
            'ttl_minutes': 10,
            'dev_mode': true,
          }, 201);
        }
        return _json({});
      });

      final auth = AuthState(
        storage: MemoryTokenStorage(language: 'en'),
        httpClient: mock,
        initialBaseUrl: 'http://localhost:8000',
      );
      await tester.pumpWidget(
        MaterialApp(
          locale: const Locale('en'),
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          home: RegisterScreen(auth: auth),
        ),
      );
      await _settle(tester);

      final fields = find.byType(TextFormField);
      await tester.enterText(fields.at(0), 'New Driver');
      await tester.enterText(fields.at(1), '012345678');
      await tester.enterText(fields.at(3), 'StrongPass!123');
      await tester.enterText(fields.at(4), 'Different!123');
      await tester.ensureVisible(find.text('Continue & verify phone'));
      await _settle(tester);
      await tester.tap(find.text('Continue & verify phone'));
      await _settle(tester);

      expect(find.text('Passwords do not match.'), findsOneWidget);

      await tester.enterText(fields.at(4), 'StrongPass!123');
      await tester.ensureVisible(find.text('Continue & verify phone'));
      await _settle(tester);
      await tester.tap(find.text('Continue & verify phone'));
      await _settle(tester);

      expect(find.text('Open Telegram Bot'), findsOneWidget);
      expect(find.textContaining('+855 ••• ••678'), findsOneWidget);
      expect(find.textContaining('Dev mode is active'), findsOneWidget);

      // Invalid short OTP is blocked client-side.
      await tester.enterText(find.byType(TextField).last, '123');
      await tester.ensureVisible(find.text('Confirm & create account'));
      await _settle(tester);
      await tester.tap(find.text('Confirm & create account'));
      await _settle(tester);
      expect(
        find.text('Enter the 6-digit code from Telegram.'),
        findsOneWidget,
      );
    },
  );

  testWidgets(
    'AvailabilityScreen sends expected_version and reloads routes on 409 conflict',
    (tester) async {
      var serverVersion = 1;
      var serverDestinations = [
        {
          'destination': 1,
          'destination_name_en': 'Bamboo Train',
          'destination_name_km': 'ណូរី',
          'estimated_duration_minutes': 120,
          'default_fare_riel': 45000,
        },
      ];
      final putPayloads = <Map<String, dynamic>>[];
      var forceFirstConflict = true;

      final mock = MockClient((req) async {
        final path = req.url.path;
        if (path == '/api/auth/me/') return _json(_driverUserJson());
        if (path == '/api/bookings/driver/profile/') {
          final p = _driverProfileJson();
          p['destinations_version'] = serverVersion;
          p['destinations'] = serverDestinations;
          return _json(p);
        }
        if (path == '/api/notifications/my-unread-count/') {
          return _json({'unread_count': 0});
        }
        if (path == '/api/notifications/') {
          return _json({'unread_count': 0, 'results': []});
        }
        if (path == '/api/bookings/driver/bookings/') {
          return _json({'count': 0, 'next': null, 'results': []});
        }
        if (path == '/api/bookings/driver/blocked-slots/') {
          return _json([]);
        }
        if (path == '/api/bookings/destinations/') {
          return _json([
            {
              'id': 1,
              'name_en': 'Bamboo Train',
              'name_km': 'ណូរី',
              'area_name': 'Battambang City',
              'estimated_duration_minutes': 120,
              'suggested_fare_riel': 40000,
              'photo_url': null,
            },
            {
              'id': 2,
              'name_en': 'Wat Banan',
              'name_km': 'វត្តបាណន់',
              'area_name': 'Banan',
              'estimated_duration_minutes': 180,
              'suggested_fare_riel': 70000,
              'photo_url': null,
            },
          ]);
        }
        if (path == '/api/bookings/driver/destinations/' &&
            req.method == 'PUT') {
          final body = jsonDecode(req.body) as Map<String, dynamic>;
          putPayloads.add(body);
          if (forceFirstConflict) {
            forceFirstConflict = false;
            serverVersion = 2;
            serverDestinations = [
              ...serverDestinations,
              {
                'destination': 2,
                'destination_name_en': 'Wat Banan',
                'destination_name_km': 'វត្តបាណន់',
                'estimated_duration_minutes': 180,
                'default_fare_riel': 70000,
              },
            ];
            return _json({
              'detail': 'Your destination routes were updated elsewhere.',
              'destinations_version': serverVersion,
              'destinations': serverDestinations,
            }, 409);
          }
          serverVersion = 3;
          return http.Response.bytes(
            utf8.encode(jsonEncode(serverDestinations)),
            200,
            headers: const {
              'content-type': 'application/json; charset=utf-8',
              'x-destinations-version': '3',
            },
          );
        }
        return _json({}, 404);
      });

      final auth = AuthState(
        storage: MemoryTokenStorage(token: 'tok', language: 'en'),
        httpClient: mock,
        initialBaseUrl: 'http://localhost:8000',
      );
      await tester.pumpWidget(
        BtbDriverApp(authState: auth, pollInterval: Duration.zero),
      );
      await _settle(tester);

      // Open Routes tab
      await tester.tap(find.text('Routes'));
      await _settle(tester);
      expect(find.text('Bamboo Train'), findsOneWidget);
      expect(find.text('Wat Banan'), findsOneWidget);

      // First save hits 409 conflict -> sends expected_version=1, reloads version 2 + notice
      await tester.tap(find.text('Save routes'));
      await _settle(tester);

      expect(putPayloads.first['expected_version'], 1);
      expect(auth.driverProfile?.destinationsVersion, 2);
      expect(
        find.textContaining('Your routes were updated elsewhere'),
        findsOneWidget,
      );

      // Second save sends refreshed expected_version=2 -> succeeds and updates version to 3
      await tester.tap(find.text('Save routes'));
      await _settle(tester);

      expect(putPayloads.last['expected_version'], 2);
      expect(auth.driverProfile?.destinationsVersion, 3);
    },
  );

  testWidgets(
    'AvailabilityScreen lets approved driver submit a destination suggestion and displays statuses',
    (tester) async {
      Map<String, dynamic>? createdPayload;
      final requests = <Map<String, dynamic>>[
        {
          'id': 50,
          'name_en': 'Old Request',
          'name_km': '',
          'area': 1,
          'area_name': 'Banan',
          'address': 'Banan Road',
          'estimated_fare_riel': 40000,
          'estimated_price_usd': '10.00',
          'estimated_duration_minutes': 120,
          'status': 'rejected',
          'review_note': 'Duplicate location.',
        },
      ];

      final mock = MockClient((req) async {
        final path = req.url.path;
        if (path == '/api/auth/me/') return _json(_driverUserJson());
        if (path == '/api/bookings/driver/profile/') {
          return _json(_driverProfileJson());
        }
        if (path == '/api/notifications/my-unread-count/') {
          return _json({'unread_count': 0});
        }
        if (path == '/api/notifications/') {
          return _json({'unread_count': 0, 'results': []});
        }
        if (path == '/api/bookings/driver/bookings/') {
          return _json({'count': 0, 'next': null, 'results': []});
        }
        if (path == '/api/bookings/driver/blocked-slots/') {
          return _json([]);
        }
        if (path == '/api/bookings/destinations/') {
          return _json([]);
        }
        if (path == '/api/catalog/areas/') {
          return _json([
            {'id': 1, 'name': 'Banan', 'type': 'district'},
          ]);
        }
        if (path == '/api/bookings/driver/destination-requests/' &&
            req.method == 'GET') {
          return _json(requests);
        }
        if (path == '/api/bookings/driver/destination-requests/' &&
            req.method == 'POST') {
          createdPayload = jsonDecode(req.body) as Map<String, dynamic>;
          final created = {
            'id': 51,
            'name_en': createdPayload?['name_en'],
            'name_km': '',
            'area': 1,
            'area_name': 'Banan',
            'address': createdPayload?['address'],
            'estimated_fare_riel': 60000,
            'estimated_price_usd': createdPayload?['estimated_price_usd'],
            'estimated_duration_minutes':
                createdPayload?['estimated_duration_minutes'],
            'status': 'pending',
            'review_note': '',
          };
          requests.insert(0, created);
          return _json(created, 201);
        }
        return _json({}, 404);
      });

      final auth = AuthState(
        storage: MemoryTokenStorage(token: 'tok', language: 'en'),
        httpClient: mock,
        initialBaseUrl: 'http://localhost:8000',
      );
      await tester.pumpWidget(
        BtbDriverApp(authState: auth, pollInterval: Duration.zero),
      );
      await _settle(tester);

      await tester.tap(find.text('Routes'));
      await _settle(tester);

      expect(find.text('Old Request'), findsOneWidget);
      expect(find.text('Admin note: Duplicate location.'), findsOneWidget);

      await tester.dragUntilVisible(
        find.text('Suggest new'),
        find.byType(ListView).last,
        const Offset(0, -200),
      );
      await _settle(tester);
      await tester.tap(find.text('Suggest new'));
      await _settle(tester);

      // Fill required fields in the dialog (no latitude/longitude inputs present)
      expect(find.textContaining('Latitude'), findsNothing);
      expect(find.textContaining('Longitude'), findsNothing);
      final dialogFields = find.descendant(
        of: find.byType(AlertDialog),
        matching: find.byType(TextField),
      );
      expect(dialogFields, findsNWidgets(7));
      await tester.enterText(dialogFields.at(0), 'Kamping Puoy');
      await tester.enterText(dialogFields.at(2), 'Banan Reservoir Road');
      await tester.enterText(dialogFields.at(4), '15');

      await tester.tap(find.text('Submit request'));
      await _settle(tester);

      expect(createdPayload?['name_en'], 'Kamping Puoy');
      expect(createdPayload?['address'], 'Banan Reservoir Road');
      expect(createdPayload?['estimated_price_usd'], '15.00');
      expect(createdPayload?.containsKey('latitude'), isFalse);
      expect(createdPayload?.containsKey('longitude'), isFalse);
      expect(find.text('Kamping Puoy'), findsOneWidget);
      expect(find.text('Pending'), findsWidgets);
    },
  );

  testWidgets(
    'AvailabilityScreen lets another approved driver select an approved destination with independent fare and duration',
    (tester) async {
      Map<String, dynamic>? savedPayload;

      final mock = MockClient((req) async {
        final path = req.url.path;
        if (path == '/api/auth/me/') return _json(_driverUserJson());
        if (path == '/api/bookings/driver/profile/') {
          return _json(_driverProfileJson());
        }
        if (path == '/api/notifications/my-unread-count/') {
          return _json({'unread_count': 0});
        }
        if (path == '/api/notifications/') {
          return _json({'unread_count': 0, 'results': []});
        }
        if (path == '/api/bookings/driver/bookings/') {
          return _json({'count': 0, 'next': null, 'results': []});
        }
        if (path == '/api/bookings/driver/blocked-slots/') {
          return _json([]);
        }
        if (path == '/api/catalog/areas/') {
          return _json([
            {'id': 1, 'name': 'Banan', 'type': 'district'},
          ]);
        }
        if (path == '/api/bookings/driver/destination-requests/') {
          return _json([]);
        }
        if (path == '/api/bookings/destinations/') {
          return _json([
            {
              'id': 9,
              'name_en': 'Banan Vineyard',
              'name_km': 'ចំការទំពាំងបាយជូរ',
              'description_en': 'Approved attraction',
              'area': 1,
              'area_name': 'Banan',
              'estimated_duration_minutes': 140,
              'suggested_fare_riel': 60000,
              'is_active': true,
              'driver_count': 1,
            },
          ]);
        }
        if (path == '/api/bookings/driver/destinations/' &&
            req.method == 'PUT') {
          savedPayload = jsonDecode(req.body) as Map<String, dynamic>;
          return http.Response.bytes(
            utf8.encode(
              jsonEncode([
                {
                  'destination': 9,
                  'destination_name_en': 'Banan Vineyard',
                  'destination_name_km': 'ចំការទំពាំងបាយជូរ',
                  'estimated_duration_minutes': 180,
                  'custom_duration_minutes': 180,
                  'default_fare_riel': 72000,
                },
              ]),
            ),
            200,
            headers: const {
              'content-type': 'application/json; charset=utf-8',
              'x-destinations-version': '1',
            },
          );
        }
        return _json({}, 404);
      });

      final auth = AuthState(
        storage: MemoryTokenStorage(token: 'tok', language: 'en'),
        httpClient: mock,
        initialBaseUrl: 'http://localhost:8000',
      );
      await tester.pumpWidget(
        BtbDriverApp(authState: auth, pollInterval: Duration.zero),
      );
      await _settle(tester);

      await tester.tap(find.text('Routes'));
      await _settle(tester);

      expect(find.text('Banan Vineyard'), findsOneWidget);
      await tester.tap(find.byType(CheckboxListTile));
      await _settle(tester);

      final fields = find.byType(TextField);
      await tester.enterText(fields.at(0), '72000');
      await tester.enterText(fields.at(1), '180');

      await tester.tap(find.text('Save routes'));
      await _settle(tester);

      final sentList = (savedPayload?['destinations'] as List<dynamic>)
          .cast<Map<String, dynamic>>();
      final vineyardEntry = sentList.firstWhere(
        (item) => item['destination'] == 9,
      );
      expect(vineyardEntry['default_fare_riel'], 72000);
      expect(vineyardEntry['estimated_duration_minutes'], 180);
      expect(
        auth.driverProfile?.customDurationForDestination(9),
        180,
      );
    },
  );
}

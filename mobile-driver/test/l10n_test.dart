import 'dart:convert';
import 'dart:io';

import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:btb_driver/main.dart';
import 'package:btb_driver/services/api_client.dart';
import 'package:btb_driver/services/auth_state.dart';
import 'package:btb_driver/services/locale_controller.dart';
import 'package:btb_driver/services/token_storage.dart';
import 'package:btb_driver/utils/format.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

http.Response _json(Object body, [int status = 200]) => http.Response.bytes(
  utf8.encode(jsonEncode(body)),
  status,
  headers: const {'content-type': 'application/json; charset=utf-8'},
);

Map<String, dynamic> _driverUserJson({String language = 'en'}) => {
  'id': 7,
  'username': 'sokha',
  'email': '',
  'phone': '+85512345678',
  'phone_verified': true,
  'language': language,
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
  'quoted_fare_riel': status == 'confirmed' ? 40000 : null,
  'agreed_fare_riel': status == 'confirmed' ? 40000 : null,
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

Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 8; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// Extracts top-level ICU placeholder names (`{name}` and `{name, plural, ...}`).
Set<String> _extractPlaceholders(String template) {
  final names = <String>{};
  var depth = 0;
  var i = 0;
  while (i < template.length) {
    final ch = template[i];
    if (ch == '{') {
      depth++;
      if (depth == 1) {
        final start = i + 1;
        var j = start;
        while (j < template.length &&
            template[j] != '}' &&
            template[j] != ',') {
          j++;
        }
        final candidate = template.substring(start, j).trim();
        if (candidate.isNotEmpty) {
          names.add(candidate);
        }
      }
    } else if (ch == '}') {
      if (depth > 0) depth--;
    }
    i++;
  }
  return names;
}

void main() {
  group('ARB parity and completeness', () {
    test('app_en.arb and app_km.arb have identical keys, placeholders, and non-empty values', () {
      final enFile = File('lib/l10n/app_en.arb');
      final kmFile = File('lib/l10n/app_km.arb');
      expect(enFile.existsSync(), isTrue);
      expect(kmFile.existsSync(), isTrue);

      final enMap = jsonDecode(enFile.readAsStringSync()) as Map<String, dynamic>;
      final kmMap = jsonDecode(kmFile.readAsStringSync()) as Map<String, dynamic>;

      final enKeys = enMap.keys
          .where((k) => !k.startsWith('@'))
          .toSet();
      final kmKeys = kmMap.keys
          .where((k) => !k.startsWith('@'))
          .toSet();

      expect(kmKeys, equals(enKeys));

      for (final key in enKeys) {
        final enVal = enMap[key] as String;
        final kmVal = kmMap[key] as String;
        expect(enVal.trim(), isNotEmpty, reason: 'Empty EN value for $key');
        expect(kmVal.trim(), isNotEmpty, reason: 'Empty KM value for $key');

        final meta = enMap['@$key'] as Map<String, dynamic>?;
        expect(meta, isNotNull, reason: 'Missing @$key metadata in app_en.arb');
        expect(
          (meta?['description'] as String? ?? '').trim(),
          isNotEmpty,
          reason: 'Missing description for @$key',
        );

        final enPlaceholders = _extractPlaceholders(enVal);
        final kmPlaceholders = _extractPlaceholders(kmVal);
        expect(
          kmPlaceholders,
          equals(enPlaceholders),
          reason: 'Placeholder mismatch for $key',
        );
      }
    });
  });

  group('LocaleController startup, sync, and persistence', () {
    test('startup precedence: saved > supported device locale > km fallback', () async {
      // Unsupported device locale falls back to km.
      final fallback = LocaleController(
        storage: MemoryTokenStorage(),
        deviceLocaleProvider: () => const Locale('fr'),
      );
      await fallback.load();
      expect(fallback.code, 'km');
      expect(fallback.hasSavedChoice, isFalse);

      // Supported device locale (en) is used when nothing is saved.
      final deviceEn = LocaleController(
        storage: MemoryTokenStorage(),
        deviceLocaleProvider: () => const Locale('en'),
      );
      await deviceEn.load();
      expect(deviceEn.code, 'en');
      expect(deviceEn.hasSavedChoice, isFalse);

      // Saved local choice wins over device locale.
      final savedKm = LocaleController(
        storage: MemoryTokenStorage(language: 'km'),
        deviceLocaleProvider: () => const Locale('en'),
      );
      await savedKm.load();
      expect(savedKm.code, 'km');
      expect(savedKm.hasSavedChoice, isTrue);
    });

    test('login adopts user.language when there is no saved local choice', () async {
      final storage = MemoryTokenStorage();
      final locale = LocaleController(
        storage: storage,
        deviceLocaleProvider: () => const Locale('en'),
      );
      await locale.load();
      expect(locale.code, 'en');

      final mock = MockClient((req) async {
        if (req.url.path == '/api/auth/mobile/login/') {
          return _json({'token': 'tok-1', 'user': _driverUserJson(language: 'km')});
        }
        if (req.url.path == '/api/bookings/driver/profile/') {
          return _json(_driverProfileJson());
        }
        return _json({}, 404);
      });

      final auth = AuthState(
        storage: storage,
        httpClient: mock,
        initialBaseUrl: 'http://localhost:8000',
      );
      auth.attachLocaleController(locale);
      locale.attachAuth(auth);

      await auth.login(username: 'sokha', password: 'secret');
      expect(locale.code, 'km');
    });

    test('logging out keeps the saved language preference', () async {
      final storage = MemoryTokenStorage(token: 'tok-1', language: 'km');
      final mock = MockClient((req) async {
        if (req.url.path == '/api/auth/mobile/logout/') {
          return http.Response('', 204);
        }
        return _json({});
      });
      final auth = AuthState(
        storage: storage,
        httpClient: mock,
        initialBaseUrl: 'http://localhost:8000',
      );

      await auth.logout();
      expect(await storage.readToken(), isNull);
      expect(await storage.readLanguage(), 'km');
    });

    test('every ApiClient request carries Accept-Language matching active locale', () async {
      var activeLang = 'km';
      final observedHeaders = <String, String?>{};

      final mock = MockClient((req) async {
        observedHeaders['${req.method} ${req.url.path}'] =
            req.headers['Accept-Language'];
        if (req.url.path == '/api/bookings/destinations/') {
          return _json([]);
        }
        if (req.url.path == '/api/auth/me/') {
          return _json(_driverUserJson(language: activeLang));
        }
        return _json({'token': 't', 'user': _driverUserJson(language: activeLang)});
      });

      final api = ApiClient(
        baseUrl: 'http://localhost:8000',
        token: 'tok',
        httpClient: mock,
        languageCode: () => activeLang,
      );

      await api.getDestinations();
      await api.getMe();
      await api.mobileLogin(username: 'sokha', password: 'pw');

      expect(observedHeaders['GET /api/bookings/destinations/'], 'km');
      expect(observedHeaders['GET /api/auth/me/'], 'km');
      expect(observedHeaders['POST /api/auth/mobile/login/'], 'km');

      activeLang = 'en';
      await api.updateMyLanguage('en');
      expect(observedHeaders['PATCH /api/auth/me/'], 'en');
    });
  });

  group('Formatters and ICU plurals', () {
    test('plurals and format helpers produce expected English and Khmer strings', () {
      final en = lookupAppLocalizations(const Locale('en'));
      final km = lookupAppLocalizations(const Locale('km'));

      expect(en.bookingsVisitorPax('Dara', 1), 'Dara · 1 pax');
      expect(en.bookingsVisitorPax('Dara', 3), 'Dara · 3 pax');
      expect(km.bookingsVisitorPax('Dara', 1), 'Dara · 1 នាក់');
      expect(km.bookingsVisitorPax('Dara', 3), 'Dara · 3 នាក់');

      expect(en.bookingPassengerSummary('Dara', 1), 'Dara · 1 passenger');
      expect(en.bookingPassengerSummary('Dara', 4), 'Dara · 4 passengers');
      expect(km.bookingPassengerSummary('Dara', 4), 'Dara · អ្នកដំណើរ 4 នាក់');

      expect(en.availabilityRoutesSaved(1), 'Saved 1 destination route.');
      expect(en.availabilityRoutesSaved(3), 'Saved 3 destination routes.');
      expect(km.availabilityRoutesSaved(3), 'បានរក្សាទុកផ្លូវគោលដៅចំនួន 3។');

      final now = DateTime.utc(2026, 12, 22, 12, 0);
      expect(formatDurationMinutes(90, en), '1 hr 30 min');
      expect(formatDurationMinutes(90, km), '1 ម៉ោង 30 នាទី');
      expect(
        relativeTime(now.subtract(const Duration(minutes: 5)), en, now: now),
        '5m ago',
      );
      expect(
        relativeTime(now.subtract(const Duration(minutes: 5)), km, now: now),
        '5 នាទីមុន',
      );
    });
  });

  group('Localized UI flows', () {
    testWidgets(
      'starting with language km shows Khmer nav labels, StatusBadge, and Khmer destination name without overflow at 360dp / 1.3x',
      (tester) async {
        tester.view.physicalSize = const Size(360, 740);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(() {
          tester.view.resetPhysicalSize();
          tester.view.resetDevicePixelRatio();
        });

        final mock = MockClient((req) async {
          final path = req.url.path;
          if (path == '/api/auth/me/') {
            return _json(_driverUserJson(language: 'km'));
          }
          if (path == '/api/bookings/driver/profile/') {
            return _json(_driverProfileJson());
          }
          if (path == '/api/notifications/my-unread-count/') {
            return _json({'unread_count': 1});
          }
          if (path == '/api/notifications/') {
            return _json({
              'unread_count': 1,
              'results': [
                {
                  'id': 1,
                  'kind': 'booking_requested',
                  'title': 'New booking request',
                  'message': 'Dara requested Bamboo Train',
                  'booking_id': 11,
                  'is_read': false,
                  'created_at': DateTime.now().toUtc().toIso8601String(),
                },
              ],
            });
          }
          if (path == '/api/bookings/destinations/') {
            return _json([
              {
                'id': 1,
                'name_en': 'Bamboo Train',
                'name_km': 'ណូរី',
                'estimated_duration_minutes': 120,
                'suggested_fare_riel': 40000,
              },
            ]);
          }
          if (path == '/api/bookings/driver/blocked-slots/') {
            return _json([]);
          }
          if (path == '/api/bookings/driver/bookings/') {
            if (req.url.queryParameters['status'] == 'pending') {
              return _json({
                'count': 1,
                'next': null,
                'results': [_bookingJson(status: 'pending')],
              });
            }
            return _json({'count': 0, 'next': null, 'results': []});
          }
          return _json({}, 404);
        });

        final storage = MemoryTokenStorage(token: 'tok', language: 'km');
        final auth = AuthState(
          storage: storage,
          httpClient: mock,
          initialBaseUrl: 'http://localhost:8000',
        );

        await tester.pumpWidget(
          MediaQuery(
            data: const MediaQueryData(
              size: Size(360, 740),
              textScaler: TextScaler.linear(1.3),
            ),
            child: BtbDriverApp(authState: auth, pollInterval: Duration.zero),
          ),
        );
        await _settle(tester);

        // Khmer navigation labels.
        expect(find.text('ការកក់'), findsWidgets);
        expect(find.text('ផ្លូវ'), findsOneWidget);
        expect(find.text('ការជូនដំណឹង'), findsOneWidget);
        expect(find.text('ប្រវត្តិរូប'), findsOneWidget);

        // Khmer StatusBadge and Khmer destination name.
        expect(find.text('កំពុងរង់ចាំ'), findsWidgets);
        expect(find.text('ណូរី'), findsWidgets);
        expect(tester.takeException(), isNull);

        // Visit every tab at 360dp / 1.3x scale and ensure zero overflow errors.
        await tester.tap(find.text('ផ្លូវ'));
        await _settle(tester);
        expect(tester.takeException(), isNull);

        await tester.tap(find.text('ការជូនដំណឹង'));
        await _settle(tester);
        expect(tester.takeException(), isNull);

        await tester.tap(find.text('ប្រវត្តិរូប'));
        await _settle(tester);
        expect(tester.takeException(), isNull);
      },
    );

    testWidgets(
      'tapping switcher on LoginScreen updates strings immediately, saves km, and keeps typed username',
      (tester) async {
        final storage = MemoryTokenStorage(language: 'en');
        final auth = AuthState(
          storage: storage,
          httpClient: MockClient((_) async => _json({})),
          initialBaseUrl: 'http://localhost:8000',
        );

        await tester.pumpWidget(
          BtbDriverApp(authState: auth, pollInterval: Duration.zero),
        );
        await _settle(tester);

        expect(find.text('Log in'), findsOneWidget);
        final usernameField = find.byType(TextFormField).first;
        await tester.enterText(usernameField, 'sokha_driver');
        await tester.pump();

        await tester.tap(find.text('ខ្មែរ'));
        await _settle(tester);

        expect(find.text('ចូល'), findsOneWidget);
        expect(find.text('បង្កើតគណនីអ្នកបើកបរ'), findsOneWidget);
        expect(await storage.readLanguage(), 'km');
        expect(find.text('sokha_driver'), findsOneWidget);
      },
    );

    testWidgets(
      'switching language on ProfileScreen PATCHes /api/auth/me/ and keeps local switch on server error',
      (tester) async {
        final patchedBodies = <Map<String, dynamic>>[];
        var failNextPatch = false;

        final mock = MockClient((req) async {
          final path = req.url.path;
          if (path == '/api/auth/me/' && req.method == 'GET') {
            return _json(_driverUserJson(language: 'en'));
          }
          if (path == '/api/auth/me/' && req.method == 'PATCH') {
            final body = jsonDecode(req.body) as Map<String, dynamic>;
            patchedBodies.add(body);
            if (failNextPatch) {
              return _json({'detail': 'Server error'}, 500);
            }
            return _json(
              _driverUserJson(language: body['language'] as String),
            );
          }
          if (path == '/api/bookings/driver/profile/') {
            return _json(_driverProfileJson());
          }
          if (path == '/api/notifications/my-unread-count/') {
            return _json({'unread_count': 0});
          }
          if (path == '/api/notifications/') {
            return _json({'unread_count': 0, 'results': []});
          }
          if (path == '/api/bookings/destinations/' ||
              path == '/api/bookings/driver/blocked-slots/') {
            return _json([]);
          }
          if (path == '/api/bookings/driver/bookings/') {
            return _json({'count': 0, 'next': null, 'results': []});
          }
          return _json({}, 404);
        });

        final storage = MemoryTokenStorage(token: 'tok', language: 'en');
        final auth = AuthState(
          storage: storage,
          httpClient: mock,
          initialBaseUrl: 'http://localhost:8000',
        );

        await tester.pumpWidget(
          BtbDriverApp(authState: auth, pollInterval: Duration.zero),
        );
        await _settle(tester);

        // Open Profile tab.
        await tester.tap(find.text('Profile'));
        await _settle(tester);

        // Scroll to the Language card and switch to Khmer.
        await tester.dragUntilVisible(
          find.text('ខ្មែរ'),
          find.byType(ListView).last,
          const Offset(0, -250),
        );
        await _settle(tester);
        await tester.tap(find.text('ខ្មែរ'));
        await _settle(tester);

        expect(patchedBodies, hasLength(1));
        expect(patchedBodies.first['language'], 'km');
        expect(auth.user?.language, 'km');
        expect(await storage.readLanguage(), 'km');
        expect(find.text('ប្រវត្តិរូបអ្នកបើកបរ'), findsOneWidget);

        // Now fail the server PATCH when switching back to English: local switch must still stick.
        failNextPatch = true;
        await tester.tap(find.text('EN'));
        await _settle(tester);

        expect(patchedBodies, hasLength(2));
        expect(patchedBodies.last['language'], 'en');
        expect(await storage.readLanguage(), 'en');
        expect(find.text('Driver Profile'), findsOneWidget);
      },
    );

    testWidgets(
      'registerStart posts the currently active language code',
      (tester) async {
        Map<String, dynamic>? postedBody;
        String? acceptLanguage;

        final mock = MockClient((req) async {
          if (req.url.path == '/api/auth/mobile/register/start/' &&
              req.method == 'POST') {
            postedBody = jsonDecode(req.body) as Map<String, dynamic>;
            acceptLanguage = req.headers['Accept-Language'];
            return _json({
              'step': 'verify',
              'registration_key': 'reg-key-km',
              'pending_phone': '+85512345678',
              'bot_ready': true,
              'bot_link': 'https://t.me/btb_test_bot?start=xyz',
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

        final storage = MemoryTokenStorage(language: 'km');
        final auth = AuthState(
          storage: storage,
          httpClient: mock,
          initialBaseUrl: 'http://localhost:8000',
        );

        await tester.pumpWidget(
          BtbDriverApp(authState: auth, pollInterval: Duration.zero),
        );
        await _settle(tester);

        // Open Register screen from Login in Khmer.
        await tester.tap(find.text('បង្កើតគណនីអ្នកបើកបរ'));
        await _settle(tester);

        final fields = find.byType(TextFormField);
        await tester.enterText(fields.at(0), 'Khmer Driver');
        await tester.enterText(fields.at(1), '012345678');
        await tester.enterText(fields.at(3), 'StrongPass!123');
        await tester.enterText(fields.at(4), 'StrongPass!123');
        await tester.ensureVisible(find.text('បន្ត និងផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ'));
        await _settle(tester);
        await tester.tap(find.text('បន្ត និងផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ'));
        await _settle(tester);

        expect(postedBody?['language'], 'km');
        expect(acceptLanguage, 'km');
        expect(find.text('បើក Telegram Bot'), findsOneWidget);
      },
    );

    testWidgets(
      'BookingDetailScreen, LoginScreen, RegisterScreen, and DriverApplyScreen do not overflow in km at 360dp / 1.3x',
      (tester) async {
        tester.view.physicalSize = const Size(360, 740);
        tester.view.devicePixelRatio = 1.0;
        addTearDown(() {
          tester.view.resetPhysicalSize();
          tester.view.resetDevicePixelRatio();
        });

        // 1. LoginScreen + RegisterScreen in Khmer at 360dp / 1.3x.
        final unauth = AuthState(
          storage: MemoryTokenStorage(language: 'km'),
          httpClient: MockClient((_) async => _json({})),
          initialBaseUrl: 'http://localhost:8000',
        );
        await tester.pumpWidget(
          MediaQuery(
            data: const MediaQueryData(
              size: Size(360, 740),
              textScaler: TextScaler.linear(1.3),
            ),
            child: BtbDriverApp(authState: unauth, pollInterval: Duration.zero),
          ),
        );
        await _settle(tester);
        expect(tester.takeException(), isNull);

        await tester.tap(find.text('បង្កើតគណនីអ្នកបើកបរ'));
        await _settle(tester);
        expect(tester.takeException(), isNull);

        // 2. DriverApplyScreen (pending review) in Khmer at 360dp / 1.3x.
        final pendingAuth = AuthState(
          storage: MemoryTokenStorage(token: 'tok', language: 'km'),
          httpClient: MockClient((req) async {
            if (req.url.path == '/api/auth/me/') {
              return _json(_driverUserJson(language: 'km'));
            }
            if (req.url.path == '/api/bookings/driver/profile/') {
              return _json(_driverProfileJson(status: 'pending'));
            }
            return _json({}, 404);
          }),
          initialBaseUrl: 'http://localhost:8000',
        );
        await tester.pumpWidget(
          MediaQuery(
            data: const MediaQueryData(
              size: Size(360, 740),
              textScaler: TextScaler.linear(1.3),
            ),
            child: BtbDriverApp(
              key: const ValueKey('pending-km'),
              authState: pendingAuth,
              pollInterval: Duration.zero,
            ),
          ),
        );
        await _settle(tester);
        expect(find.text('ពាក្យស្នើសុំកំពុងពិនិត្យ'), findsOneWidget);
        expect(tester.takeException(), isNull);

        // 3. BookingDetailScreen (confirmed with phone + Call button) in Khmer at 360dp / 1.3x.
        final confirmedBooking = _bookingJson(
          id: 12,
          status: 'confirmed',
          visitorPhone: '+85599888777',
        );
        final approvedAuth = AuthState(
          storage: MemoryTokenStorage(token: 'tok', language: 'km'),
          httpClient: MockClient((req) async {
            final path = req.url.path;
            if (path == '/api/auth/me/') {
              return _json(_driverUserJson(language: 'km'));
            }
            if (path == '/api/bookings/driver/profile/') {
              return _json(_driverProfileJson());
            }
            if (path == '/api/notifications/my-unread-count/') {
              return _json({'unread_count': 0});
            }
            if (path == '/api/notifications/') {
              return _json({'unread_count': 0, 'results': []});
            }
            if (path == '/api/bookings/destinations/' ||
                path == '/api/bookings/driver/blocked-slots/') {
              return _json([]);
            }
            if (path == '/api/bookings/driver/bookings/') {
              if (req.url.queryParameters['status'] == 'confirmed') {
                return _json({
                  'count': 1,
                  'next': null,
                  'results': [confirmedBooking],
                });
              }
              return _json({'count': 0, 'next': null, 'results': []});
            }
            if (path == '/api/bookings/12/') {
              return _json(confirmedBooking);
            }
            return _json({}, 404);
          }),
          initialBaseUrl: 'http://localhost:8000',
        );
        await tester.pumpWidget(
          MediaQuery(
            data: const MediaQueryData(
              size: Size(360, 740),
              textScaler: TextScaler.linear(1.3),
            ),
            child: BtbDriverApp(
              key: const ValueKey('approved-km'),
              authState: approvedAuth,
              pollInterval: Duration.zero,
            ),
          ),
        );
        await _settle(tester);
        await tester.ensureVisible(find.textContaining('បានបញ្ជាក់'));
        await _settle(tester);
        await tester.tap(find.textContaining('បានបញ្ជាក់'));
        await _settle(tester);
        await tester.tap(find.text('ណូរី'));
        await _settle(tester);

        // Khmer primary title + English muted subtitle + Khmer Call button.
        expect(find.text('ណូរី'), findsWidgets);
        expect(find.text('Bamboo Train'), findsOneWidget);
        expect(tester.takeException(), isNull);

        await tester.dragUntilVisible(
          find.text('ហៅទូរស័ព្ទ'),
          find.byType(ListView).last,
          const Offset(0, -250),
        );
        await _settle(tester);
        expect(find.text('ហៅទូរស័ព្ទ'), findsOneWidget);
        expect(tester.takeException(), isNull);
      },
    );
  });
}

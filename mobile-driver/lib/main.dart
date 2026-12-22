import 'package:btb_driver/l10n/app_localizations.dart';
import 'package:device_preview/device_preview.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import 'screens/driver_apply_screen.dart';
import 'screens/home_shell.dart';
import 'screens/login_screen.dart';
import 'services/auth_state.dart';
import 'services/locale_controller.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    DevicePreview(
      enabled: kIsWeb && !kReleaseMode,
      defaultDevice: Devices.ios.iPhone13,
      builder: (context) => const BtbDriverApp(),
    ),
  );
}

class BtbDriverApp extends StatefulWidget {
  const BtbDriverApp({
    super.key,
    this.authState,
    this.localeController,
    this.pollInterval = const Duration(seconds: 20),
  });

  final AuthState? authState;
  final LocaleController? localeController;
  final Duration pollInterval;

  @override
  State<BtbDriverApp> createState() => _BtbDriverAppState();
}

class _BtbDriverAppState extends State<BtbDriverApp> {
  late final AuthState _auth;
  late final bool _ownsAuth;
  late final LocaleController _localeController;
  late final bool _ownsLocaleController;

  @override
  void initState() {
    super.initState();
    _ownsAuth = widget.authState == null;
    _auth = widget.authState ?? AuthState();
    _ownsLocaleController = widget.localeController == null;
    _localeController =
        widget.localeController ?? LocaleController(storage: _auth.storage);
    _auth.attachLocaleController(_localeController);
    _localeController.attachAuth(_auth);
    _initialize();
  }

  Future<void> _initialize() async {
    if (!_localeController.initialized) {
      await _localeController.load();
    }
    if (!_auth.initialized) {
      await _auth.bootstrap();
    }
  }

  @override
  void dispose() {
    _auth.attachLocaleController(null);
    _localeController.attachAuth(null);
    if (_ownsLocaleController) {
      _localeController.dispose();
    }
    if (_ownsAuth) {
      _auth.dispose();
    }
    super.dispose();
  }

  ThemeData _buildTheme() {
    const brandAmber = Color(0xFFF5B800);
    const ink = Color(0xFF18181B);
    const khmerFallback = ['NotoSansKhmer'];
    final scheme = ColorScheme.fromSeed(
      seedColor: brandAmber,
      primary: brandAmber,
      onPrimary: ink,
      surface: Colors.white,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
      fontFamilyFallback: khmerFallback,
      scaffoldBackgroundColor: const Color(0xFFF8F9FA),
      appBarTheme: const AppBarTheme(
        backgroundColor: Colors.white,
        foregroundColor: ink,
        elevation: 0,
        scrolledUnderElevation: 1,
        surfaceTintColor: Colors.transparent,
      ),
      cardTheme: CardThemeData(
        color: Colors.white,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: Colors.grey.shade200),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: Colors.white,
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(10)),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: Colors.grey.shade300),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(0, 44),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
          ),
          textStyle: const TextStyle(
            fontWeight: FontWeight.w700,
            fontFamilyFallback: khmerFallback,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(0, 44),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
          ),
          textStyle: const TextStyle(fontFamilyFallback: khmerFallback),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return ListenableBuilder(
      listenable: _localeController,
      builder: (context, _) {
        return MaterialApp(
          onGenerateTitle: (ctx) => AppLocalizations.of(ctx).appTitle,
          debugShowCheckedModeBanner: false,
          builder: DevicePreview.appBuilder,
          locale: _localeController.locale,
          supportedLocales: AppLocalizations.supportedLocales,
          localizationsDelegates: AppLocalizations.localizationsDelegates,
          theme: _buildTheme(),
          home: AnimatedBuilder(
            animation: Listenable.merge([_auth, _localeController]),
            builder: (context, _) {
              if (!_auth.initialized || !_localeController.initialized) {
                return const Scaffold(
                  body: Center(child: CircularProgressIndicator()),
                );
              }
              if (!_auth.isAuthenticated) {
                return LoginScreen(
                  auth: _auth,
                  localeController: _localeController,
                );
              }
              final userKey = ValueKey(_auth.user?.id);
              if (_auth.driverProfile?.isApproved == true) {
                return HomeShell(
                  key: userKey,
                  auth: _auth,
                  localeController: _localeController,
                  pollInterval: widget.pollInterval,
                );
              }
              return DriverApplyScreen(
                key: userKey,
                auth: _auth,
                localeController: _localeController,
              );
            },
          ),
        );
      },
    );
  }
}
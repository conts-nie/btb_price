import 'package:flutter/material.dart';

import 'screens/driver_apply_screen.dart';
import 'screens/home_shell.dart';
import 'screens/login_screen.dart';
import 'services/auth_state.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(const BtbDriverApp());
}

class BtbDriverApp extends StatefulWidget {
  const BtbDriverApp({
    super.key,
    this.authState,
    this.pollInterval = const Duration(seconds: 20),
  });

  final AuthState? authState;
  final Duration pollInterval;

  @override
  State<BtbDriverApp> createState() => _BtbDriverAppState();
}

class _BtbDriverAppState extends State<BtbDriverApp> {
  late final AuthState _auth;
  late final bool _ownsAuth;

  @override
  void initState() {
    super.initState();
    _ownsAuth = widget.authState == null;
    _auth = widget.authState ?? AuthState();
    if (!_auth.initialized) {
      _auth.bootstrap();
    }
  }

  @override
  void dispose() {
    if (_ownsAuth) {
      _auth.dispose();
    }
    super.dispose();
  }

  ThemeData _buildTheme() {
    const brandAmber = Color(0xFFF5B800);
    const ink = Color(0xFF18181B);
    final scheme = ColorScheme.fromSeed(
      seedColor: brandAmber,
      primary: brandAmber,
      onPrimary: ink,
      surface: Colors.white,
    );
    return ThemeData(
      useMaterial3: true,
      colorScheme: scheme,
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
          textStyle: const TextStyle(fontWeight: FontWeight.w700),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(0, 44),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(10),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return MaterialApp(
      title: 'BTB Driver',
      debugShowCheckedModeBanner: false,
      theme: _buildTheme(),
      home: AnimatedBuilder(
        animation: _auth,
        builder: (context, _) {
          if (!_auth.initialized) {
            return const Scaffold(
              body: Center(child: CircularProgressIndicator()),
            );
          }
          if (!_auth.isAuthenticated) {
            return LoginScreen(auth: _auth);
          }
          final userKey = ValueKey(_auth.user?.id);
          if (_auth.driverProfile?.isApproved == true) {
            return HomeShell(
              key: userKey,
              auth: _auth,
              pollInterval: widget.pollInterval,
            );
          }
          return DriverApplyScreen(key: userKey, auth: _auth);
        },
      ),
    );
  }
}

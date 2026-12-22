import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_km.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations)!;
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('km'),
  ];

  /// Application title shown in OS task switcher and browser tab.
  ///
  /// In en, this message translates to:
  /// **'BTB Driver'**
  String get appTitle;

  /// Accessible label for choosing English in the language switcher.
  ///
  /// In en, this message translates to:
  /// **'English'**
  String get languageNameEnglish;

  /// Accessible label for choosing Khmer in the language switcher.
  ///
  /// In en, this message translates to:
  /// **'ភាសាខ្មែរ'**
  String get languageNameKhmer;

  /// Generic cancel action button.
  ///
  /// In en, this message translates to:
  /// **'Cancel'**
  String get commonCancel;

  /// Generic save action button.
  ///
  /// In en, this message translates to:
  /// **'Save'**
  String get commonSave;

  /// Tooltip for refresh icon buttons.
  ///
  /// In en, this message translates to:
  /// **'Refresh'**
  String get commonRefresh;

  /// Button label to retry a failed load.
  ///
  /// In en, this message translates to:
  /// **'Retry'**
  String get commonRetry;

  /// Button label to close a dialog without confirming.
  ///
  /// In en, this message translates to:
  /// **'Back'**
  String get commonBack;

  /// Validation message for required form fields.
  ///
  /// In en, this message translates to:
  /// **'Required.'**
  String get commonRequired;

  /// Validation error when a selected image exceeds the 5 MB upload limit.
  ///
  /// In en, this message translates to:
  /// **'Image must be 5 MB or smaller.'**
  String get commonImageTooLarge;

  /// Button or tooltip label to sign out of the app.
  ///
  /// In en, this message translates to:
  /// **'Log out'**
  String get commonLogOut;

  /// Displays the currently configured backend server URL.
  ///
  /// In en, this message translates to:
  /// **'Server: {url}'**
  String serverLabel(String url);

  /// Error shown when an API request exceeds the timeout.
  ///
  /// In en, this message translates to:
  /// **'Request timed out. Check that the server at {url} is reachable.'**
  String errorRequestTimedOut(String url);

  /// Error shown when the device cannot connect to the backend server.
  ///
  /// In en, this message translates to:
  /// **'Could not reach the server at {url}. Make sure Django is running and the Server URL is correct.'**
  String errorServerUnreachable(String url);

  /// Error shown when a multipart image upload times out.
  ///
  /// In en, this message translates to:
  /// **'Upload timed out. Check your connection and try a smaller image.'**
  String get errorUploadTimedOut;

  /// Fallback error shown for HTTP 429 rate-limit responses.
  ///
  /// In en, this message translates to:
  /// **'Too many attempts. Please wait a moment and try again.'**
  String get errorTooManyAttempts;

  /// Notice shown when the stored auth token is rejected with HTTP 401.
  ///
  /// In en, this message translates to:
  /// **'Your session expired. Please log in again.'**
  String get errorSessionExpired;

  /// Fallback error when the server returns an unexpected HTTP status.
  ///
  /// In en, this message translates to:
  /// **'Request failed (HTTP {statusCode}).'**
  String errorHttpFailed(int statusCode);

  /// Short duration label under one hour.
  ///
  /// In en, this message translates to:
  /// **'{minutes} min'**
  String durationMinutes(int minutes);

  /// Short duration label for an exact number of hours.
  ///
  /// In en, this message translates to:
  /// **'{hours} hr'**
  String durationHours(int hours);

  /// Short duration label with both hours and minutes.
  ///
  /// In en, this message translates to:
  /// **'{hours} hr {minutes} min'**
  String durationHoursMinutes(int hours, int minutes);

  /// Label shown when a countdown timer reaches zero.
  ///
  /// In en, this message translates to:
  /// **'Expired'**
  String get countdownExpired;

  /// Remaining time label when at least one hour remains.
  ///
  /// In en, this message translates to:
  /// **'{hours}h {minutes}m'**
  String countdownHoursMinutes(int hours, int minutes);

  /// Remaining time label when under one hour remains.
  ///
  /// In en, this message translates to:
  /// **'{minutes}m {seconds}s'**
  String countdownMinutesSeconds(int minutes, String seconds);

  /// Relative timestamp for events under one minute ago.
  ///
  /// In en, this message translates to:
  /// **'Just now'**
  String get relativeJustNow;

  /// Relative timestamp in minutes.
  ///
  /// In en, this message translates to:
  /// **'{count}m ago'**
  String relativeMinutesAgo(int count);

  /// Relative timestamp in hours.
  ///
  /// In en, this message translates to:
  /// **'{count}h ago'**
  String relativeHoursAgo(int count);

  /// Relative timestamp in days.
  ///
  /// In en, this message translates to:
  /// **'{count}d ago'**
  String relativeDaysAgo(int count);

  /// Vehicle type label for tuk_tuk.
  ///
  /// In en, this message translates to:
  /// **'Tuk-tuk'**
  String get vehicleTukTuk;

  /// Vehicle type label for passapp.
  ///
  /// In en, this message translates to:
  /// **'PassApp'**
  String get vehiclePassApp;

  /// Vehicle type label for remorque.
  ///
  /// In en, this message translates to:
  /// **'Remorque'**
  String get vehicleRemorque;

  /// Status badge label for pending bookings and driver applications.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get statusPending;

  /// Status badge label for accepted bookings awaiting visitor confirmation.
  ///
  /// In en, this message translates to:
  /// **'Accepted'**
  String get statusAccepted;

  /// Status badge label for confirmed bookings.
  ///
  /// In en, this message translates to:
  /// **'Confirmed'**
  String get statusConfirmed;

  /// Status badge label for approved driver profiles.
  ///
  /// In en, this message translates to:
  /// **'Approved'**
  String get statusApproved;

  /// Status badge label for completed trips.
  ///
  /// In en, this message translates to:
  /// **'Completed'**
  String get statusCompleted;

  /// Status badge label for rejected bookings or applications.
  ///
  /// In en, this message translates to:
  /// **'Rejected'**
  String get statusRejected;

  /// Status badge label for suspended driver accounts.
  ///
  /// In en, this message translates to:
  /// **'Suspended'**
  String get statusSuspended;

  /// Status badge label for cancelled bookings.
  ///
  /// In en, this message translates to:
  /// **'Cancelled'**
  String get statusCancelled;

  /// Status badge label for expired bookings.
  ///
  /// In en, this message translates to:
  /// **'Expired'**
  String get statusExpired;

  /// Fallback status badge label when status is empty.
  ///
  /// In en, this message translates to:
  /// **'Unknown'**
  String get statusUnknown;

  /// Heading of the Telegram phone verification card.
  ///
  /// In en, this message translates to:
  /// **'Verify your phone via Telegram'**
  String get telegramTitle;

  /// Displays the masked phone number being verified.
  ///
  /// In en, this message translates to:
  /// **'Phone: {phone}'**
  String telegramPhoneLabel(String phone);

  /// Step-by-step Telegram verification instructions.
  ///
  /// In en, this message translates to:
  /// **'1. Tap \"Open Telegram Bot\" and press Start.\n2. Share your contact in Telegram to receive a 6-digit code.\n3. Enter the code below within {minutes} minutes.'**
  String telegramInstructions(int minutes);

  /// Warning shown when the backend Telegram bot is not configured.
  ///
  /// In en, this message translates to:
  /// **'Telegram bot is not configured on the server yet. Ask an admin to set TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME in backend/.env.'**
  String get telegramBotNotConfigured;

  /// Button that launches the Telegram bot deep link.
  ///
  /// In en, this message translates to:
  /// **'Open Telegram Bot'**
  String get telegramOpenBot;

  /// Error when url_launcher fails to open Telegram.
  ///
  /// In en, this message translates to:
  /// **'Could not open Telegram. Open this link manually: {url}'**
  String telegramOpenError(String url);

  /// Informational banner shown when backend TELEGRAM_DEV_MODE is enabled.
  ///
  /// In en, this message translates to:
  /// **'Dev mode is active: tapping Start in the bot sends a test code without checking your shared phone contact.'**
  String get telegramDevModeNote;

  /// Banner shown when the Telegram OTP code expires.
  ///
  /// In en, this message translates to:
  /// **'This verification code has expired. Please start again.'**
  String get telegramCodeExpired;

  /// Status text after the bot sends the 6-digit code.
  ///
  /// In en, this message translates to:
  /// **'Code sent — check Telegram!'**
  String get telegramCodeSent;

  /// Status text while waiting for the user to finish the Telegram bot step.
  ///
  /// In en, this message translates to:
  /// **'Waiting for Telegram confirmation…'**
  String get telegramWaiting;

  /// Input label for the 6-digit OTP code.
  ///
  /// In en, this message translates to:
  /// **'6-digit code'**
  String get telegramCodeLabel;

  /// Client-side validation error when the code is not 6 digits.
  ///
  /// In en, this message translates to:
  /// **'Enter the 6-digit code from Telegram.'**
  String get telegramCodeInvalid;

  /// Default confirm button label on TelegramVerifyCard.
  ///
  /// In en, this message translates to:
  /// **'Verify code'**
  String get telegramVerifyCode;

  /// Button to restart phone verification.
  ///
  /// In en, this message translates to:
  /// **'Start again'**
  String get telegramStartAgain;

  /// Default button label to return to the previous form step.
  ///
  /// In en, this message translates to:
  /// **'Edit details'**
  String get telegramEditDetails;

  /// Tagline shown under the app name on the login screen.
  ///
  /// In en, this message translates to:
  /// **'Battambang Price Guide — Tuk-Tuk Partner App'**
  String get loginSubtitle;

  /// Input label for phone number or username on login.
  ///
  /// In en, this message translates to:
  /// **'Phone number or username'**
  String get loginIdentifierLabel;

  /// Validation error when the login identifier is blank.
  ///
  /// In en, this message translates to:
  /// **'Enter your phone number or username.'**
  String get loginIdentifierRequired;

  /// Input label for password on login.
  ///
  /// In en, this message translates to:
  /// **'Password'**
  String get loginPasswordLabel;

  /// Validation error when the login password is blank.
  ///
  /// In en, this message translates to:
  /// **'Enter your password.'**
  String get loginPasswordRequired;

  /// Tooltip for revealing the password text.
  ///
  /// In en, this message translates to:
  /// **'Show password'**
  String get loginShowPasswordTooltip;

  /// Tooltip for obscuring the password text.
  ///
  /// In en, this message translates to:
  /// **'Hide password'**
  String get loginHidePasswordTooltip;

  /// Primary login submit button.
  ///
  /// In en, this message translates to:
  /// **'Log in'**
  String get loginButton;

  /// Secondary button to open driver registration.
  ///
  /// In en, this message translates to:
  /// **'Create driver account'**
  String get loginCreateAccountButton;

  /// Fallback error shown when login throws a non-API exception.
  ///
  /// In en, this message translates to:
  /// **'Unexpected error while logging in.'**
  String get loginUnexpectedError;

  /// Title of the dialog to configure the API server URL.
  ///
  /// In en, this message translates to:
  /// **'Backend Server URL'**
  String get serverDialogTitle;

  /// Instructions inside the server URL configuration dialog.
  ///
  /// In en, this message translates to:
  /// **'Default: {defaultUrl}\nOn a real phone over Wi-Fi, enter your PC IP (for example http://192.168.1.50:8000).'**
  String serverDialogHelper(String defaultUrl);

  /// Input field label for backend server URL.
  ///
  /// In en, this message translates to:
  /// **'Server URL'**
  String get serverDialogUrlLabel;

  /// Action button to reset server URL to default.
  ///
  /// In en, this message translates to:
  /// **'Reset default'**
  String get serverDialogReset;

  /// Validation error when server URL lacks an HTTP scheme.
  ///
  /// In en, this message translates to:
  /// **'Start with http:// or https://'**
  String get serverDialogInvalidScheme;

  /// AppBar title on the driver registration screen.
  ///
  /// In en, this message translates to:
  /// **'Driver Registration'**
  String get registerTitle;

  /// Step 1 label in registration wizard.
  ///
  /// In en, this message translates to:
  /// **'Your details'**
  String get registerStepDetails;

  /// Step 2 label in registration wizard.
  ///
  /// In en, this message translates to:
  /// **'Verify phone'**
  String get registerStepVerify;

  /// Confirm button label on registration step 2.
  ///
  /// In en, this message translates to:
  /// **'Confirm & create account'**
  String get registerConfirmCreateButton;

  /// Required username field label on registration.
  ///
  /// In en, this message translates to:
  /// **'Username *'**
  String get registerUsernameLabel;

  /// Example username hint on registration.
  ///
  /// In en, this message translates to:
  /// **'e.g. Sokha Driver'**
  String get registerUsernameHint;

  /// Validation error when username is blank.
  ///
  /// In en, this message translates to:
  /// **'Username is required.'**
  String get registerUsernameRequired;

  /// Required phone number field label on registration.
  ///
  /// In en, this message translates to:
  /// **'Phone number *'**
  String get registerPhoneLabel;

  /// Validation error when phone number is blank.
  ///
  /// In en, this message translates to:
  /// **'Phone number is required.'**
  String get registerPhoneRequired;

  /// Optional email field label on registration.
  ///
  /// In en, this message translates to:
  /// **'Email (optional)'**
  String get registerEmailLabel;

  /// Required password field label on registration.
  ///
  /// In en, this message translates to:
  /// **'Password *'**
  String get registerPasswordLabel;

  /// Helper text describing password requirements.
  ///
  /// In en, this message translates to:
  /// **'At least 8 characters, not common.'**
  String get registerPasswordHelper;

  /// Validation error when password is shorter than 8 characters.
  ///
  /// In en, this message translates to:
  /// **'Password must be at least 8 characters.'**
  String get registerPasswordTooShort;

  /// Confirm password field label on registration.
  ///
  /// In en, this message translates to:
  /// **'Confirm password *'**
  String get registerConfirmPasswordLabel;

  /// Validation error when password and confirmation differ.
  ///
  /// In en, this message translates to:
  /// **'Passwords do not match.'**
  String get registerPasswordsMismatch;

  /// Submit button on registration step 1.
  ///
  /// In en, this message translates to:
  /// **'Continue & verify phone'**
  String get registerContinueButton;

  /// Explanatory footer below registration step 1.
  ///
  /// In en, this message translates to:
  /// **'Your account is only created after you verify your phone via Telegram. Next, you will submit your tuk-tuk details for admin approval.'**
  String get registerFooterNote;

  /// Error shown when a pending registration expires during polling.
  ///
  /// In en, this message translates to:
  /// **'Verification expired. Please start again.'**
  String get registerExpiredNotice;

  /// Error shown if the registration key is missing before confirmation.
  ///
  /// In en, this message translates to:
  /// **'Please start registration again.'**
  String get registerRestartNotice;

  /// AppBar title for first-time driver application.
  ///
  /// In en, this message translates to:
  /// **'Driver Application'**
  String get applyTitle;

  /// AppBar title when a legacy account needs phone verification.
  ///
  /// In en, this message translates to:
  /// **'Verify Phone Number'**
  String get applyTitleVerifyPhone;

  /// AppBar title while a driver application is pending admin review.
  ///
  /// In en, this message translates to:
  /// **'Application Under Review'**
  String get applyTitleUnderReview;

  /// AppBar title when a driver account is suspended.
  ///
  /// In en, this message translates to:
  /// **'Account Suspended'**
  String get applyTitleSuspended;

  /// AppBar title when a driver application was rejected and needs changes.
  ///
  /// In en, this message translates to:
  /// **'Application Needs Update'**
  String get applyTitleNeedsUpdate;

  /// Button label to edit phone number during legacy phone verification.
  ///
  /// In en, this message translates to:
  /// **'Change phone'**
  String get applyChangePhone;

  /// Banner title when phone must be verified before applying.
  ///
  /// In en, this message translates to:
  /// **'Phone verification required'**
  String get applyPhoneVerifyTitle;

  /// Banner body explaining phone verification is required.
  ///
  /// In en, this message translates to:
  /// **'Before applying as a driver, please verify your phone number via Telegram.'**
  String get applyPhoneVerifyMessage;

  /// Phone input label on the legacy phone verification form.
  ///
  /// In en, this message translates to:
  /// **'Phone number'**
  String get applyPhoneLabel;

  /// Button to start Telegram verification for an existing account.
  ///
  /// In en, this message translates to:
  /// **'Get Telegram code'**
  String get applyGetTelegramCode;

  /// Explanation shown when a driver account is suspended.
  ///
  /// In en, this message translates to:
  /// **'Your driver profile is currently suspended and hidden from visitors. Please contact a BTB Price Guide administrator.'**
  String get applyStatusSuspendedDesc;

  /// Explanation shown when a driver application was rejected.
  ///
  /// In en, this message translates to:
  /// **'An administrator asked you to update your application before approving it.'**
  String get applyStatusRejectedDesc;

  /// Explanation shown while a driver application is under review.
  ///
  /// In en, this message translates to:
  /// **'Thank you for applying! An administrator is reviewing your details. Once approved, you will automatically access your bookings inbox.'**
  String get applyStatusPendingDesc;

  /// Banner title above an administrator's review note.
  ///
  /// In en, this message translates to:
  /// **'Admin note'**
  String get applyAdminNoteTitle;

  /// Summary row label for vehicle type and plate.
  ///
  /// In en, this message translates to:
  /// **'Vehicle'**
  String get applySummaryVehicle;

  /// Summary row label for max passenger capacity.
  ///
  /// In en, this message translates to:
  /// **'Max passengers'**
  String get applySummaryMaxPassengers;

  /// Summary row label for national ID number.
  ///
  /// In en, this message translates to:
  /// **'National ID'**
  String get applySummaryNationalId;

  /// Summary row label for driver license number.
  ///
  /// In en, this message translates to:
  /// **'License #'**
  String get applySummaryLicense;

  /// Caption above the driver's private ID document preview.
  ///
  /// In en, this message translates to:
  /// **'Uploaded ID document (private)'**
  String get applyUploadedIdLabel;

  /// Button shown on rejected status view to reopen the application form.
  ///
  /// In en, this message translates to:
  /// **'Edit & Resubmit Application'**
  String get applyEditResubmitButton;

  /// Button text while refreshing approval status.
  ///
  /// In en, this message translates to:
  /// **'Checking…'**
  String get applyCheckingStatus;

  /// Button to manually check if an application has been approved.
  ///
  /// In en, this message translates to:
  /// **'Check approval status'**
  String get applyCheckStatusButton;

  /// Banner title showing why the previous submission was rejected.
  ///
  /// In en, this message translates to:
  /// **'Previous rejection reason'**
  String get applyRejectionReasonTitle;

  /// Introductory banner explaining verification and ID privacy.
  ///
  /// In en, this message translates to:
  /// **'Submit your tuk-tuk and ID details for admin verification. Your ID number and document photo are kept private and are never shown to visitors.'**
  String get applyPrivacyIntro;

  /// Display name input label on the application form.
  ///
  /// In en, this message translates to:
  /// **'Display name (shown to visitors) *'**
  String get applyDisplayNameLabel;

  /// Vehicle type dropdown label on the application form.
  ///
  /// In en, this message translates to:
  /// **'Vehicle type *'**
  String get applyVehicleTypeLabel;

  /// License plate input label.
  ///
  /// In en, this message translates to:
  /// **'License plate *'**
  String get applyLicensePlateLabel;

  /// Required max passenger seats dropdown label.
  ///
  /// In en, this message translates to:
  /// **'Max seats *'**
  String get applyMaxSeatsRequiredLabel;

  /// Languages spoken field label.
  ///
  /// In en, this message translates to:
  /// **'Languages spoken'**
  String get applyLanguagesSpokenLabel;

  /// Optional driver intro field label on application form.
  ///
  /// In en, this message translates to:
  /// **'Short intro / bio (optional)'**
  String get applyBioOptionalLabel;

  /// Section heading for private ID verification fields.
  ///
  /// In en, this message translates to:
  /// **'Private verification details'**
  String get applyPrivateSectionTitle;

  /// Required national ID number input label.
  ///
  /// In en, this message translates to:
  /// **'National ID number *'**
  String get applyNationalIdLabel;

  /// Optional driver license number input label.
  ///
  /// In en, this message translates to:
  /// **'Driver license number (optional)'**
  String get applyDriverLicenseOptionalLabel;

  /// Photo picker tile label for driver avatar.
  ///
  /// In en, this message translates to:
  /// **'Profile photo (optional)'**
  String get applyProfilePhotoLabel;

  /// Photo picker tile label for vehicle photo.
  ///
  /// In en, this message translates to:
  /// **'Vehicle photo (optional)'**
  String get applyVehiclePhotoLabel;

  /// Photo picker tile label for private ID document.
  ///
  /// In en, this message translates to:
  /// **'ID / license photo (private, optional)'**
  String get applyIdDocPhotoLabel;

  /// Subtitle showing an existing photo will be retained on resubmit.
  ///
  /// In en, this message translates to:
  /// **'Existing photo kept'**
  String get applyExistingPhotoKept;

  /// Subtitle showing an existing ID document will be retained on resubmit.
  ///
  /// In en, this message translates to:
  /// **'Existing ID kept'**
  String get applyExistingIdKept;

  /// Submit button when editing a rejected application.
  ///
  /// In en, this message translates to:
  /// **'Resubmit application'**
  String get applyResubmitButton;

  /// Submit button for a new driver application.
  ///
  /// In en, this message translates to:
  /// **'Submit for admin approval'**
  String get applySubmitButton;

  /// Bottom navigation label for the Bookings tab.
  ///
  /// In en, this message translates to:
  /// **'Bookings'**
  String get navBookings;

  /// Bottom navigation label for the Routes & Availability tab.
  ///
  /// In en, this message translates to:
  /// **'Routes'**
  String get navRoutes;

  /// Bottom navigation label for the Notifications tab.
  ///
  /// In en, this message translates to:
  /// **'Alerts'**
  String get navAlerts;

  /// Bottom navigation label for the Profile tab.
  ///
  /// In en, this message translates to:
  /// **'Profile'**
  String get navProfile;

  /// AppBar title on the Bookings inbox screen.
  ///
  /// In en, this message translates to:
  /// **'Bookings'**
  String get bookingsTitle;

  /// Compact chip shown in the AppBar when accepting bookings is turned off.
  ///
  /// In en, this message translates to:
  /// **'Paused'**
  String get bookingsPausedChip;

  /// Tab label for pending booking requests when count is zero.
  ///
  /// In en, this message translates to:
  /// **'Pending'**
  String get bookingsTabPending;

  /// Tab label for pending booking requests with count.
  ///
  /// In en, this message translates to:
  /// **'Pending ({count})'**
  String bookingsTabPendingCount(int count);

  /// Tab label for accepted bookings when count is zero.
  ///
  /// In en, this message translates to:
  /// **'Accepted'**
  String get bookingsTabAccepted;

  /// Tab label for accepted bookings with count.
  ///
  /// In en, this message translates to:
  /// **'Accepted ({count})'**
  String bookingsTabAcceptedCount(int count);

  /// Tab label for confirmed bookings when count is zero.
  ///
  /// In en, this message translates to:
  /// **'Confirmed'**
  String get bookingsTabConfirmed;

  /// Tab label for confirmed bookings with count.
  ///
  /// In en, this message translates to:
  /// **'Confirmed ({count})'**
  String bookingsTabConfirmedCount(int count);

  /// Tab label for past bookings.
  ///
  /// In en, this message translates to:
  /// **'History'**
  String get bookingsTabHistory;

  /// Filter chip label to show all past bookings.
  ///
  /// In en, this message translates to:
  /// **'All'**
  String get bookingsFilterAll;

  /// Empty state heading for pending bookings tab.
  ///
  /// In en, this message translates to:
  /// **'No new booking requests'**
  String get bookingsEmptyPendingTitle;

  /// Empty state subtitle for pending bookings tab.
  ///
  /// In en, this message translates to:
  /// **'Pull down to refresh. New visitor requests appear here automatically.'**
  String get bookingsEmptyPendingSubtitle;

  /// Empty state heading for accepted bookings tab.
  ///
  /// In en, this message translates to:
  /// **'No quotes waiting'**
  String get bookingsEmptyAcceptedTitle;

  /// Empty state subtitle for accepted bookings tab.
  ///
  /// In en, this message translates to:
  /// **'Accepted bookings waiting for the passenger to confirm appear here.'**
  String get bookingsEmptyAcceptedSubtitle;

  /// Empty state heading for confirmed bookings tab.
  ///
  /// In en, this message translates to:
  /// **'No upcoming confirmed trips'**
  String get bookingsEmptyConfirmedTitle;

  /// Empty state subtitle for confirmed bookings tab.
  ///
  /// In en, this message translates to:
  /// **'Once a passenger confirms your quote, the trip and their phone number appear here.'**
  String get bookingsEmptyConfirmedSubtitle;

  /// Empty state heading for history bookings tab.
  ///
  /// In en, this message translates to:
  /// **'No past bookings yet'**
  String get bookingsEmptyHistoryTitle;

  /// Empty state subtitle for history bookings tab.
  ///
  /// In en, this message translates to:
  /// **'Completed, cancelled, rejected, and expired trips are recorded here.'**
  String get bookingsEmptyHistorySubtitle;

  /// Button text while loading the next page of history.
  ///
  /// In en, this message translates to:
  /// **'Loading…'**
  String get bookingsLoadingMore;

  /// Button text to load additional history items.
  ///
  /// In en, this message translates to:
  /// **'Load more'**
  String get bookingsLoadMore;

  /// Compact passenger name and count line on booking cards.
  ///
  /// In en, this message translates to:
  /// **'{visitorName} · {count, plural, =1{1 pax} other{{count} pax}}'**
  String bookingsVisitorPax(String visitorName, int count);

  /// Countdown label on pending or accepted booking cards.
  ///
  /// In en, this message translates to:
  /// **'Ends in {countdown}'**
  String bookingsEndsIn(String countdown);

  /// AppBar title on the booking detail screen.
  ///
  /// In en, this message translates to:
  /// **'Booking #{id}'**
  String bookingDetailTitle(int id);

  /// Fallback message when booking details fail to load.
  ///
  /// In en, this message translates to:
  /// **'Booking not found.'**
  String get bookingNotFound;

  /// Snackbar message when the phone dialer cannot be opened.
  ///
  /// In en, this message translates to:
  /// **'Phone number: {phone}'**
  String bookingPhoneFallback(String phone);

  /// Dialog title when accepting a pending booking and quoting a fare.
  ///
  /// In en, this message translates to:
  /// **'Accept & Quote Fare'**
  String get bookingAcceptDialogTitle;

  /// Input label for quoted fare in Cambodian Riel.
  ///
  /// In en, this message translates to:
  /// **'Quoted fare (KHR / ៛) *'**
  String get bookingQuotedFareLabel;

  /// Input label for optional note to the passenger.
  ///
  /// In en, this message translates to:
  /// **'Note to passenger (optional)'**
  String get bookingNoteToPassengerLabel;

  /// Example note hint when accepting a booking.
  ///
  /// In en, this message translates to:
  /// **'I will wait at the hotel lobby.'**
  String get bookingNoteToPassengerHint;

  /// Validation error for an out-of-range fare quote.
  ///
  /// In en, this message translates to:
  /// **'Enter a fare between 1 and 10,000,000៛.'**
  String get bookingFareRangeError;

  /// Confirm button in the Accept & Quote Fare dialog.
  ///
  /// In en, this message translates to:
  /// **'Send quote'**
  String get bookingSendQuoteButton;

  /// Confirmation snackbar after sending a fare quote.
  ///
  /// In en, this message translates to:
  /// **'Quote sent! Waiting for the passenger to confirm.'**
  String get bookingQuoteSentSnackbar;

  /// Dialog title when rejecting a pending booking request.
  ///
  /// In en, this message translates to:
  /// **'Reject booking request?'**
  String get bookingRejectDialogTitle;

  /// Optional reason text field label.
  ///
  /// In en, this message translates to:
  /// **'Reason (optional)'**
  String get bookingReasonOptionalLabel;

  /// Example hint for rejecting a booking.
  ///
  /// In en, this message translates to:
  /// **'e.g. Another trip overlaps'**
  String get bookingRejectReasonHint;

  /// Confirm button in the reject dialog.
  ///
  /// In en, this message translates to:
  /// **'Reject request'**
  String get bookingRejectConfirmButton;

  /// Snackbar after rejecting a booking request.
  ///
  /// In en, this message translates to:
  /// **'Booking request rejected.'**
  String get bookingRejectedSnackbar;

  /// Dialog title when cancelling a booking.
  ///
  /// In en, this message translates to:
  /// **'Cancel this booking?'**
  String get bookingCancelDialogTitle;

  /// Optional cancellation reason label.
  ///
  /// In en, this message translates to:
  /// **'Cancellation reason (optional)'**
  String get bookingCancelReasonLabel;

  /// Example hint for cancelling a booking.
  ///
  /// In en, this message translates to:
  /// **'e.g. Vehicle issue'**
  String get bookingCancelReasonHint;

  /// Confirm button in the cancel dialog.
  ///
  /// In en, this message translates to:
  /// **'Cancel booking'**
  String get bookingCancelConfirmButton;

  /// Snackbar after cancelling a booking.
  ///
  /// In en, this message translates to:
  /// **'Booking cancelled.'**
  String get bookingCancelledSnackbar;

  /// Dialog title when marking a confirmed trip completed.
  ///
  /// In en, this message translates to:
  /// **'Mark trip completed?'**
  String get bookingCompleteDialogTitle;

  /// Confirmation text for completing a trip.
  ///
  /// In en, this message translates to:
  /// **'Confirm that you completed the trip to {destination} with {visitorName}.'**
  String bookingCompleteDialogBody(String destination, String visitorName);

  /// Dismiss button in the mark completed confirmation dialog.
  ///
  /// In en, this message translates to:
  /// **'Not yet'**
  String get bookingNotYetButton;

  /// Confirm button in the mark completed dialog.
  ///
  /// In en, this message translates to:
  /// **'Mark completed'**
  String get bookingMarkCompletedButton;

  /// Snackbar after marking a trip completed.
  ///
  /// In en, this message translates to:
  /// **'Trip marked as completed.'**
  String get bookingCompletedSnackbar;

  /// Warning banner showing remaining time for the driver to respond.
  ///
  /// In en, this message translates to:
  /// **'Respond within {countdown} before this request expires.'**
  String bookingPendingExpiresBanner(String countdown);

  /// Warning banner showing remaining time for the visitor to confirm.
  ///
  /// In en, this message translates to:
  /// **'Waiting for passenger confirmation ({countdown} left).'**
  String bookingAcceptedExpiresBanner(String countdown);

  /// Detail row label for travel date.
  ///
  /// In en, this message translates to:
  /// **'Travel date'**
  String get bookingTravelDateLabel;

  /// Detail row label for pickup time.
  ///
  /// In en, this message translates to:
  /// **'Pickup time'**
  String get bookingPickupTimeLabel;

  /// Detail row label for pickup location.
  ///
  /// In en, this message translates to:
  /// **'Pickup location'**
  String get bookingPickupLocationLabel;

  /// Detail row label for passenger information.
  ///
  /// In en, this message translates to:
  /// **'Passenger'**
  String get bookingPassengerLabel;

  /// Passenger name and pluralized passenger count.
  ///
  /// In en, this message translates to:
  /// **'{visitorName} · {count, plural, =1{1 passenger} other{{count} passengers}}'**
  String bookingPassengerSummary(String visitorName, int count);

  /// Fare row label for confirmed bookings.
  ///
  /// In en, this message translates to:
  /// **'Agreed fare'**
  String get bookingAgreedFareLabel;

  /// Fare row label for non-confirmed bookings with a quote.
  ///
  /// In en, this message translates to:
  /// **'Quoted fare'**
  String get bookingQuotedFareRowLabel;

  /// Heading above the visitor's message.
  ///
  /// In en, this message translates to:
  /// **'Passenger note'**
  String get bookingPassengerNoteLabel;

  /// Heading above the driver's own note.
  ///
  /// In en, this message translates to:
  /// **'Your note'**
  String get bookingDriverNoteLabel;

  /// Banner title showing who cancelled the booking.
  ///
  /// In en, this message translates to:
  /// **'Cancelled by {role}'**
  String bookingCancelledBy(String role);

  /// Fallback banner title when cancellation role is empty.
  ///
  /// In en, this message translates to:
  /// **'Cancellation note'**
  String get bookingCancellationNoteTitle;

  /// Fallback text when no cancellation reason was entered.
  ///
  /// In en, this message translates to:
  /// **'No reason provided.'**
  String get bookingNoReasonProvided;

  /// Localized role name for visitor in cancellation banner.
  ///
  /// In en, this message translates to:
  /// **'visitor'**
  String get bookingRoleVisitor;

  /// Localized role name for driver in cancellation banner.
  ///
  /// In en, this message translates to:
  /// **'driver'**
  String get bookingRoleDriver;

  /// Localized role name for admin in cancellation banner.
  ///
  /// In en, this message translates to:
  /// **'admin'**
  String get bookingRoleAdmin;

  /// Label above the unlocked passenger phone number.
  ///
  /// In en, this message translates to:
  /// **'Passenger phone (confirmed)'**
  String get bookingVisitorPhoneLabel;

  /// Button label to dial the confirmed passenger.
  ///
  /// In en, this message translates to:
  /// **'Call'**
  String get bookingCallButton;

  /// Info banner explaining when the passenger phone number becomes visible.
  ///
  /// In en, this message translates to:
  /// **'For privacy, the passenger’s phone number is revealed only after they confirm your booking.'**
  String get bookingPhonePrivacyNotice;

  /// Primary action button on a pending booking.
  ///
  /// In en, this message translates to:
  /// **'Accept & Quote Fare'**
  String get bookingActionAcceptQuote;

  /// Secondary destructive action button on a pending booking.
  ///
  /// In en, this message translates to:
  /// **'Reject Request'**
  String get bookingActionReject;

  /// Destructive action button to cancel an accepted or confirmed booking.
  ///
  /// In en, this message translates to:
  /// **'Cancel Booking'**
  String get bookingActionCancel;

  /// Primary action button to mark a confirmed trip completed.
  ///
  /// In en, this message translates to:
  /// **'Mark Trip Completed'**
  String get bookingActionComplete;

  /// AppBar title for the Availability & Routes screen.
  ///
  /// In en, this message translates to:
  /// **'Availability & Routes'**
  String get availabilityTitle;

  /// Toggle switch title for accepting new booking requests.
  ///
  /// In en, this message translates to:
  /// **'Accepting new bookings'**
  String get availabilityAcceptingTitle;

  /// Toggle switch subtitle explaining how availability works.
  ///
  /// In en, this message translates to:
  /// **'Turn off to pause new requests temporarily. Visitors always check your exact date/time availability against trips and blocked slots.'**
  String get availabilityAcceptingSubtitle;

  /// Snackbar after turning accepting bookings on.
  ///
  /// In en, this message translates to:
  /// **'You are now visible and accepting booking requests.'**
  String get availabilityEnabledSnackbar;

  /// Snackbar after pausing new bookings.
  ///
  /// In en, this message translates to:
  /// **'New bookings paused. Existing confirmed trips stay active.'**
  String get availabilityPausedSnackbar;

  /// Validation error when a route's default fare is out of range.
  ///
  /// In en, this message translates to:
  /// **'Default fares must be between 1 and 10,000,000៛.'**
  String get availabilityDefaultFareError;

  /// Confirmation snackbar after saving selected destination routes.
  ///
  /// In en, this message translates to:
  /// **'{count, plural, =1{Saved 1 destination route.} other{Saved {count} destination routes.}}'**
  String availabilityRoutesSaved(int count);

  /// Error banner shown when saving routes returns 409 due to a stale destinations_version.
  ///
  /// In en, this message translates to:
  /// **'Your routes were updated elsewhere. The list has been refreshed — please review and tap Save routes again.'**
  String get availabilityVersionConflict;

  /// Section title for destination route selection.
  ///
  /// In en, this message translates to:
  /// **'Destinations I serve'**
  String get availabilityDestinationsTitle;

  /// Button to save selected destination routes and fares.
  ///
  /// In en, this message translates to:
  /// **'Save routes'**
  String get availabilitySaveRoutesButton;

  /// Helper description under Destinations I serve.
  ///
  /// In en, this message translates to:
  /// **'Select the Battambang attractions you drive to and optionally enter your usual fare in riel.'**
  String get availabilityDestinationsHint;

  /// Empty state card when no destinations exist on the server.
  ///
  /// In en, this message translates to:
  /// **'No active destinations available yet.'**
  String get availabilityNoDestinations;

  /// Suggested reference fare shown in a destination subtitle.
  ///
  /// In en, this message translates to:
  /// **'Guide {fare}'**
  String availabilityGuideFare(String fare);

  /// Input label for driver's default route fare.
  ///
  /// In en, this message translates to:
  /// **'Your default fare (KHR, optional)'**
  String get availabilityDefaultFareLabel;

  /// Input label for driver's custom estimated travel duration in minutes.
  ///
  /// In en, this message translates to:
  /// **'Your est. duration (min, optional)'**
  String get availabilityCustomDurationLabel;

  /// Validation error when custom route duration is out of range.
  ///
  /// In en, this message translates to:
  /// **'Estimated duration must be between 15 and 720 minutes.'**
  String get availabilityCustomDurationError;

  /// Section title for blocked time slots.
  ///
  /// In en, this message translates to:
  /// **'Blocked time slots'**
  String get availabilityBlockedSlotsTitle;

  /// Button to open the dialog for blocking a time slot.
  ///
  /// In en, this message translates to:
  /// **'Block time'**
  String get availabilityBlockTimeButton;

  /// Helper text under Blocked time slots.
  ///
  /// In en, this message translates to:
  /// **'Block breaks, vehicle maintenance, or days off so visitors cannot book overlapping times.'**
  String get availabilityBlockedSlotsHint;

  /// Empty state card when there are no blocked time slots.
  ///
  /// In en, this message translates to:
  /// **'No blocked time slots.'**
  String get availabilityNoBlockedSlots;

  /// Tooltip for deleting a blocked time slot.
  ///
  /// In en, this message translates to:
  /// **'Remove'**
  String get availabilityRemoveSlotTooltip;

  /// Dialog title for creating a blocked time slot.
  ///
  /// In en, this message translates to:
  /// **'Block Time Slot'**
  String get availabilityBlockDialogTitle;

  /// Date picker tile title in the Block Time Slot dialog.
  ///
  /// In en, this message translates to:
  /// **'Date'**
  String get availabilityDateLabel;

  /// Start time picker button label.
  ///
  /// In en, this message translates to:
  /// **'From {time}'**
  String availabilityFromTime(String time);

  /// End time picker button label.
  ///
  /// In en, this message translates to:
  /// **'To {time}'**
  String availabilityToTime(String time);

  /// Example hint for blocked time slot reason.
  ///
  /// In en, this message translates to:
  /// **'Lunch break, maintenance, day off…'**
  String get availabilityBlockReasonHint;

  /// Validation error when end time is not after start time.
  ///
  /// In en, this message translates to:
  /// **'End time must be after start time.'**
  String get availabilityEndAfterStartError;

  /// Validation error when blocked slot end time is in the past.
  ///
  /// In en, this message translates to:
  /// **'Blocked slot must end in the future.'**
  String get availabilityEndInFutureError;

  /// Confirm button in the Block Time Slot dialog.
  ///
  /// In en, this message translates to:
  /// **'Block slot'**
  String get availabilityBlockSlotConfirm;

  /// Section title for driver-submitted destination requests on the Routes screen.
  ///
  /// In en, this message translates to:
  /// **'Destination suggestions'**
  String get destRequestSectionTitle;

  /// Button to open the Suggest a New Destination dialog.
  ///
  /// In en, this message translates to:
  /// **'Suggest new'**
  String get destRequestSuggestButton;

  /// Helper text under the Destination suggestions section.
  ///
  /// In en, this message translates to:
  /// **'Missing a Battambang attraction? Suggest it for moderator approval.'**
  String get destRequestSectionHint;

  /// Empty state card when the driver has submitted no destination requests.
  ///
  /// In en, this message translates to:
  /// **'No destination suggestions yet.'**
  String get destRequestEmpty;

  /// Title of the dialog to submit a new destination request.
  ///
  /// In en, this message translates to:
  /// **'Suggest New Destination'**
  String get destRequestDialogTitle;

  /// Required English destination name input label.
  ///
  /// In en, this message translates to:
  /// **'Destination name *'**
  String get destRequestNameEnLabel;

  /// Optional Khmer destination name input label.
  ///
  /// In en, this message translates to:
  /// **'Khmer name (optional)'**
  String get destRequestNameKmLabel;

  /// Required area dropdown label in destination request dialog.
  ///
  /// In en, this message translates to:
  /// **'Area *'**
  String get destRequestAreaLabel;

  /// Required location/address input label.
  ///
  /// In en, this message translates to:
  /// **'Destination location *'**
  String get destRequestLocationLabel;

  /// Required estimated travel duration input label.
  ///
  /// In en, this message translates to:
  /// **'Est. duration (min) *'**
  String get destRequestDurationLabel;

  /// Required estimated transportation price in USD input label.
  ///
  /// In en, this message translates to:
  /// **'Est. price (USD) *'**
  String get destRequestPriceUsdLabel;

  /// Optional destination description input label.
  ///
  /// In en, this message translates to:
  /// **'Description (optional)'**
  String get destRequestDescLabel;

  /// Optional additional driver notes input label.
  ///
  /// In en, this message translates to:
  /// **'Additional info (optional)'**
  String get destRequestAdditionalInfoLabel;

  /// Confirm button to submit a destination suggestion.
  ///
  /// In en, this message translates to:
  /// **'Submit request'**
  String get destRequestSubmitButton;

  /// Snackbar shown after creating a pending destination request.
  ///
  /// In en, this message translates to:
  /// **'Destination suggestion submitted for review.'**
  String get destRequestSubmittedSnackbar;

  /// Snackbar shown after withdrawing a pending destination request.
  ///
  /// In en, this message translates to:
  /// **'Pending destination request withdrawn.'**
  String get destRequestWithdrawnSnackbar;

  /// Tooltip for withdrawing a pending destination request.
  ///
  /// In en, this message translates to:
  /// **'Withdraw request'**
  String get destRequestWithdrawTooltip;

  /// Validation error for out-of-range duration in destination request dialog.
  ///
  /// In en, this message translates to:
  /// **'Enter 15–720 min.'**
  String get destRequestDurationError;

  /// Validation error for invalid USD price in destination request dialog.
  ///
  /// In en, this message translates to:
  /// **'Enter a valid USD price (\$0.01–\$2,500).'**
  String get destRequestPriceUsdError;

  /// Displays the moderator's review note on a reviewed destination request.
  ///
  /// In en, this message translates to:
  /// **'Admin note: {note}'**
  String destRequestModeratorNote(String note);

  /// AppBar title for the Notifications screen.
  ///
  /// In en, this message translates to:
  /// **'Notifications'**
  String get notificationsTitle;

  /// Action button to mark all notifications as read.
  ///
  /// In en, this message translates to:
  /// **'Mark all read'**
  String get notificationsMarkAllRead;

  /// Empty state heading on Notifications screen.
  ///
  /// In en, this message translates to:
  /// **'No notifications yet'**
  String get notificationsEmptyTitle;

  /// Empty state subtitle on Notifications screen.
  ///
  /// In en, this message translates to:
  /// **'New booking requests, confirmations, and cancellations will appear here.'**
  String get notificationsEmptySubtitle;

  /// AppBar title on the Profile screen.
  ///
  /// In en, this message translates to:
  /// **'Driver Profile'**
  String get profileTitle;

  /// Snackbar message after saving driver profile edits.
  ///
  /// In en, this message translates to:
  /// **'Driver profile updated.'**
  String get profileUpdatedSnackbar;

  /// Action button to pick a new profile avatar photo.
  ///
  /// In en, this message translates to:
  /// **'Photo'**
  String get profilePhotoButton;

  /// Card heading for public driver listing fields.
  ///
  /// In en, this message translates to:
  /// **'Public listing details'**
  String get profilePublicListingTitle;

  /// Display name field label on profile edit form.
  ///
  /// In en, this message translates to:
  /// **'Display name *'**
  String get profileDisplayNameLabel;

  /// Vehicle type dropdown label on profile edit form.
  ///
  /// In en, this message translates to:
  /// **'Vehicle type'**
  String get profileVehicleTypeLabel;

  /// Max seats dropdown label on profile edit form.
  ///
  /// In en, this message translates to:
  /// **'Max seats'**
  String get profileMaxSeatsLabel;

  /// Bio field label on profile edit form.
  ///
  /// In en, this message translates to:
  /// **'Short intro / bio'**
  String get profileBioLabel;

  /// Label above vehicle photo preview on profile screen.
  ///
  /// In en, this message translates to:
  /// **'Vehicle photo'**
  String get profileVehiclePhotoLabel;

  /// Button label to change vehicle photo.
  ///
  /// In en, this message translates to:
  /// **'Change'**
  String get profileChangeButton;

  /// Primary submit button to save profile edits.
  ///
  /// In en, this message translates to:
  /// **'Save changes'**
  String get profileSaveChangesButton;

  /// Expansion tile title for private driver ID information.
  ///
  /// In en, this message translates to:
  /// **'Private verification info'**
  String get profilePrivateInfoTitle;

  /// Expansion tile subtitle noting ID info is private.
  ///
  /// In en, this message translates to:
  /// **'Hidden from visitors (admin & you only)'**
  String get profilePrivateInfoSubtitle;

  /// List tile label for driver license number.
  ///
  /// In en, this message translates to:
  /// **'Driver license'**
  String get profileDriverLicenseLabel;

  /// Settings card title for changing app language.
  ///
  /// In en, this message translates to:
  /// **'Language'**
  String get profileLanguageTitle;

  /// Settings card subtitle explaining language switching.
  ///
  /// In en, this message translates to:
  /// **'Switch app language and sync with your account'**
  String get profileLanguageSubtitle;

  /// Confirmation dialog title before logging out.
  ///
  /// In en, this message translates to:
  /// **'Log out?'**
  String get profileLogoutDialogTitle;

  /// Confirmation dialog body before logging out.
  ///
  /// In en, this message translates to:
  /// **'Your mobile token will be revoked. You can log back in anytime.'**
  String get profileLogoutDialogBody;

  /// Button label while logout request is in progress.
  ///
  /// In en, this message translates to:
  /// **'Logging out…'**
  String get profileLoggingOut;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'km'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'km':
      return AppLocalizationsKm();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}

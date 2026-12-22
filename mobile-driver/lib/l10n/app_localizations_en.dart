// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'BTB Driver';

  @override
  String get languageNameEnglish => 'English';

  @override
  String get languageNameKhmer => 'ភាសាខ្មែរ';

  @override
  String get commonCancel => 'Cancel';

  @override
  String get commonSave => 'Save';

  @override
  String get commonRefresh => 'Refresh';

  @override
  String get commonRetry => 'Retry';

  @override
  String get commonBack => 'Back';

  @override
  String get commonRequired => 'Required.';

  @override
  String get commonImageTooLarge => 'Image must be 5 MB or smaller.';

  @override
  String get commonLogOut => 'Log out';

  @override
  String serverLabel(String url) {
    return 'Server: $url';
  }

  @override
  String errorRequestTimedOut(String url) {
    return 'Request timed out. Check that the server at $url is reachable.';
  }

  @override
  String errorServerUnreachable(String url) {
    return 'Could not reach the server at $url. Make sure Django is running and the Server URL is correct.';
  }

  @override
  String get errorUploadTimedOut =>
      'Upload timed out. Check your connection and try a smaller image.';

  @override
  String get errorTooManyAttempts =>
      'Too many attempts. Please wait a moment and try again.';

  @override
  String get errorSessionExpired =>
      'Your session expired. Please log in again.';

  @override
  String errorHttpFailed(int statusCode) {
    return 'Request failed (HTTP $statusCode).';
  }

  @override
  String durationMinutes(int minutes) {
    return '$minutes min';
  }

  @override
  String durationHours(int hours) {
    return '$hours hr';
  }

  @override
  String durationHoursMinutes(int hours, int minutes) {
    return '$hours hr $minutes min';
  }

  @override
  String get countdownExpired => 'Expired';

  @override
  String countdownHoursMinutes(int hours, int minutes) {
    return '${hours}h ${minutes}m';
  }

  @override
  String countdownMinutesSeconds(int minutes, String seconds) {
    return '${minutes}m ${seconds}s';
  }

  @override
  String get relativeJustNow => 'Just now';

  @override
  String relativeMinutesAgo(int count) {
    return '${count}m ago';
  }

  @override
  String relativeHoursAgo(int count) {
    return '${count}h ago';
  }

  @override
  String relativeDaysAgo(int count) {
    return '${count}d ago';
  }

  @override
  String get vehicleTukTuk => 'Tuk-tuk';

  @override
  String get vehiclePassApp => 'PassApp';

  @override
  String get vehicleRemorque => 'Remorque';

  @override
  String get statusPending => 'Pending';

  @override
  String get statusAccepted => 'Accepted';

  @override
  String get statusConfirmed => 'Confirmed';

  @override
  String get statusApproved => 'Approved';

  @override
  String get statusCompleted => 'Completed';

  @override
  String get statusRejected => 'Rejected';

  @override
  String get statusSuspended => 'Suspended';

  @override
  String get statusCancelled => 'Cancelled';

  @override
  String get statusExpired => 'Expired';

  @override
  String get statusUnknown => 'Unknown';

  @override
  String get telegramTitle => 'Verify your phone via Telegram';

  @override
  String telegramPhoneLabel(String phone) {
    return 'Phone: $phone';
  }

  @override
  String telegramInstructions(int minutes) {
    return '1. Tap \"Open Telegram Bot\" and press Start.\n2. Share your contact in Telegram to receive a 6-digit code.\n3. Enter the code below within $minutes minutes.';
  }

  @override
  String get telegramBotNotConfigured =>
      'Telegram bot is not configured on the server yet. Ask an admin to set TELEGRAM_BOT_TOKEN and TELEGRAM_BOT_USERNAME in backend/.env.';

  @override
  String get telegramOpenBot => 'Open Telegram Bot';

  @override
  String telegramOpenError(String url) {
    return 'Could not open Telegram. Open this link manually: $url';
  }

  @override
  String get telegramDevModeNote =>
      'Dev mode is active: tapping Start in the bot sends a test code without checking your shared phone contact.';

  @override
  String get telegramCodeExpired =>
      'This verification code has expired. Please start again.';

  @override
  String get telegramCodeSent => 'Code sent — check Telegram!';

  @override
  String get telegramWaiting => 'Waiting for Telegram confirmation…';

  @override
  String get telegramCodeLabel => '6-digit code';

  @override
  String get telegramCodeInvalid => 'Enter the 6-digit code from Telegram.';

  @override
  String get telegramVerifyCode => 'Verify code';

  @override
  String get telegramStartAgain => 'Start again';

  @override
  String get telegramEditDetails => 'Edit details';

  @override
  String get loginSubtitle => 'Battambang Price Guide — Tuk-Tuk Partner App';

  @override
  String get loginIdentifierLabel => 'Phone number or username';

  @override
  String get loginIdentifierRequired => 'Enter your phone number or username.';

  @override
  String get loginPasswordLabel => 'Password';

  @override
  String get loginPasswordRequired => 'Enter your password.';

  @override
  String get loginShowPasswordTooltip => 'Show password';

  @override
  String get loginHidePasswordTooltip => 'Hide password';

  @override
  String get loginButton => 'Log in';

  @override
  String get loginCreateAccountButton => 'Create driver account';

  @override
  String get loginUnexpectedError => 'Unexpected error while logging in.';

  @override
  String get serverDialogTitle => 'Backend Server URL';

  @override
  String serverDialogHelper(String defaultUrl) {
    return 'Default: $defaultUrl\nOn a real phone over Wi-Fi, enter your PC IP (for example http://192.168.1.50:8000).';
  }

  @override
  String get serverDialogUrlLabel => 'Server URL';

  @override
  String get serverDialogReset => 'Reset default';

  @override
  String get serverDialogInvalidScheme => 'Start with http:// or https://';

  @override
  String get registerTitle => 'Driver Registration';

  @override
  String get registerStepDetails => 'Your details';

  @override
  String get registerStepVerify => 'Verify phone';

  @override
  String get registerConfirmCreateButton => 'Confirm & create account';

  @override
  String get registerUsernameLabel => 'Username *';

  @override
  String get registerUsernameHint => 'e.g. Sokha Driver';

  @override
  String get registerUsernameRequired => 'Username is required.';

  @override
  String get registerPhoneLabel => 'Phone number *';

  @override
  String get registerPhoneRequired => 'Phone number is required.';

  @override
  String get registerEmailLabel => 'Email (optional)';

  @override
  String get registerPasswordLabel => 'Password *';

  @override
  String get registerPasswordHelper => 'At least 8 characters, not common.';

  @override
  String get registerPasswordTooShort =>
      'Password must be at least 8 characters.';

  @override
  String get registerConfirmPasswordLabel => 'Confirm password *';

  @override
  String get registerPasswordsMismatch => 'Passwords do not match.';

  @override
  String get registerContinueButton => 'Continue & verify phone';

  @override
  String get registerFooterNote =>
      'Your account is only created after you verify your phone via Telegram. Next, you will submit your tuk-tuk details for admin approval.';

  @override
  String get registerExpiredNotice =>
      'Verification expired. Please start again.';

  @override
  String get registerRestartNotice => 'Please start registration again.';

  @override
  String get applyTitle => 'Driver Application';

  @override
  String get applyTitleVerifyPhone => 'Verify Phone Number';

  @override
  String get applyTitleUnderReview => 'Application Under Review';

  @override
  String get applyTitleSuspended => 'Account Suspended';

  @override
  String get applyTitleNeedsUpdate => 'Application Needs Update';

  @override
  String get applyChangePhone => 'Change phone';

  @override
  String get applyPhoneVerifyTitle => 'Phone verification required';

  @override
  String get applyPhoneVerifyMessage =>
      'Before applying as a driver, please verify your phone number via Telegram.';

  @override
  String get applyPhoneLabel => 'Phone number';

  @override
  String get applyGetTelegramCode => 'Get Telegram code';

  @override
  String get applyStatusSuspendedDesc =>
      'Your driver profile is currently suspended and hidden from visitors. Please contact a BTB Price Guide administrator.';

  @override
  String get applyStatusRejectedDesc =>
      'An administrator asked you to update your application before approving it.';

  @override
  String get applyStatusPendingDesc =>
      'Thank you for applying! An administrator is reviewing your details. Once approved, you will automatically access your bookings inbox.';

  @override
  String get applyAdminNoteTitle => 'Admin note';

  @override
  String get applySummaryVehicle => 'Vehicle';

  @override
  String get applySummaryMaxPassengers => 'Max passengers';

  @override
  String get applySummaryNationalId => 'National ID';

  @override
  String get applySummaryLicense => 'License #';

  @override
  String get applyUploadedIdLabel => 'Uploaded ID document (private)';

  @override
  String get applyEditResubmitButton => 'Edit & Resubmit Application';

  @override
  String get applyCheckingStatus => 'Checking…';

  @override
  String get applyCheckStatusButton => 'Check approval status';

  @override
  String get applyRejectionReasonTitle => 'Previous rejection reason';

  @override
  String get applyPrivacyIntro =>
      'Submit your tuk-tuk and ID details for admin verification. Your ID number and document photo are kept private and are never shown to visitors.';

  @override
  String get applyDisplayNameLabel => 'Display name (shown to visitors) *';

  @override
  String get applyVehicleTypeLabel => 'Vehicle type *';

  @override
  String get applyLicensePlateLabel => 'License plate *';

  @override
  String get applyMaxSeatsRequiredLabel => 'Max seats *';

  @override
  String get applyLanguagesSpokenLabel => 'Languages spoken';

  @override
  String get applyBioOptionalLabel => 'Short intro / bio (optional)';

  @override
  String get applyPrivateSectionTitle => 'Private verification details';

  @override
  String get applyNationalIdLabel => 'National ID number *';

  @override
  String get applyDriverLicenseOptionalLabel =>
      'Driver license number (optional)';

  @override
  String get applyProfilePhotoLabel => 'Profile photo (optional)';

  @override
  String get applyVehiclePhotoLabel => 'Vehicle photo (optional)';

  @override
  String get applyIdDocPhotoLabel => 'ID / license photo (private, optional)';

  @override
  String get applyExistingPhotoKept => 'Existing photo kept';

  @override
  String get applyExistingIdKept => 'Existing ID kept';

  @override
  String get applyResubmitButton => 'Resubmit application';

  @override
  String get applySubmitButton => 'Submit for admin approval';

  @override
  String get navBookings => 'Bookings';

  @override
  String get navRoutes => 'Routes';

  @override
  String get navAlerts => 'Alerts';

  @override
  String get navProfile => 'Profile';

  @override
  String get bookingsTitle => 'Bookings';

  @override
  String get bookingsPausedChip => 'Paused';

  @override
  String get bookingsTabPending => 'Pending';

  @override
  String bookingsTabPendingCount(int count) {
    return 'Pending ($count)';
  }

  @override
  String get bookingsTabAccepted => 'Accepted';

  @override
  String bookingsTabAcceptedCount(int count) {
    return 'Accepted ($count)';
  }

  @override
  String get bookingsTabConfirmed => 'Confirmed';

  @override
  String bookingsTabConfirmedCount(int count) {
    return 'Confirmed ($count)';
  }

  @override
  String get bookingsTabHistory => 'History';

  @override
  String get bookingsFilterAll => 'All';

  @override
  String get bookingsEmptyPendingTitle => 'No new booking requests';

  @override
  String get bookingsEmptyPendingSubtitle =>
      'Pull down to refresh. New visitor requests appear here automatically.';

  @override
  String get bookingsEmptyAcceptedTitle => 'No quotes waiting';

  @override
  String get bookingsEmptyAcceptedSubtitle =>
      'Accepted bookings waiting for the passenger to confirm appear here.';

  @override
  String get bookingsEmptyConfirmedTitle => 'No upcoming confirmed trips';

  @override
  String get bookingsEmptyConfirmedSubtitle =>
      'Once a passenger confirms your quote, the trip and their phone number appear here.';

  @override
  String get bookingsEmptyHistoryTitle => 'No past bookings yet';

  @override
  String get bookingsEmptyHistorySubtitle =>
      'Completed, cancelled, rejected, and expired trips are recorded here.';

  @override
  String get bookingsLoadingMore => 'Loading…';

  @override
  String get bookingsLoadMore => 'Load more';

  @override
  String bookingsVisitorPax(String visitorName, int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count pax',
      one: '1 pax',
    );
    return '$visitorName · $_temp0';
  }

  @override
  String bookingsEndsIn(String countdown) {
    return 'Ends in $countdown';
  }

  @override
  String bookingDetailTitle(int id) {
    return 'Booking #$id';
  }

  @override
  String get bookingNotFound => 'Booking not found.';

  @override
  String bookingPhoneFallback(String phone) {
    return 'Phone number: $phone';
  }

  @override
  String get bookingAcceptDialogTitle => 'Accept & Quote Fare';

  @override
  String get bookingQuotedFareLabel => 'Quoted fare (KHR / ៛) *';

  @override
  String get bookingNoteToPassengerLabel => 'Note to passenger (optional)';

  @override
  String get bookingNoteToPassengerHint => 'I will wait at the hotel lobby.';

  @override
  String get bookingFareRangeError => 'Enter a fare between 1 and 10,000,000៛.';

  @override
  String get bookingSendQuoteButton => 'Send quote';

  @override
  String get bookingQuoteSentSnackbar =>
      'Quote sent! Waiting for the passenger to confirm.';

  @override
  String get bookingRejectDialogTitle => 'Reject booking request?';

  @override
  String get bookingReasonOptionalLabel => 'Reason (optional)';

  @override
  String get bookingRejectReasonHint => 'e.g. Another trip overlaps';

  @override
  String get bookingRejectConfirmButton => 'Reject request';

  @override
  String get bookingRejectedSnackbar => 'Booking request rejected.';

  @override
  String get bookingCancelDialogTitle => 'Cancel this booking?';

  @override
  String get bookingCancelReasonLabel => 'Cancellation reason (optional)';

  @override
  String get bookingCancelReasonHint => 'e.g. Vehicle issue';

  @override
  String get bookingCancelConfirmButton => 'Cancel booking';

  @override
  String get bookingCancelledSnackbar => 'Booking cancelled.';

  @override
  String get bookingCompleteDialogTitle => 'Mark trip completed?';

  @override
  String bookingCompleteDialogBody(String destination, String visitorName) {
    return 'Confirm that you completed the trip to $destination with $visitorName.';
  }

  @override
  String get bookingNotYetButton => 'Not yet';

  @override
  String get bookingMarkCompletedButton => 'Mark completed';

  @override
  String get bookingCompletedSnackbar => 'Trip marked as completed.';

  @override
  String bookingPendingExpiresBanner(String countdown) {
    return 'Respond within $countdown before this request expires.';
  }

  @override
  String bookingAcceptedExpiresBanner(String countdown) {
    return 'Waiting for passenger confirmation ($countdown left).';
  }

  @override
  String get bookingTravelDateLabel => 'Travel date';

  @override
  String get bookingPickupTimeLabel => 'Pickup time';

  @override
  String get bookingPickupLocationLabel => 'Pickup location';

  @override
  String get bookingPassengerLabel => 'Passenger';

  @override
  String bookingPassengerSummary(String visitorName, int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count passengers',
      one: '1 passenger',
    );
    return '$visitorName · $_temp0';
  }

  @override
  String get bookingAgreedFareLabel => 'Agreed fare';

  @override
  String get bookingQuotedFareRowLabel => 'Quoted fare';

  @override
  String get bookingPassengerNoteLabel => 'Passenger note';

  @override
  String get bookingDriverNoteLabel => 'Your note';

  @override
  String bookingCancelledBy(String role) {
    return 'Cancelled by $role';
  }

  @override
  String get bookingCancellationNoteTitle => 'Cancellation note';

  @override
  String get bookingNoReasonProvided => 'No reason provided.';

  @override
  String get bookingRoleVisitor => 'visitor';

  @override
  String get bookingRoleDriver => 'driver';

  @override
  String get bookingRoleAdmin => 'admin';

  @override
  String get bookingVisitorPhoneLabel => 'Passenger phone (confirmed)';

  @override
  String get bookingCallButton => 'Call';

  @override
  String get bookingPhonePrivacyNotice =>
      'For privacy, the passenger’s phone number is revealed only after they confirm your booking.';

  @override
  String get bookingActionAcceptQuote => 'Accept & Quote Fare';

  @override
  String get bookingActionReject => 'Reject Request';

  @override
  String get bookingActionCancel => 'Cancel Booking';

  @override
  String get bookingActionComplete => 'Mark Trip Completed';

  @override
  String get availabilityTitle => 'Availability & Routes';

  @override
  String get availabilityAcceptingTitle => 'Accepting new bookings';

  @override
  String get availabilityAcceptingSubtitle =>
      'Turn off to pause new requests temporarily. Visitors always check your exact date/time availability against trips and blocked slots.';

  @override
  String get availabilityEnabledSnackbar =>
      'You are now visible and accepting booking requests.';

  @override
  String get availabilityPausedSnackbar =>
      'New bookings paused. Existing confirmed trips stay active.';

  @override
  String get availabilityDefaultFareError =>
      'Default fares must be between 1 and 10,000,000៛.';

  @override
  String availabilityRoutesSaved(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'Saved $count destination routes.',
      one: 'Saved 1 destination route.',
    );
    return '$_temp0';
  }

  @override
  String get availabilityVersionConflict =>
      'Your routes were updated elsewhere. The list has been refreshed — please review and tap Save routes again.';

  @override
  String get availabilityDestinationsTitle => 'Destinations I serve';

  @override
  String get availabilitySaveRoutesButton => 'Save routes';

  @override
  String get availabilityDestinationsHint =>
      'Select the Battambang attractions you drive to and optionally enter your usual fare in riel.';

  @override
  String get availabilityNoDestinations =>
      'No active destinations available yet.';

  @override
  String availabilityGuideFare(String fare) {
    return 'Guide $fare';
  }

  @override
  String get availabilityDefaultFareLabel =>
      'Your default fare (KHR, optional)';

  @override
  String get availabilityCustomDurationLabel =>
      'Your est. duration (min, optional)';

  @override
  String get availabilityCustomDurationError =>
      'Estimated duration must be between 15 and 720 minutes.';

  @override
  String get availabilityBlockedSlotsTitle => 'Blocked time slots';

  @override
  String get availabilityBlockTimeButton => 'Block time';

  @override
  String get availabilityBlockedSlotsHint =>
      'Block breaks, vehicle maintenance, or days off so visitors cannot book overlapping times.';

  @override
  String get availabilityNoBlockedSlots => 'No blocked time slots.';

  @override
  String get availabilityRemoveSlotTooltip => 'Remove';

  @override
  String get availabilityBlockDialogTitle => 'Block Time Slot';

  @override
  String get availabilityDateLabel => 'Date';

  @override
  String availabilityFromTime(String time) {
    return 'From $time';
  }

  @override
  String availabilityToTime(String time) {
    return 'To $time';
  }

  @override
  String get availabilityBlockReasonHint =>
      'Lunch break, maintenance, day off…';

  @override
  String get availabilityEndAfterStartError =>
      'End time must be after start time.';

  @override
  String get availabilityEndInFutureError =>
      'Blocked slot must end in the future.';

  @override
  String get availabilityBlockSlotConfirm => 'Block slot';

  @override
  String get destRequestSectionTitle => 'Destination suggestions';

  @override
  String get destRequestSuggestButton => 'Suggest new';

  @override
  String get destRequestSectionHint =>
      'Missing a Battambang attraction? Suggest it for moderator approval.';

  @override
  String get destRequestEmpty => 'No destination suggestions yet.';

  @override
  String get destRequestDialogTitle => 'Suggest New Destination';

  @override
  String get destRequestNameEnLabel => 'Destination name *';

  @override
  String get destRequestNameKmLabel => 'Khmer name (optional)';

  @override
  String get destRequestAreaLabel => 'Area *';

  @override
  String get destRequestLocationLabel => 'Destination location *';

  @override
  String get destRequestDurationLabel => 'Est. duration (min) *';

  @override
  String get destRequestPriceUsdLabel => 'Est. price (USD) *';

  @override
  String get destRequestDescLabel => 'Description (optional)';

  @override
  String get destRequestAdditionalInfoLabel => 'Additional info (optional)';

  @override
  String get destRequestSubmitButton => 'Submit request';

  @override
  String get destRequestSubmittedSnackbar =>
      'Destination suggestion submitted for review.';

  @override
  String get destRequestWithdrawnSnackbar =>
      'Pending destination request withdrawn.';

  @override
  String get destRequestWithdrawTooltip => 'Withdraw request';

  @override
  String get destRequestDurationError => 'Enter 15–720 min.';

  @override
  String get destRequestPriceUsdError =>
      'Enter a valid USD price (\$0.01–\$2,500).';

  @override
  String destRequestModeratorNote(String note) {
    return 'Admin note: $note';
  }

  @override
  String get notificationsTitle => 'Notifications';

  @override
  String get notificationsMarkAllRead => 'Mark all read';

  @override
  String get notificationsEmptyTitle => 'No notifications yet';

  @override
  String get notificationsEmptySubtitle =>
      'New booking requests, confirmations, and cancellations will appear here.';

  @override
  String get profileTitle => 'Driver Profile';

  @override
  String get profileUpdatedSnackbar => 'Driver profile updated.';

  @override
  String get profilePhotoButton => 'Photo';

  @override
  String get profilePublicListingTitle => 'Public listing details';

  @override
  String get profileDisplayNameLabel => 'Display name *';

  @override
  String get profileVehicleTypeLabel => 'Vehicle type';

  @override
  String get profileMaxSeatsLabel => 'Max seats';

  @override
  String get profileBioLabel => 'Short intro / bio';

  @override
  String get profileVehiclePhotoLabel => 'Vehicle photo';

  @override
  String get profileChangeButton => 'Change';

  @override
  String get profileSaveChangesButton => 'Save changes';

  @override
  String get profilePrivateInfoTitle => 'Private verification info';

  @override
  String get profilePrivateInfoSubtitle =>
      'Hidden from visitors (admin & you only)';

  @override
  String get profileDriverLicenseLabel => 'Driver license';

  @override
  String get profileLanguageTitle => 'Language';

  @override
  String get profileLanguageSubtitle =>
      'Switch app language and sync with your account';

  @override
  String get profileLogoutDialogTitle => 'Log out?';

  @override
  String get profileLogoutDialogBody =>
      'Your mobile token will be revoked. You can log back in anytime.';

  @override
  String get profileLoggingOut => 'Logging out…';
}

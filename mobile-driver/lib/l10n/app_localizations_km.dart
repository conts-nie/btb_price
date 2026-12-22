// ignore: unused_import
import 'package:intl/intl.dart' as intl;
import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Khmer Central Khmer (`km`).
class AppLocalizationsKm extends AppLocalizations {
  AppLocalizationsKm([String locale = 'km']) : super(locale);

  @override
  String get appTitle => 'BTB Driver';

  @override
  String get languageNameEnglish => 'English';

  @override
  String get languageNameKhmer => 'ភាសាខ្មែរ';

  @override
  String get commonCancel => 'បោះបង់';

  @override
  String get commonSave => 'រក្សាទុក';

  @override
  String get commonRefresh => 'ផ្ទុកឡើងវិញ';

  @override
  String get commonRetry => 'ព្យាយាមម្តងទៀត';

  @override
  String get commonBack => 'ត្រឡប់ក្រោយ';

  @override
  String get commonRequired => 'តម្រូវឱ្យបំពេញ។';

  @override
  String get commonImageTooLarge => 'រូបភាពត្រូវមានទំហំតូចជាង ឬស្មើ 5 MB។';

  @override
  String get commonLogOut => 'ចាកចេញ';

  @override
  String serverLabel(String url) {
    return 'ម៉ាស៊ីនមេ៖ $url';
  }

  @override
  String errorRequestTimedOut(String url) {
    return 'សំណើផុតកំណត់ពេលវេលា។ សូមពិនិត្យមើលថាម៉ាស៊ីនមេ $url អាចភ្ជាប់បាន។';
  }

  @override
  String errorServerUnreachable(String url) {
    return 'មិនអាចភ្ជាប់ទៅម៉ាស៊ីនមេ $url បានទេ។ សូមប្រាកដថា Django កំពុងដំណើរការ ហើយអាសយដ្ឋានម៉ាស៊ីនមេត្រឹមត្រូវ។';
  }

  @override
  String get errorUploadTimedOut =>
      'ការផ្ទុកឡើងផុតកំណត់ពេលវេលា។ សូមពិនិត្យការតភ្ជាប់របស់អ្នក ហើយសាកល្បងរូបភាពតូចជាងនេះ។';

  @override
  String get errorTooManyAttempts =>
      'ព្យាយាមច្រើនដងពេក។ សូមរង់ចាំបន្តិច រួចព្យាយាមម្តងទៀត។';

  @override
  String get errorSessionExpired =>
      'សម័យប្រើប្រាស់របស់អ្នកបានផុតកំណត់ហើយ។ សូមចូលម្តងទៀត។';

  @override
  String errorHttpFailed(int statusCode) {
    return 'សំណើបរាជ័យ (HTTP $statusCode)។';
  }

  @override
  String durationMinutes(int minutes) {
    return '$minutes នាទី';
  }

  @override
  String durationHours(int hours) {
    return '$hours ម៉ោង';
  }

  @override
  String durationHoursMinutes(int hours, int minutes) {
    return '$hours ម៉ោង $minutes នាទី';
  }

  @override
  String get countdownExpired => 'ផុតកំណត់';

  @override
  String countdownHoursMinutes(int hours, int minutes) {
    return '$hours ម៉ោង $minutes នាទី';
  }

  @override
  String countdownMinutesSeconds(int minutes, String seconds) {
    return '$minutes នាទី $seconds វិ.';
  }

  @override
  String get relativeJustNow => 'ឥឡូវនេះ';

  @override
  String relativeMinutesAgo(int count) {
    return '$count នាទីមុន';
  }

  @override
  String relativeHoursAgo(int count) {
    return '$count ម៉ោងមុន';
  }

  @override
  String relativeDaysAgo(int count) {
    return '$count ថ្ងៃមុន';
  }

  @override
  String get vehicleTukTuk => 'តុកតុក';

  @override
  String get vehiclePassApp => 'PassApp';

  @override
  String get vehicleRemorque => 'រ៉ឺម៉ក';

  @override
  String get statusPending => 'កំពុងរង់ចាំ';

  @override
  String get statusAccepted => 'បានទទួល';

  @override
  String get statusConfirmed => 'បានបញ្ជាក់';

  @override
  String get statusApproved => 'បានអនុម័ត';

  @override
  String get statusCompleted => 'បានបញ្ចប់';

  @override
  String get statusRejected => 'បានបដិសេធ';

  @override
  String get statusSuspended => 'ត្រូវបានផ្អាក';

  @override
  String get statusCancelled => 'បានបោះបង់';

  @override
  String get statusExpired => 'ផុតកំណត់';

  @override
  String get statusUnknown => 'មិនស្គាល់';

  @override
  String get telegramTitle => 'ផ្ទៀងផ្ទាត់លេខទូរស័ព្ទតាម Telegram';

  @override
  String telegramPhoneLabel(String phone) {
    return 'លេខទូរស័ព្ទ៖ $phone';
  }

  @override
  String telegramInstructions(int minutes) {
    return '១. ចុច «បើក Telegram Bot» រួចចុច Start។\n២. ចែករំលែកលេខទំនាក់ទំនងរបស់អ្នកក្នុង Telegram ដើម្បីទទួលលេខកូដ ៦ ខ្ទង់។\n៣. បញ្ចូលលេខកូដខាងក្រោមក្នុងរយៈពេល $minutes នាទី។';
  }

  @override
  String get telegramBotNotConfigured =>
      'មិនទាន់បានកំណត់ Telegram bot នៅលើម៉ាស៊ីនមេនៅឡើយទេ។ សូមសួរអ្នកគ្រប់គ្រងឱ្យកំណត់ TELEGRAM_BOT_TOKEN និង TELEGRAM_BOT_USERNAME ក្នុង backend/.env។';

  @override
  String get telegramOpenBot => 'បើក Telegram Bot';

  @override
  String telegramOpenError(String url) {
    return 'មិនអាចបើក Telegram បានទេ។ សូមបើកតំណនេះដោយដៃ៖ $url';
  }

  @override
  String get telegramDevModeNote =>
      'មុខងារអភិវឌ្ឍន៍កំពុងបើក៖ ការចុច Start ក្នុង bot នឹងផ្ញើលេខកូដសាកល្បងដោយមិនពិនិត្យលេខទំនាក់ទំនងដែលចែករំលែកទេ។';

  @override
  String get telegramCodeExpired =>
      'លេខកូដផ្ទៀងផ្ទាត់នេះបានផុតកំណត់ហើយ។ សូមចាប់ផ្តើមម្តងទៀត។';

  @override
  String get telegramCodeSent => 'បានផ្ញើលេខកូដហើយ — សូមពិនិត្យ Telegram!';

  @override
  String get telegramWaiting => 'កំពុងរង់ចាំការបញ្ជាក់ពី Telegram…';

  @override
  String get telegramCodeLabel => 'លេខកូដ ៦ ខ្ទង់';

  @override
  String get telegramCodeInvalid => 'សូមបញ្ចូលលេខកូដ ៦ ខ្ទង់ពី Telegram។';

  @override
  String get telegramVerifyCode => 'ផ្ទៀងផ្ទាត់លេខកូដ';

  @override
  String get telegramStartAgain => 'ចាប់ផ្តើមម្តងទៀត';

  @override
  String get telegramEditDetails => 'កែសម្រួលព័ត៌មាន';

  @override
  String get loginSubtitle =>
      'មគ្គុទ្ទេសក៍តម្លៃបាត់ដំបង — កម្មវិធីដៃគូអ្នកបើកតុកតុក';

  @override
  String get loginIdentifierLabel => 'លេខទូរស័ព្ទ ឬឈ្មោះអ្នកប្រើ';

  @override
  String get loginIdentifierRequired =>
      'សូមបញ្ចូលលេខទូរស័ព្ទ ឬឈ្មោះអ្នកប្រើរបស់អ្នក។';

  @override
  String get loginPasswordLabel => 'ពាក្យសម្ងាត់';

  @override
  String get loginPasswordRequired => 'សូមបញ្ចូលពាក្យសម្ងាត់របស់អ្នក។';

  @override
  String get loginShowPasswordTooltip => 'បង្ហាញពាក្យសម្ងាត់';

  @override
  String get loginHidePasswordTooltip => 'លាក់ពាក្យសម្ងាត់';

  @override
  String get loginButton => 'ចូល';

  @override
  String get loginCreateAccountButton => 'បង្កើតគណនីអ្នកបើកបរ';

  @override
  String get loginUnexpectedError => 'មានបញ្ហាមិនរំពឹងទុកពេលកំពុងចូល។';

  @override
  String get serverDialogTitle => 'អាសយដ្ឋានម៉ាស៊ីនមេ (Server URL)';

  @override
  String serverDialogHelper(String defaultUrl) {
    return 'លំនាំដើម៖ $defaultUrl\nនៅលើទូរស័ព្ទពិតតាម Wi-Fi សូមបញ្ចូលអាសយដ្ឋាន IP កុំព្យូទ័ររបស់អ្នក (ឧទាហរណ៍ http://192.168.1.50:8000)។';
  }

  @override
  String get serverDialogUrlLabel => 'អាសយដ្ឋានម៉ាស៊ីនមេ';

  @override
  String get serverDialogReset => 'កំណត់ឡើងវិញ';

  @override
  String get serverDialogInvalidScheme =>
      'ត្រូវចាប់ផ្តើមដោយ http:// ឬ https://';

  @override
  String get registerTitle => 'ការចុះឈ្មោះអ្នកបើកបរ';

  @override
  String get registerStepDetails => 'ព័ត៌មានរបស់អ្នក';

  @override
  String get registerStepVerify => 'ផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ';

  @override
  String get registerConfirmCreateButton => 'បញ្ជាក់ និងបង្កើតគណនី';

  @override
  String get registerUsernameLabel => 'ឈ្មោះអ្នកប្រើ *';

  @override
  String get registerUsernameHint => 'ឧ. Sokha Driver';

  @override
  String get registerUsernameRequired => 'ត្រូវការបញ្ចូលឈ្មោះអ្នកប្រើ។';

  @override
  String get registerPhoneLabel => 'លេខទូរស័ព្ទ *';

  @override
  String get registerPhoneRequired => 'ត្រូវការបញ្ចូលលេខទូរស័ព្ទ។';

  @override
  String get registerEmailLabel => 'អ៊ីមែល (មិនបាច់ក៏បាន)';

  @override
  String get registerPasswordLabel => 'ពាក្យសម្ងាត់ *';

  @override
  String get registerPasswordHelper =>
      'យ៉ាងតិច ៨ តួអក្សរ និងមិនមែនពាក្យសម្ងាត់ទូទៅ។';

  @override
  String get registerPasswordTooShort =>
      'ពាក្យសម្ងាត់ត្រូវមានយ៉ាងតិច ៨ តួអក្សរ។';

  @override
  String get registerConfirmPasswordLabel => 'បញ្ជាក់ពាក្យសម្ងាត់ *';

  @override
  String get registerPasswordsMismatch => 'ពាក្យសម្ងាត់ទាំងពីរមិនដូចគ្នាទេ។';

  @override
  String get registerContinueButton => 'បន្ត និងផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ';

  @override
  String get registerFooterNote =>
      'គណនីរបស់អ្នកនឹងត្រូវបានបង្កើតតែបន្ទាប់ពីអ្នកផ្ទៀងផ្ទាត់លេខទូរស័ព្ទតាម Telegram ប៉ុណ្ណោះ។ បន្ទាប់មក អ្នកនឹងបញ្ជូនព័ត៌មានតុកតុករបស់អ្នកដើម្បីឱ្យអ្នកគ្រប់គ្រងអនុម័ត។';

  @override
  String get registerExpiredNotice =>
      'ការផ្ទៀងផ្ទាត់បានផុតកំណត់ហើយ។ សូមចាប់ផ្តើមម្តងទៀត។';

  @override
  String get registerRestartNotice => 'សូមចាប់ផ្តើមការចុះឈ្មោះម្តងទៀត។';

  @override
  String get applyTitle => 'ពាក្យស្នើសុំអ្នកបើកបរ';

  @override
  String get applyTitleVerifyPhone => 'ផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ';

  @override
  String get applyTitleUnderReview => 'ពាក្យស្នើសុំកំពុងពិនិត្យ';

  @override
  String get applyTitleSuspended => 'គណនីត្រូវបានផ្អាក';

  @override
  String get applyTitleNeedsUpdate => 'ពាក្យស្នើសុំត្រូវកែសម្រួល';

  @override
  String get applyChangePhone => 'ប្តូរលេខទូរស័ព្ទ';

  @override
  String get applyPhoneVerifyTitle => 'ត្រូវការផ្ទៀងផ្ទាត់លេខទូរស័ព្ទ';

  @override
  String get applyPhoneVerifyMessage =>
      'មុនពេលដាក់ពាក្យជាអ្នកបើកបរ សូមផ្ទៀងផ្ទាត់លេខទូរស័ព្ទរបស់អ្នកតាម Telegram ជាមុនសិន។';

  @override
  String get applyPhoneLabel => 'លេខទូរស័ព្ទ';

  @override
  String get applyGetTelegramCode => 'ទទួលលេខកូដ Telegram';

  @override
  String get applyStatusSuspendedDesc =>
      'ប្រវត្តិរូបអ្នកបើកបររបស់អ្នកត្រូវបានផ្អាកជាបណ្តោះអាសន្ន ហើយត្រូវបានលាក់ពីអ្នកទស្សនា។ សូមទាក់ទងអ្នកគ្រប់គ្រង BTB Price Guide។';

  @override
  String get applyStatusRejectedDesc =>
      'អ្នកគ្រប់គ្រងបានស្នើឱ្យអ្នកកែសម្រួលពាក្យស្នើសុំរបស់អ្នកមុនពេលអនុម័ត។';

  @override
  String get applyStatusPendingDesc =>
      'អរគុណសម្រាប់ការដាក់ពាក្យ! អ្នកគ្រប់គ្រងកំពុងពិនិត្យព័ត៌មានរបស់អ្នក។ ពេលត្រូវបានអនុម័ត អ្នកនឹងអាចចូលប្រើប្រអប់ការកក់ដោយស្វ័យប្រវត្តិ។';

  @override
  String get applyAdminNoteTitle => 'កំណត់ចំណាំអ្នកគ្រប់គ្រង';

  @override
  String get applySummaryVehicle => 'យានយន្ត';

  @override
  String get applySummaryMaxPassengers => 'អ្នកដំណើរអតិបរមា';

  @override
  String get applySummaryNationalId => 'អត្តសញ្ញាណប័ណ្ណ';

  @override
  String get applySummaryLicense => 'លេខប័ណ្ណបើកបរ';

  @override
  String get applyUploadedIdLabel =>
      'ឯកសារអត្តសញ្ញាណប័ណ្ណដែលបានផ្ទុកឡើង (ឯកជន)';

  @override
  String get applyEditResubmitButton => 'កែសម្រួល និងដាក់ពាក្យឡើងវិញ';

  @override
  String get applyCheckingStatus => 'កំពុងពិនិត្យ…';

  @override
  String get applyCheckStatusButton => 'ពិនិត្យស្ថានភាពអនុម័ត';

  @override
  String get applyRejectionReasonTitle => 'មូលហេតុបដិសេធលើកមុន';

  @override
  String get applyPrivacyIntro =>
      'បញ្ជូនព័ត៌មានតុកតុក និងអត្តសញ្ញាណប័ណ្ណរបស់អ្នកដើម្បីឱ្យអ្នកគ្រប់គ្រងផ្ទៀងផ្ទាត់។ លេខអត្តសញ្ញាណប័ណ្ណ និងរូបភាពឯកសារត្រូវបានរក្សាជាការសម្ងាត់ ហើយមិនបង្ហាញដល់អ្នកទស្សនាឡើយ។';

  @override
  String get applyDisplayNameLabel => 'ឈ្មោះបង្ហាញ (បង្ហាញដល់អ្នកទស្សនា) *';

  @override
  String get applyVehicleTypeLabel => 'ប្រភេទយានយន្ត *';

  @override
  String get applyLicensePlateLabel => 'ស្លាកលេខ *';

  @override
  String get applyMaxSeatsRequiredLabel => 'ចំនួនកៅអីអតិបរមា *';

  @override
  String get applyLanguagesSpokenLabel => 'ភាសាដែលនិយាយបាន';

  @override
  String get applyBioOptionalLabel => 'ការណែនាំខ្លី / ប្រវត្តិ (មិនបាច់ក៏បាន)';

  @override
  String get applyPrivateSectionTitle => 'ព័ត៌មានផ្ទៀងផ្ទាត់ឯកជន';

  @override
  String get applyNationalIdLabel => 'លេខអត្តសញ្ញាណប័ណ្ណ *';

  @override
  String get applyDriverLicenseOptionalLabel => 'លេខប័ណ្ណបើកបរ (មិនបាច់ក៏បាន)';

  @override
  String get applyProfilePhotoLabel => 'រូបភាពប្រវត្តិរូប (មិនបាច់ក៏បាន)';

  @override
  String get applyVehiclePhotoLabel => 'រូបភាពយានយន្ត (មិនបាច់ក៏បាន)';

  @override
  String get applyIdDocPhotoLabel =>
      'រូបភាពអត្តសញ្ញាណប័ណ្ណ / ប័ណ្ណបើកបរ (ឯកជន, មិនបាច់ក៏បាន)';

  @override
  String get applyExistingPhotoKept => 'រក្សាទុករូបភាពដែលមានស្រាប់';

  @override
  String get applyExistingIdKept => 'រក្សាទុកឯកសារអត្តសញ្ញាណប័ណ្ណដែលមានស្រាប់';

  @override
  String get applyResubmitButton => 'ដាក់ពាក្យឡើងវិញ';

  @override
  String get applySubmitButton => 'ដាក់ពាក្យដើម្បីសុំការអនុម័ត';

  @override
  String get navBookings => 'ការកក់';

  @override
  String get navRoutes => 'ផ្លូវ';

  @override
  String get navAlerts => 'ការជូនដំណឹង';

  @override
  String get navProfile => 'ប្រវត្តិរូប';

  @override
  String get bookingsTitle => 'ការកក់';

  @override
  String get bookingsPausedChip => 'បានផ្អាក';

  @override
  String get bookingsTabPending => 'កំពុងរង់ចាំ';

  @override
  String bookingsTabPendingCount(int count) {
    return 'កំពុងរង់ចាំ ($count)';
  }

  @override
  String get bookingsTabAccepted => 'បានទទួល';

  @override
  String bookingsTabAcceptedCount(int count) {
    return 'បានទទួល ($count)';
  }

  @override
  String get bookingsTabConfirmed => 'បានបញ្ជាក់';

  @override
  String bookingsTabConfirmedCount(int count) {
    return 'បានបញ្ជាក់ ($count)';
  }

  @override
  String get bookingsTabHistory => 'ប្រវត្តិ';

  @override
  String get bookingsFilterAll => 'ទាំងអស់';

  @override
  String get bookingsEmptyPendingTitle => 'មិនមានសំណើកក់ថ្មីទេ';

  @override
  String get bookingsEmptyPendingSubtitle =>
      'អូសចុះក្រោមដើម្បីផ្ទុកឡើងវិញ។ សំណើថ្មីពីអ្នកទស្សនានឹងបង្ហាញនៅទីនេះដោយស្វ័យប្រវត្តិ។';

  @override
  String get bookingsEmptyAcceptedTitle => 'មិនមានការផ្តល់តម្លៃកំពុងរង់ចាំទេ';

  @override
  String get bookingsEmptyAcceptedSubtitle =>
      'ការកក់ដែលបានទទួល និងកំពុងរង់ចាំអ្នកដំណើរបញ្ជាក់នឹងបង្ហាញនៅទីនេះ។';

  @override
  String get bookingsEmptyConfirmedTitle =>
      'មិនមានដំណើរដែលបានបញ្ជាក់នាពេលខាងមុខទេ';

  @override
  String get bookingsEmptyConfirmedSubtitle =>
      'នៅពេលអ្នកដំណើរបញ្ជាក់តម្លៃរបស់អ្នក ដំណើរ និងលេខទូរស័ព្ទរបស់ពួកគេនឹងបង្ហាញនៅទីនេះ។';

  @override
  String get bookingsEmptyHistoryTitle => 'មិនទាន់មានប្រវត្តិការកក់ទេ';

  @override
  String get bookingsEmptyHistorySubtitle =>
      'ដំណើរដែលបានបញ្ចប់ បានបោះបង់ បានបដិសេធ និងផុតកំណត់ត្រូវបានកត់ត្រានៅទីនេះ។';

  @override
  String get bookingsLoadingMore => 'កំពុងផ្ទុក…';

  @override
  String get bookingsLoadMore => 'ផ្ទុកបន្ថែម';

  @override
  String bookingsVisitorPax(String visitorName, int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: '$count នាក់',
    );
    return '$visitorName · $_temp0';
  }

  @override
  String bookingsEndsIn(String countdown) {
    return 'នៅសល់ $countdown';
  }

  @override
  String bookingDetailTitle(int id) {
    return 'ការកក់ #$id';
  }

  @override
  String get bookingNotFound => 'រកមិនឃើញការកក់នេះទេ។';

  @override
  String bookingPhoneFallback(String phone) {
    return 'លេខទូរស័ព្ទ៖ $phone';
  }

  @override
  String get bookingAcceptDialogTitle => 'ទទួល និងផ្តល់តម្លៃជិះ';

  @override
  String get bookingQuotedFareLabel => 'តម្លៃជិះដែលផ្តល់ជូន (រៀល / ៛) *';

  @override
  String get bookingNoteToPassengerLabel =>
      'កំណត់ចំណាំទៅអ្នកដំណើរ (មិនបាច់ក៏បាន)';

  @override
  String get bookingNoteToPassengerHint =>
      'ខ្ញុំនឹងរង់ចាំនៅកន្លែងទទួលភ្ញៀវសណ្ឋាគារ។';

  @override
  String get bookingFareRangeError =>
      'សូមបញ្ចូលតម្លៃចន្លោះពី 1 ដល់ 10,000,000៛។';

  @override
  String get bookingSendQuoteButton => 'ផ្ញើតម្លៃ';

  @override
  String get bookingQuoteSentSnackbar =>
      'បានផ្ញើតម្លៃហើយ! កំពុងរង់ចាំអ្នកដំណើរបញ្ជាក់។';

  @override
  String get bookingRejectDialogTitle => 'បដិសេធសំណើកក់នេះមែនទេ?';

  @override
  String get bookingReasonOptionalLabel => 'មូលហេតុ (មិនបាច់ក៏បាន)';

  @override
  String get bookingRejectReasonHint => 'ឧ. ជាន់ពេលជាមួយដំណើរផ្សេង';

  @override
  String get bookingRejectConfirmButton => 'បដិសេធសំណើ';

  @override
  String get bookingRejectedSnackbar => 'បានបដិសេធសំណើកក់ហើយ។';

  @override
  String get bookingCancelDialogTitle => 'បោះបង់ការកក់នេះមែនទេ?';

  @override
  String get bookingCancelReasonLabel => 'មូលហេតុនៃការបោះបង់ (មិនបាច់ក៏បាន)';

  @override
  String get bookingCancelReasonHint => 'ឧ. បញ្ហាយានយន្ត';

  @override
  String get bookingCancelConfirmButton => 'បោះបង់ការកក់';

  @override
  String get bookingCancelledSnackbar => 'បានបោះបង់ការកក់ហើយ។';

  @override
  String get bookingCompleteDialogTitle => 'សម្គាល់ថាដំណើរបានបញ្ចប់មែនទេ?';

  @override
  String bookingCompleteDialogBody(String destination, String visitorName) {
    return 'បញ្ជាក់ថាអ្នកបានបញ្ចប់ដំណើរទៅកាន់ $destination ជាមួយ $visitorName។';
  }

  @override
  String get bookingNotYetButton => 'មិនទាន់ទេ';

  @override
  String get bookingMarkCompletedButton => 'សម្គាល់ថាបានបញ្ចប់';

  @override
  String get bookingCompletedSnackbar => 'បានសម្គាល់ថាដំណើរបានបញ្ចប់ហើយ។';

  @override
  String bookingPendingExpiresBanner(String countdown) {
    return 'សូមឆ្លើយតបក្នុងរយៈពេល $countdown មុនពេលសំណើនេះផុតកំណត់។';
  }

  @override
  String bookingAcceptedExpiresBanner(String countdown) {
    return 'កំពុងរង់ចាំការបញ្ជាក់ពីអ្នកដំណើរ (នៅសល់ $countdown)។';
  }

  @override
  String get bookingTravelDateLabel => 'កាលបរិច្ឆេទធ្វើដំណើរ';

  @override
  String get bookingPickupTimeLabel => 'ម៉ោងទៅទទួល';

  @override
  String get bookingPickupLocationLabel => 'ទីតាំងទៅទទួល';

  @override
  String get bookingPassengerLabel => 'អ្នកដំណើរ';

  @override
  String bookingPassengerSummary(String visitorName, int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'អ្នកដំណើរ $count នាក់',
    );
    return '$visitorName · $_temp0';
  }

  @override
  String get bookingAgreedFareLabel => 'តម្លៃព្រមព្រៀង';

  @override
  String get bookingQuotedFareRowLabel => 'តម្លៃដែលបានផ្តល់ជូន';

  @override
  String get bookingPassengerNoteLabel => 'កំណត់ចំណាំអ្នកដំណើរ';

  @override
  String get bookingDriverNoteLabel => 'កំណត់ចំណាំរបស់អ្នក';

  @override
  String bookingCancelledBy(String role) {
    return 'បានបោះបង់ដោយ $role';
  }

  @override
  String get bookingCancellationNoteTitle => 'កំណត់ចំណាំការបោះបង់';

  @override
  String get bookingNoReasonProvided => 'មិនមានមូលហេតុទេ។';

  @override
  String get bookingRoleVisitor => 'អ្នកទស្សនា';

  @override
  String get bookingRoleDriver => 'អ្នកបើកបរ';

  @override
  String get bookingRoleAdmin => 'អ្នកគ្រប់គ្រង';

  @override
  String get bookingVisitorPhoneLabel => 'លេខទូរស័ព្ទអ្នកដំណើរ (បានបញ្ជាក់)';

  @override
  String get bookingCallButton => 'ហៅទូរស័ព្ទ';

  @override
  String get bookingPhonePrivacyNotice =>
      'ដើម្បីភាពឯកជន លេខទូរស័ព្ទអ្នកដំណើរនឹងបង្ហាញតែបន្ទាប់ពីពួកគេបញ្ជាក់ការកក់របស់អ្នកប៉ុណ្ណោះ។';

  @override
  String get bookingActionAcceptQuote => 'ទទួល និងផ្តល់តម្លៃជិះ';

  @override
  String get bookingActionReject => 'បដិសេធសំណើ';

  @override
  String get bookingActionCancel => 'បោះបង់ការកក់';

  @override
  String get bookingActionComplete => 'សម្គាល់ថាដំណើរបានបញ្ចប់';

  @override
  String get availabilityTitle => 'ភាពទំនេរ និងផ្លូវ';

  @override
  String get availabilityAcceptingTitle => 'ទទួលការកក់ថ្មី';

  @override
  String get availabilityAcceptingSubtitle =>
      'បិទដើម្បីផ្អាកសំណើថ្មីជាបណ្តោះអាសន្ន។ អ្នកទស្សនាតែងពិនិត្យភាពទំនេរតាមកាលបរិច្ឆេទ និងម៉ោងជាក់លាក់ធៀបនឹងដំណើរ និងម៉ោងដែលបានបិទរបស់អ្នក។';

  @override
  String get availabilityEnabledSnackbar =>
      'ឥឡូវអ្នកត្រូវបានបង្ហាញ និងកំពុងទទួលសំណើកក់។';

  @override
  String get availabilityPausedSnackbar =>
      'បានផ្អាកការកក់ថ្មីហើយ។ ដំណើរដែលបានបញ្ជាក់រួចនៅតែដំណើរការដដែល។';

  @override
  String get availabilityDefaultFareError =>
      'តម្លៃជិះលំនាំដើមត្រូវនៅចន្លោះពី 1 ដល់ 10,000,000៛។';

  @override
  String availabilityRoutesSaved(int count) {
    String _temp0 = intl.Intl.pluralLogic(
      count,
      locale: localeName,
      other: 'បានរក្សាទុកផ្លូវគោលដៅចំនួន $count។',
    );
    return '$_temp0';
  }

  @override
  String get availabilityVersionConflict =>
      'ផ្លូវរបស់អ្នកត្រូវបានធ្វើបច្ចុប្បន្នភាពនៅកន្លែងផ្សេង។ បញ្ជីត្រូវបានផ្ទុកឡើងវិញហើយ — សូមពិនិត្យមើល ហើយចុច រក្សាទុកផ្លូវ ម្តងទៀត។';

  @override
  String get availabilityDestinationsTitle => 'គោលដៅដែលខ្ញុំបម្រើ';

  @override
  String get availabilitySaveRoutesButton => 'រក្សាទុកផ្លូវ';

  @override
  String get availabilityDestinationsHint =>
      'ជ្រើសរើសតំបន់ទេសចរណ៍ខេត្តបាត់ដំបងដែលអ្នកដឹកភ្ញៀវទៅ និងអាចបញ្ចូលតម្លៃជិះធម្មតារបស់អ្នកជារៀល។';

  @override
  String get availabilityNoDestinations => 'មិនទាន់មានគោលដៅសកម្មនៅឡើយទេ។';

  @override
  String availabilityGuideFare(String fare) {
    return 'តម្លៃណែនាំ $fare';
  }

  @override
  String get availabilityDefaultFareLabel =>
      'តម្លៃលំនាំដើមរបស់អ្នក (រៀល, មិនបាច់ក៏បាន)';

  @override
  String get availabilityCustomDurationLabel =>
      'រយៈពេលប៉ាន់ស្មានរបស់អ្នក (នាទី, មិនបាច់ក៏បាន)';

  @override
  String get availabilityCustomDurationError =>
      'រយៈពេលប៉ាន់ស្មានត្រូវនៅចន្លោះ 15 ដល់ 720 នាទី។';

  @override
  String get availabilityBlockedSlotsTitle => 'ម៉ោងដែលបានបិទ';

  @override
  String get availabilityBlockTimeButton => 'បិទម៉ោង';

  @override
  String get availabilityBlockedSlotsHint =>
      'បិទម៉ោងសម្រាក ជួសជុលយានយន្ត ឬថ្ងៃឈប់សម្រាក ដើម្បីកុំឱ្យអ្នកទស្សនាកក់ជាន់ពេល។';

  @override
  String get availabilityNoBlockedSlots => 'មិនមានម៉ោងដែលបានបិទទេ។';

  @override
  String get availabilityRemoveSlotTooltip => 'ដកចេញ';

  @override
  String get availabilityBlockDialogTitle => 'បិទចន្លោះម៉ោង';

  @override
  String get availabilityDateLabel => 'កាលបរិច្ឆេទ';

  @override
  String availabilityFromTime(String time) {
    return 'ពី $time';
  }

  @override
  String availabilityToTime(String time) {
    return 'ដល់ $time';
  }

  @override
  String get availabilityBlockReasonHint =>
      'សម្រាកអាហារថ្ងៃត្រង់ ជួសជុល ថ្ងៃឈប់សម្រាក…';

  @override
  String get availabilityEndAfterStartError =>
      'ម៉ោងបញ្ចប់ត្រូវតែនៅក្រោយម៉ោងចាប់ផ្តើម។';

  @override
  String get availabilityEndInFutureError =>
      'ម៉ោងដែលបានបិទត្រូវបញ្ចប់នៅពេលអនាគត។';

  @override
  String get availabilityBlockSlotConfirm => 'បិទម៉ោង';

  @override
  String get destRequestSectionTitle => 'សំណើគោលដៅថ្មី';

  @override
  String get destRequestSuggestButton => 'ស្នើគោលដៅថ្មី';

  @override
  String get destRequestSectionHint =>
      'ខ្វះតំបន់ទេសចរណ៍នៅបាត់ដំបងមែនទេ? ស្នើវាដើម្បីឱ្យអ្នកគ្រប់គ្រងអនុម័ត។';

  @override
  String get destRequestEmpty => 'មិនទាន់មានសំណើគោលដៅថ្មីទេ។';

  @override
  String get destRequestDialogTitle => 'ស្នើគោលដៅទេសចរណ៍ថ្មី';

  @override
  String get destRequestNameEnLabel => 'ឈ្មោះគោលដៅ *';

  @override
  String get destRequestNameKmLabel => 'ឈ្មោះភាសាខ្មែរ (មិនបាច់ក៏បាន)';

  @override
  String get destRequestAreaLabel => 'តំបន់ *';

  @override
  String get destRequestLocationLabel => 'ទីតាំងគោលដៅ *';

  @override
  String get destRequestDurationLabel => 'រយៈពេលប៉ាន់ស្មាន (នាទី) *';

  @override
  String get destRequestPriceUsdLabel => 'តម្លៃប៉ាន់ស្មាន (USD) *';

  @override
  String get destRequestDescLabel => 'ការពិពណ៌នា (មិនបាច់ក៏បាន)';

  @override
  String get destRequestAdditionalInfoLabel => 'ព័ត៌មានបន្ថែម (មិនបាច់ក៏បាន)';

  @override
  String get destRequestSubmitButton => 'ផ្ញើសំណើ';

  @override
  String get destRequestSubmittedSnackbar =>
      'បានផ្ញើសំណើគោលដៅថ្មីដើម្បីត្រួតពិនិត្យហើយ។';

  @override
  String get destRequestWithdrawnSnackbar => 'បានដកសំណើគោលដៅកំពុងរង់ចាំវិញហើយ។';

  @override
  String get destRequestWithdrawTooltip => 'ដកសំណើវិញ';

  @override
  String get destRequestDurationError => 'បញ្ចូល 15–720 នាទី។';

  @override
  String get destRequestPriceUsdError =>
      'បញ្ចូលតម្លៃដុល្លារត្រឹមត្រូវ (\$0.01–\$2,500)។';

  @override
  String destRequestModeratorNote(String note) {
    return 'កំណត់ចំណាំអ្នកគ្រប់គ្រង៖ $note';
  }

  @override
  String get notificationsTitle => 'ការជូនដំណឹង';

  @override
  String get notificationsMarkAllRead => 'សម្គាល់ទាំងអស់ថាបានអាន';

  @override
  String get notificationsEmptyTitle => 'មិនទាន់មានការជូនដំណឹងទេ';

  @override
  String get notificationsEmptySubtitle =>
      'សំណើកក់ថ្មី ការបញ្ជាក់ និងការបោះបង់នឹងបង្ហាញនៅទីនេះ។';

  @override
  String get profileTitle => 'ប្រវត្តិរូបអ្នកបើកបរ';

  @override
  String get profileUpdatedSnackbar =>
      'បានធ្វើបច្ចុប្បន្នភាពប្រវត្តិរូបអ្នកបើកបរហើយ។';

  @override
  String get profilePhotoButton => 'រូបភាព';

  @override
  String get profilePublicListingTitle => 'ព័ត៌មានបង្ហាញជាសាធារណៈ';

  @override
  String get profileDisplayNameLabel => 'ឈ្មោះបង្ហាញ *';

  @override
  String get profileVehicleTypeLabel => 'ប្រភេទយានយន្ត';

  @override
  String get profileMaxSeatsLabel => 'ចំនួនកៅអីអតិបរមា';

  @override
  String get profileBioLabel => 'ការណែនាំខ្លី / ប្រវត្តិ';

  @override
  String get profileVehiclePhotoLabel => 'រូបភាពយានយន្ត';

  @override
  String get profileChangeButton => 'ប្តូរ';

  @override
  String get profileSaveChangesButton => 'រក្សាទុកការផ្លាស់ប្តូរ';

  @override
  String get profilePrivateInfoTitle => 'ព័ត៌មានផ្ទៀងផ្ទាត់ឯកជន';

  @override
  String get profilePrivateInfoSubtitle =>
      'លាក់ពីអ្នកទស្សនា (សម្រាប់តែអ្នកគ្រប់គ្រង និងអ្នកប៉ុណ្ណោះ)';

  @override
  String get profileDriverLicenseLabel => 'ប័ណ្ណបើកបរ';

  @override
  String get profileLanguageTitle => 'ភាសា';

  @override
  String get profileLanguageSubtitle =>
      'ប្តូរភាសាកម្មវិធី និងធ្វើសមកាលកម្មជាមួយគណនីរបស់អ្នក';

  @override
  String get profileLogoutDialogTitle => 'ចាកចេញមែនទេ?';

  @override
  String get profileLogoutDialogBody =>
      'ថូខឹនទូរស័ព្ទរបស់អ្នកនឹងត្រូវបានដកហូត។ អ្នកអាចចូលវិញបានគ្រប់ពេល។';

  @override
  String get profileLoggingOut => 'កំពុងចាកចេញ…';
}

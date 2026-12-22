import 'dart:typed_data';

int? _asInt(dynamic value) {
  if (value == null) return null;
  if (value is int) return value;
  if (value is num) return value.toInt();
  return int.tryParse(value.toString());
}

DateTime? _asDateTime(dynamic value) {
  if (value == null) return null;
  final str = value.toString().trim();
  if (str.isEmpty) return null;
  return DateTime.tryParse(str);
}

String _asString(dynamic value) => value?.toString() ?? '';

bool _asBool(dynamic value) => value == true;

class UserModel {
  const UserModel({
    required this.id,
    required this.username,
    required this.email,
    required this.phone,
    required this.phoneVerified,
    required this.language,
    required this.role,
    required this.isModerator,
    required this.isDriver,
    required this.isApprovedDriver,
  });

  final int id;
  final String username;
  final String email;
  final String phone;
  final bool phoneVerified;
  final String language;
  final String role;
  final bool isModerator;
  final bool isDriver;
  final bool isApprovedDriver;

  factory UserModel.fromJson(Map<String, dynamic> json) {
    return UserModel(
      id: _asInt(json['id']) ?? 0,
      username: _asString(json['username']),
      email: _asString(json['email']),
      phone: _asString(json['phone']),
      phoneVerified: _asBool(json['phone_verified']),
      language: _asString(json['language']).isEmpty
          ? 'en'
          : _asString(json['language']),
      role: _asString(json['role']),
      isModerator: _asBool(json['is_moderator']),
      isDriver: _asBool(json['is_driver']),
      isApprovedDriver: _asBool(json['is_approved_driver']),
    );
  }

  Map<String, dynamic> toJson() => {
    'id': id,
    'username': username,
    'email': email,
    'phone': phone,
    'phone_verified': phoneVerified,
    'language': language,
    'role': role,
    'is_moderator': isModerator,
    'is_driver': isDriver,
    'is_approved_driver': isApprovedDriver,
  };
}

class DriverDestinationModel {
  const DriverDestinationModel({
    required this.destinationId,
    required this.destinationNameEn,
    required this.destinationNameKm,
    required this.estimatedDurationMinutes,
    required this.defaultFareRiel,
  });

  final int destinationId;
  final String destinationNameEn;
  final String destinationNameKm;
  final int estimatedDurationMinutes;
  final int? defaultFareRiel;

  factory DriverDestinationModel.fromJson(Map<String, dynamic> json) {
    return DriverDestinationModel(
      destinationId: _asInt(json['destination']) ?? 0,
      destinationNameEn: _asString(json['destination_name_en']),
      destinationNameKm: _asString(json['destination_name_km']),
      estimatedDurationMinutes:
          _asInt(json['estimated_duration_minutes']) ?? 120,
      defaultFareRiel: _asInt(json['default_fare_riel']),
    );
  }
}

class DriverDestinationInput {
  const DriverDestinationInput({
    required this.destinationId,
    this.defaultFareRiel,
  });

  final int destinationId;
  final int? defaultFareRiel;

  Map<String, dynamic> toJson() => {
    'destination': destinationId,
    'default_fare_riel': defaultFareRiel,
  };
}

class DriverProfileModel {
  const DriverProfileModel({
    required this.id,
    required this.userId,
    required this.username,
    required this.phone,
    required this.phoneVerified,
    required this.displayName,
    required this.avatarUrl,
    required this.bio,
    required this.languagesSpoken,
    required this.vehicleType,
    required this.vehiclePlate,
    required this.vehiclePhotoUrl,
    required this.maxPassengers,
    required this.nationalIdNumber,
    required this.licenseNumber,
    required this.hasIdDocument,
    required this.idDocumentUrl,
    required this.approvalStatus,
    required this.reviewedByUsername,
    required this.reviewedAt,
    required this.reviewNote,
    required this.isAcceptingBookings,
    required this.destinations,
  });

  final int id;
  final int userId;
  final String username;
  final String phone;
  final bool phoneVerified;
  final String displayName;
  final String? avatarUrl;
  final String bio;
  final String languagesSpoken;
  final String vehicleType;
  final String vehiclePlate;
  final String? vehiclePhotoUrl;
  final int maxPassengers;
  final String nationalIdNumber;
  final String licenseNumber;
  final bool hasIdDocument;
  final String? idDocumentUrl;
  final String approvalStatus;
  final String reviewedByUsername;
  final DateTime? reviewedAt;
  final String reviewNote;
  final bool isAcceptingBookings;
  final List<DriverDestinationModel> destinations;

  bool get isApproved => approvalStatus == 'approved';
  bool get isPending => approvalStatus == 'pending';
  bool get isRejected => approvalStatus == 'rejected';
  bool get isSuspended => approvalStatus == 'suspended';

  int? defaultFareForDestination(int destinationId) {
    for (final item in destinations) {
      if (item.destinationId == destinationId) {
        return item.defaultFareRiel;
      }
    }
    return null;
  }

  DriverProfileModel copyWith({
    bool? isAcceptingBookings,
    List<DriverDestinationModel>? destinations,
  }) {
    return DriverProfileModel(
      id: id,
      userId: userId,
      username: username,
      phone: phone,
      phoneVerified: phoneVerified,
      displayName: displayName,
      avatarUrl: avatarUrl,
      bio: bio,
      languagesSpoken: languagesSpoken,
      vehicleType: vehicleType,
      vehiclePlate: vehiclePlate,
      vehiclePhotoUrl: vehiclePhotoUrl,
      maxPassengers: maxPassengers,
      nationalIdNumber: nationalIdNumber,
      licenseNumber: licenseNumber,
      hasIdDocument: hasIdDocument,
      idDocumentUrl: idDocumentUrl,
      approvalStatus: approvalStatus,
      reviewedByUsername: reviewedByUsername,
      reviewedAt: reviewedAt,
      reviewNote: reviewNote,
      isAcceptingBookings: isAcceptingBookings ?? this.isAcceptingBookings,
      destinations: destinations ?? this.destinations,
    );
  }

  factory DriverProfileModel.fromJson(Map<String, dynamic> json) {
    final rawDestinations = json['destinations'];
    final destinations = rawDestinations is List
        ? rawDestinations
              .whereType<Map<String, dynamic>>()
              .map(DriverDestinationModel.fromJson)
              .toList()
        : <DriverDestinationModel>[];

    final avatar = _asString(json['avatar_url']);
    final vehiclePhoto = _asString(json['vehicle_photo_url']);
    final idDoc = _asString(json['id_document_url']);

    return DriverProfileModel(
      id: _asInt(json['id']) ?? 0,
      userId: _asInt(json['user']) ?? 0,
      username: _asString(json['username']),
      phone: _asString(json['phone']),
      phoneVerified: _asBool(json['phone_verified']),
      displayName: _asString(json['display_name']),
      avatarUrl: avatar.isEmpty ? null : avatar,
      bio: _asString(json['bio']),
      languagesSpoken: _asString(json['languages_spoken']),
      vehicleType: _asString(json['vehicle_type']).isEmpty
          ? 'tuk_tuk'
          : _asString(json['vehicle_type']),
      vehiclePlate: _asString(json['vehicle_plate']),
      vehiclePhotoUrl: vehiclePhoto.isEmpty ? null : vehiclePhoto,
      maxPassengers: _asInt(json['max_passengers']) ?? 4,
      nationalIdNumber: _asString(json['national_id_number']),
      licenseNumber: _asString(json['license_number']),
      hasIdDocument: _asBool(json['has_id_document']),
      idDocumentUrl: idDoc.isEmpty ? null : idDoc,
      approvalStatus: _asString(json['approval_status']),
      reviewedByUsername: _asString(json['reviewed_by_username']),
      reviewedAt: _asDateTime(json['reviewed_at']),
      reviewNote: _asString(json['review_note']),
      isAcceptingBookings: _asBool(json['is_accepting_bookings']),
      destinations: destinations,
    );
  }
}

class DestinationModel {
  const DestinationModel({
    required this.id,
    required this.nameEn,
    required this.nameKm,
    required this.areaName,
    required this.estimatedDurationMinutes,
    required this.suggestedFareRiel,
    required this.photoUrl,
  });

  final int id;
  final String nameEn;
  final String nameKm;
  final String areaName;
  final int estimatedDurationMinutes;
  final int? suggestedFareRiel;
  final String? photoUrl;

  factory DestinationModel.fromJson(Map<String, dynamic> json) {
    final photo = _asString(json['photo_url']);
    return DestinationModel(
      id: _asInt(json['id']) ?? 0,
      nameEn: _asString(json['name_en']),
      nameKm: _asString(json['name_km']),
      areaName: _asString(json['area_name']),
      estimatedDurationMinutes:
          _asInt(json['estimated_duration_minutes']) ?? 120,
      suggestedFareRiel: _asInt(json['suggested_fare_riel']),
      photoUrl: photo.isEmpty ? null : photo,
    );
  }
}

class BlockedSlotModel {
  const BlockedSlotModel({
    required this.id,
    required this.startAt,
    required this.endAt,
    required this.reason,
  });

  final int id;
  final DateTime startAt;
  final DateTime endAt;
  final String reason;

  factory BlockedSlotModel.fromJson(Map<String, dynamic> json) {
    return BlockedSlotModel(
      id: _asInt(json['id']) ?? 0,
      startAt: _asDateTime(json['start_at']) ?? DateTime.now(),
      endAt: _asDateTime(json['end_at']) ?? DateTime.now(),
      reason: _asString(json['reason']),
    );
  }
}

class BookingModel {
  const BookingModel({
    required this.id,
    required this.status,
    required this.destinationId,
    required this.destinationNameEn,
    required this.destinationNameKm,
    required this.visitorName,
    required this.pickupLocation,
    required this.pickupAreaName,
    required this.travelDate,
    required this.pickupTime,
    required this.durationMinutes,
    required this.startAt,
    required this.endAt,
    required this.passengerCount,
    required this.visitorMessage,
    required this.quotedFareRiel,
    required this.agreedFareRiel,
    required this.driverNote,
    required this.visitorPhone,
    required this.expiresAt,
    required this.cancelledByRole,
    required this.cancellationReason,
    required this.createdAt,
  });

  final int id;
  final String status;
  final int destinationId;
  final String destinationNameEn;
  final String destinationNameKm;
  final String visitorName;
  final String pickupLocation;
  final String pickupAreaName;
  final String travelDate;
  final String pickupTime;
  final int durationMinutes;
  final DateTime? startAt;
  final DateTime? endAt;
  final int passengerCount;
  final String visitorMessage;
  final int? quotedFareRiel;
  final int? agreedFareRiel;
  final String driverNote;
  final String visitorPhone;
  final DateTime? expiresAt;
  final String cancelledByRole;
  final String cancellationReason;
  final DateTime? createdAt;

  bool get isPending => status == 'pending';
  bool get isAccepted => status == 'accepted';
  bool get isConfirmed => status == 'confirmed';
  bool get isHistory =>
      status == 'completed' ||
      status == 'rejected' ||
      status == 'cancelled' ||
      status == 'expired';

  /// Effective fare to display (agreed once confirmed, otherwise quoted).
  int? get displayFareRiel => agreedFareRiel ?? quotedFareRiel;

  factory BookingModel.fromJson(Map<String, dynamic> json) {
    return BookingModel(
      id: _asInt(json['id']) ?? 0,
      status: _asString(json['status']),
      destinationId: _asInt(json['destination']) ?? 0,
      destinationNameEn: _asString(json['destination_name_en']),
      destinationNameKm: _asString(json['destination_name_km']),
      visitorName: _asString(json['visitor_name']),
      pickupLocation: _asString(json['pickup_location']),
      pickupAreaName: _asString(json['pickup_area_name']),
      travelDate: _asString(json['travel_date']),
      pickupTime: _asString(json['pickup_time']),
      durationMinutes: _asInt(json['duration_minutes']) ?? 120,
      startAt: _asDateTime(json['start_at']),
      endAt: _asDateTime(json['end_at']),
      passengerCount: _asInt(json['passenger_count']) ?? 1,
      visitorMessage: _asString(json['visitor_message']),
      quotedFareRiel: _asInt(json['quoted_fare_riel']),
      agreedFareRiel: _asInt(json['agreed_fare_riel']),
      driverNote: _asString(json['driver_note']),
      visitorPhone: _asString(json['visitor_phone']),
      expiresAt: _asDateTime(json['expires_at']),
      cancelledByRole: _asString(json['cancelled_by_role']),
      cancellationReason: _asString(json['cancellation_reason']),
      createdAt: _asDateTime(json['created_at']),
    );
  }
}

class NotificationModel {
  const NotificationModel({
    required this.id,
    required this.kind,
    required this.title,
    required this.message,
    required this.metadata,
    required this.linkUrl,
    required this.isRead,
    required this.createdAt,
  });

  final int id;
  final String kind;
  final String title;
  final String message;
  final Map<String, dynamic> metadata;
  final String linkUrl;
  final bool isRead;
  final DateTime? createdAt;

  int? get bookingId => _asInt(metadata['booking_id']);

  NotificationModel copyWith({bool? isRead}) {
    return NotificationModel(
      id: id,
      kind: kind,
      title: title,
      message: message,
      metadata: metadata,
      linkUrl: linkUrl,
      isRead: isRead ?? this.isRead,
      createdAt: createdAt,
    );
  }

  factory NotificationModel.fromJson(Map<String, dynamic> json) {
    final rawMeta = json['metadata'];
    return NotificationModel(
      id: _asInt(json['id']) ?? 0,
      kind: _asString(json['kind']),
      title: _asString(json['title']),
      message: _asString(json['message']),
      metadata: rawMeta is Map<String, dynamic>
          ? rawMeta
          : <String, dynamic>{},
      linkUrl: _asString(json['link_url']),
      isRead: _asBool(json['is_read']),
      createdAt: _asDateTime(json['created_at']),
    );
  }
}

class NotificationFeed {
  const NotificationFeed({required this.unreadCount, required this.results});

  final int unreadCount;
  final List<NotificationModel> results;
}

class PaginatedBookings {
  const PaginatedBookings({
    required this.count,
    required this.hasNext,
    required this.results,
  });

  final int count;
  final bool hasNext;
  final List<BookingModel> results;
}

/// Shared verification payload returned by both `/api/auth/mobile/register/*`
/// and `/api/auth/verify-phone/*`.
class TelegramVerificationState {
  const TelegramVerificationState({
    required this.step,
    required this.registrationKey,
    required this.pendingPhone,
    required this.botReady,
    required this.botLink,
    required this.codeSent,
    required this.expiresAt,
    required this.ttlMinutes,
    required this.devMode,
    required this.hasActiveVerification,
  });

  final String step;
  final String registrationKey;
  final String pendingPhone;
  final bool botReady;
  final String botLink;
  final bool codeSent;
  final DateTime? expiresAt;
  final int ttlMinutes;
  final bool devMode;
  final bool hasActiveVerification;

  bool get isExpired {
    if (expiresAt == null) return false;
    return DateTime.now().isAfter(expiresAt!);
  }

  factory TelegramVerificationState.fromJson(
    Map<String, dynamic> json, {
    String? fallbackKey,
  }) {
    final key = _asString(json['registration_key']);
    return TelegramVerificationState(
      step: _asString(json['step']).isEmpty ? 'verify' : _asString(json['step']),
      registrationKey: key.isNotEmpty ? key : (fallbackKey ?? ''),
      pendingPhone: _asString(json['pending_phone']),
      botReady: _asBool(json['bot_ready']),
      botLink: _asString(json['bot_link']),
      codeSent: _asBool(json['code_sent']),
      expiresAt: _asDateTime(json['expires_at']),
      ttlMinutes: _asInt(json['ttl_minutes']) ?? 10,
      devMode: _asBool(json['dev_mode']),
      hasActiveVerification: _asBool(json['has_active_verification']),
    );
  }
}

class AuthResponse {
  const AuthResponse({required this.token, required this.user});

  final String token;
  final UserModel user;
}

/// Platform-safe image payload (works on Android, iOS, Web, and desktop).
class UploadFile {
  const UploadFile({
    required this.filename,
    required this.bytes,
    this.mimeType,
  });

  final String filename;
  final Uint8List bytes;
  final String? mimeType;
}

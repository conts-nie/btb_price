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
    this.customDurationMinutes,
    required this.defaultFareRiel,
  });

  final int destinationId;
  final String destinationNameEn;
  final String destinationNameKm;
  final int estimatedDurationMinutes;
  final int? customDurationMinutes;
  final int? defaultFareRiel;

  factory DriverDestinationModel.fromJson(Map<String, dynamic> json) {
    return DriverDestinationModel(
      destinationId: _asInt(json['destination']) ?? 0,
      destinationNameEn: _asString(json['destination_name_en']),
      destinationNameKm: _asString(json['destination_name_km']),
      estimatedDurationMinutes:
          _asInt(json['estimated_duration_minutes']) ?? 120,
      customDurationMinutes: _asInt(json['custom_duration_minutes']),
      defaultFareRiel: _asInt(json['default_fare_riel']),
    );
  }
}

class DriverDestinationInput {
  const DriverDestinationInput({
    required this.destinationId,
    this.defaultFareRiel,
    this.estimatedDurationMinutes,
  });

  final int destinationId;
  final int? defaultFareRiel;
  final int? estimatedDurationMinutes;

  Map<String, dynamic> toJson() => {
    'destination': destinationId,
    'default_fare_riel': defaultFareRiel,
    'estimated_duration_minutes': estimatedDurationMinutes,
  };
}

class DriverDestinationsSaveResult {
  const DriverDestinationsSaveResult({
    required this.destinations,
    this.destinationsVersion,
  });

  final List<DriverDestinationModel> destinations;
  final int? destinationsVersion;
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
    this.destinationsVersion = 0,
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
  final int destinationsVersion;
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

  int? customDurationForDestination(int destinationId) {
    for (final item in destinations) {
      if (item.destinationId == destinationId) {
        return item.customDurationMinutes;
      }
    }
    return null;
  }

  DriverProfileModel copyWith({
    bool? isAcceptingBookings,
    int? destinationsVersion,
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
      destinationsVersion: destinationsVersion ?? this.destinationsVersion,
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
      destinationsVersion: _asInt(json['destinations_version']) ?? 0,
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

class AreaModel {
  const AreaModel({required this.id, required this.name, required this.type});

  final int id;
  final String name;
  final String type;

  factory AreaModel.fromJson(Map<String, dynamic> json) {
    return AreaModel(
      id: _asInt(json['id']) ?? 0,
      name: _asString(json['name']),
      type: _asString(json['type']),
    );
  }
}

class DestinationRequestModel {
  const DestinationRequestModel({
    required this.id,
    required this.nameEn,
    required this.nameKm,
    required this.descriptionEn,
    required this.descriptionKm,
    required this.areaId,
    required this.areaName,
    required this.address,
    required this.latitude,
    required this.longitude,
    required this.photoUrl,
    required this.estimatedFareRiel,
    required this.estimatedPriceUsd,
    required this.estimatedDurationMinutes,
    required this.driverNote,
    required this.status,
    required this.resolutionType,
    required this.resolvedDestinationId,
    required this.resolvedDestinationNameEn,
    required this.resolvedDestinationNameKm,
    required this.reviewNote,
    required this.reviewedAt,
    required this.createdAt,
  });

  final int id;
  final String nameEn;
  final String nameKm;
  final String descriptionEn;
  final String descriptionKm;
  final int areaId;
  final String areaName;
  final String address;
  final String? latitude;
  final String? longitude;
  final String? photoUrl;
  final int? estimatedFareRiel;
  final String? estimatedPriceUsd;
  final int estimatedDurationMinutes;
  final String driverNote;
  final String status;
  final String resolutionType;
  final int? resolvedDestinationId;
  final String resolvedDestinationNameEn;
  final String resolvedDestinationNameKm;
  final String reviewNote;
  final DateTime? reviewedAt;
  final DateTime? createdAt;

  bool get isPending => status == 'pending';
  bool get isApproved => status == 'approved';
  bool get isRejected => status == 'rejected';
  bool get hasCoordinates =>
      latitude != null &&
      latitude!.isNotEmpty &&
      longitude != null &&
      longitude!.isNotEmpty;

  factory DestinationRequestModel.fromJson(Map<String, dynamic> json) {
    final photo = _asString(json['photo_url']);
    final lat = _asString(json['latitude']);
    final lng = _asString(json['longitude']);
    final usd = _asString(json['estimated_price_usd']);
    return DestinationRequestModel(
      id: _asInt(json['id']) ?? 0,
      nameEn: _asString(json['name_en']),
      nameKm: _asString(json['name_km']),
      descriptionEn: _asString(json['description_en']),
      descriptionKm: _asString(json['description_km']),
      areaId: _asInt(json['area']) ?? 0,
      areaName: _asString(json['area_name']),
      address: _asString(json['address']),
      latitude: lat.isEmpty ? null : lat,
      longitude: lng.isEmpty ? null : lng,
      photoUrl: photo.isEmpty ? null : photo,
      estimatedFareRiel: _asInt(json['estimated_fare_riel']),
      estimatedPriceUsd: usd.isEmpty ? null : usd,
      estimatedDurationMinutes:
          _asInt(json['estimated_duration_minutes']) ?? 120,
      driverNote: _asString(json['driver_note']),
      status: _asString(json['status']),
      resolutionType: _asString(json['resolution_type']),
      resolvedDestinationId: _asInt(json['resolved_destination']),
      resolvedDestinationNameEn: _asString(json['resolved_destination_name_en']),
      resolvedDestinationNameKm: _asString(json['resolved_destination_name_km']),
      reviewNote: _asString(json['review_note']),
      reviewedAt: _asDateTime(json['reviewed_at']),
      createdAt: _asDateTime(json['created_at']),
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

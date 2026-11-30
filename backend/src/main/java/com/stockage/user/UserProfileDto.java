package com.stockage.user;

import java.time.Instant;
import java.util.UUID;

public record UserProfileDto(
        UUID id,
        String email,
        String username,
        long storageQuotaBytes,
        long storageUsedBytes,
        Instant createdAt
) {
    public static UserProfileDto from(User user) {
        return new UserProfileDto(
                user.getId(),
                user.getEmail(),
                user.getUsername(),
                user.getStorageQuotaBytes(),
                user.getStorageUsedBytes(),
                user.getCreatedAt()
        );
    }
}

package com.stockage.share;

import com.stockage.drive.DriveDtos;
import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class ShareDtos {

    private ShareDtos() {}

    public record CreateShareLinkRequest(
            @NotNull(message = "Permission is required")
            SharePermission permission,
            @Size(max = 100, message = "Password is too long")
            String password,
            boolean requireAuth,
            Boolean allowDownload,
            Integer expiresInHours,
            Integer maxUses,
            @Size(max = 120, message = "Label is too long")
            String label
    ) {}

    public record UpdateShareLinkRequest(
            SharePermission permission,
            Boolean requireAuth,
            Boolean allowDownload,
            @Size(max = 100, message = "Password is too long")
            String newPassword,
            boolean clearPassword,
            Integer expiresInHours,
            boolean clearExpiry,
            Boolean revoked,
            @Size(max = 120, message = "Label is too long")
            String label
    ) {}

    public record ShareLinkDto(
            UUID id,
            UUID folderId,
            String token,
            String label,
            SharePermission permission,
            boolean passwordProtected,
            boolean requireAuth,
            boolean allowDownload,
            Instant expiresAt,
            Integer maxUses,
            int useCount,
            boolean revoked,
            boolean expired,
            Instant createdAt
    ) {
        public static ShareLinkDto from(FolderShareLink link) {
            return new ShareLinkDto(
                    link.getId(),
                    link.getFolderId(),
                    link.getToken(),
                    link.getLabel(),
                    link.getPermission(),
                    link.isPasswordProtected(),
                    link.isRequireAuth(),
                    link.isAllowDownload(),
                    link.getExpiresAt(),
                    link.getMaxUses(),
                    link.getUseCount(),
                    link.isRevoked(),
                    link.isExpired(),
                    link.getCreatedAt()
            );
        }
    }

    public record InviteMemberRequest(
            @NotBlank(message = "Email is required")
            @Email(message = "Valid email address is required")
            String email,
            @NotNull(message = "Permission is required")
            SharePermission permission
    ) {}

    public record UpdateMemberRequest(
            @NotNull(message = "Permission is required")
            SharePermission permission
    ) {}

    public record FolderMemberDto(
            UUID id,
            UUID folderId,
            UUID userId,
            String username,
            String email,
            SharePermission permission,
            Instant createdAt
    ) {}

    public record FolderSharingSummaryResponse(
            UUID folderId,
            String folderName,
            List<ShareLinkDto> links,
            List<FolderMemberDto> members
    ) {}

    public record SharedLinkPublicInfo(
            String token,
            String folderName,
            String ownerName,
            SharePermission permission,
            boolean passwordProtected,
            boolean requireAuth,
            boolean allowDownload,
            Instant expiresAt,
            boolean expired,
            boolean revoked,
            boolean usageLimitReached,
            boolean accessible
    ) {}

    public record UnlockShareRequest(String password) {}

    public record UnlockShareResponse(
            String shareAccessToken,
            SharedLinkPublicInfo info
    ) {}

    public record SharedFolderContentsResponse(
            UUID rootFolderId,
            String rootFolderName,
            String ownerName,
            SharePermission permission,
            boolean allowDownload,
            DriveDtos.FolderDto currentFolder,
            List<DriveDtos.BreadcrumbItem> breadcrumbs,
            List<DriveDtos.FolderDto> folders,
            List<DriveDtos.FileDto> files
    ) {}

    public record SharedWithMeItemDto(
            UUID folderId,
            String folderName,
            String ownerName,
            String ownerEmail,
            SharePermission permission,
            Instant sharedAt
    ) {}

    public record RenameItemRequest(
            @NotBlank(message = "Name is required")
            @Size(max = 255)
            String name
    ) {}
}

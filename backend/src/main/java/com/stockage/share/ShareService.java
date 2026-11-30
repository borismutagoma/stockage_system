package com.stockage.share;

import com.stockage.auth.AuthenticatedUser;
import com.stockage.auth.JwtService;
import com.stockage.common.ApiException;
import com.stockage.drive.DriveDtos;
import com.stockage.drive.DriveService;
import com.stockage.file.StoredFile;
import com.stockage.file.StoredFileRepository;
import com.stockage.folder.Folder;
import com.stockage.folder.FolderRepository;
import com.stockage.storage.StorageService;
import com.stockage.user.User;
import com.stockage.user.UserRepository;
import io.jsonwebtoken.JwtException;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.security.SecureRandom;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

@Service
public class ShareService {

    private record ActiveShareContext(
            UUID ownerId,
            UUID rootFolderId,
            String rootFolderName,
            String ownerName,
            SharePermission permission,
            boolean allowDownload
    ) {}

    private final SecureRandom secureRandom = new SecureRandom();
    private final FolderShareLinkRepository shareLinkRepository;
    private final FolderMemberRepository folderMemberRepository;
    private final FolderRepository folderRepository;
    private final StoredFileRepository fileRepository;
    private final UserRepository userRepository;
    private final PasswordEncoder passwordEncoder;
    private final JwtService jwtService;
    private final DriveService driveService;
    private final StorageService storageService;

    public ShareService(
            FolderShareLinkRepository shareLinkRepository,
            FolderMemberRepository folderMemberRepository,
            FolderRepository folderRepository,
            StoredFileRepository fileRepository,
            UserRepository userRepository,
            PasswordEncoder passwordEncoder,
            JwtService jwtService,
            DriveService driveService,
            StorageService storageService
    ) {
        this.shareLinkRepository = shareLinkRepository;
        this.folderMemberRepository = folderMemberRepository;
        this.folderRepository = folderRepository;
        this.fileRepository = fileRepository;
        this.userRepository = userRepository;
        this.passwordEncoder = passwordEncoder;
        this.jwtService = jwtService;
        this.driveService = driveService;
        this.storageService = storageService;
    }

    // =========================================================================
    // Owner Management (Share Popup)
    // =========================================================================

    @Transactional(readOnly = true)
    public ShareDtos.FolderSharingSummaryResponse getFolderSharingSummary(UUID ownerId, UUID folderId) {
        Folder folder = requireOwnedActiveFolder(ownerId, folderId);

        List<ShareDtos.ShareLinkDto> links = shareLinkRepository
                .findByFolderIdAndOwnerIdOrderByCreatedAtDesc(folderId, ownerId)
                .stream()
                .map(ShareDtos.ShareLinkDto::from)
                .toList();

        List<ShareDtos.FolderMemberDto> members = folderMemberRepository
                .findByFolderIdAndOwnerIdOrderByCreatedAtDesc(folderId, ownerId)
                .stream()
                .map(this::toMemberDto)
                .filter(Objects::nonNull)
                .toList();

        return new ShareDtos.FolderSharingSummaryResponse(folder.getId(), folder.getName(), links, members);
    }

    @Transactional
    public ShareDtos.ShareLinkDto createShareLink(
            UUID ownerId,
            UUID folderId,
            ShareDtos.CreateShareLinkRequest request
    ) {
        requireOwnedActiveFolder(ownerId, folderId);

        FolderShareLink link = new FolderShareLink();
        link.setFolderId(folderId);
        link.setOwnerId(ownerId);
        link.setToken(generateSecureToken());
        link.setPermission(request.permission() != null ? request.permission() : SharePermission.VIEW);
        link.setRequireAuth(request.requireAuth());
        link.setAllowDownload(request.allowDownload() == null || request.allowDownload());
        link.setLabel(request.label() != null && !request.label().isBlank() ? request.label().trim() : null);

        if (request.password() != null && !request.password().isBlank()) {
            link.setPasswordHash(passwordEncoder.encode(request.password()));
        }

        if (request.expiresInHours() != null && request.expiresInHours() > 0) {
            link.setExpiresAt(Instant.now().plus(request.expiresInHours(), ChronoUnit.HOURS));
        }

        if (request.maxUses() != null && request.maxUses() > 0) {
            link.setMaxUses(request.maxUses());
        }

        return ShareDtos.ShareLinkDto.from(shareLinkRepository.save(link));
    }

    @Transactional
    public ShareDtos.ShareLinkDto updateShareLink(
            UUID ownerId,
            UUID folderId,
            UUID linkId,
            ShareDtos.UpdateShareLinkRequest request
    ) {
        requireOwnedActiveFolder(ownerId, folderId);

        FolderShareLink link = shareLinkRepository.findByIdAndOwnerId(linkId, ownerId)
                .filter(l -> l.getFolderId().equals(folderId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Share link not found"));

        if (request.permission() != null) {
            link.setPermission(request.permission());
        }
        if (request.requireAuth() != null) {
            link.setRequireAuth(request.requireAuth());
        }
        if (request.allowDownload() != null) {
            link.setAllowDownload(request.allowDownload());
        }
        if (request.revoked() != null) {
            link.setRevoked(request.revoked());
        }
        if (request.label() != null) {
            link.setLabel(request.label().isBlank() ? null : request.label().trim());
        }
        if (request.clearPassword()) {
            link.setPasswordHash(null);
        } else if (request.newPassword() != null && !request.newPassword().isBlank()) {
            link.setPasswordHash(passwordEncoder.encode(request.newPassword()));
        }
        if (request.clearExpiry()) {
            link.setExpiresAt(null);
        } else if (request.expiresInHours() != null && request.expiresInHours() > 0) {
            link.setExpiresAt(Instant.now().plus(request.expiresInHours(), ChronoUnit.HOURS));
        }

        return ShareDtos.ShareLinkDto.from(shareLinkRepository.save(link));
    }

    @Transactional
    public void deleteShareLink(UUID ownerId, UUID folderId, UUID linkId) {
        requireOwnedActiveFolder(ownerId, folderId);
        FolderShareLink link = shareLinkRepository.findByIdAndOwnerId(linkId, ownerId)
                .filter(l -> l.getFolderId().equals(folderId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Share link not found"));
        shareLinkRepository.delete(link);
    }

    @Transactional
    public ShareDtos.FolderMemberDto inviteMember(
            UUID ownerId,
            UUID folderId,
            ShareDtos.InviteMemberRequest request
    ) {
        requireOwnedActiveFolder(ownerId, folderId);

        String targetEmail = request.email().trim().toLowerCase();
        User targetUser = userRepository.findByEmailIgnoreCase(targetEmail)
                .orElseThrow(() -> new ApiException(
                        HttpStatus.NOT_FOUND,
                        "No My Space account found with email: " + targetEmail
                ));

        if (targetUser.getId().equals(ownerId)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "You already own this folder");
        }

        FolderMember member = folderMemberRepository
                .findByFolderIdAndUserId(folderId, targetUser.getId())
                .orElseGet(() -> {
                    FolderMember m = new FolderMember();
                    m.setFolderId(folderId);
                    m.setOwnerId(ownerId);
                    m.setUserId(targetUser.getId());
                    return m;
                });

        member.setPermission(request.permission() != null ? request.permission() : SharePermission.VIEW);
        FolderMember saved = folderMemberRepository.save(member);

        return new ShareDtos.FolderMemberDto(
                saved.getId(),
                saved.getFolderId(),
                targetUser.getId(),
                targetUser.getUsername(),
                targetUser.getEmail(),
                saved.getPermission(),
                saved.getCreatedAt()
        );
    }

    @Transactional
    public ShareDtos.FolderMemberDto updateMember(
            UUID ownerId,
            UUID folderId,
            UUID memberId,
            ShareDtos.UpdateMemberRequest request
    ) {
        requireOwnedActiveFolder(ownerId, folderId);

        FolderMember member = folderMemberRepository.findByIdAndOwnerId(memberId, ownerId)
                .filter(m -> m.getFolderId().equals(folderId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Invited member not found"));

        member.setPermission(request.permission());
        FolderMember saved = folderMemberRepository.save(member);
        return toMemberDto(saved);
    }

    @Transactional
    public void removeMember(UUID ownerId, UUID folderId, UUID memberId) {
        requireOwnedActiveFolder(ownerId, folderId);
        FolderMember member = folderMemberRepository.findByIdAndOwnerId(memberId, ownerId)
                .filter(m -> m.getFolderId().equals(folderId))
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Invited member not found"));
        folderMemberRepository.delete(member);
    }

    // =========================================================================
    // Protected Share Link Access (/api/shared/{token}/...)
    // =========================================================================

    @Transactional(readOnly = true)
    public ShareDtos.SharedLinkPublicInfo getPublicLinkInfo(String token) {
        FolderShareLink link = shareLinkRepository.findByToken(token)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Share link not found"));

        Folder folder = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(link.getFolderId(), link.getOwnerId())
                .orElse(null);

        User owner = userRepository.findById(link.getOwnerId()).orElse(null);

        boolean folderMissing = (folder == null);
        boolean expired = link.isExpired();
        boolean revoked = link.isRevoked() || folderMissing;
        boolean limitReached = link.isUsageLimitReached();
        boolean accessible = !expired && !revoked && !limitReached;

        return new ShareDtos.SharedLinkPublicInfo(
                link.getToken(),
                folder != null ? folder.getName() : "Unavailable folder",
                owner != null ? owner.getUsername() : "My Space User",
                link.getPermission(),
                link.isPasswordProtected(),
                link.isRequireAuth(),
                link.isAllowDownload(),
                link.getExpiresAt(),
                expired,
                revoked,
                limitReached,
                accessible
        );
    }

    @Transactional
    public ShareDtos.UnlockShareResponse unlockShareLink(
            String token,
            String rawPassword,
            AuthenticatedUser currentUser
    ) {
        FolderShareLink link = shareLinkRepository.findByToken(token)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Share link not found"));

        Folder folder = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(link.getFolderId(), link.getOwnerId())
                .orElseThrow(() -> new ApiException(HttpStatus.GONE, "This shared folder is no longer available"));

        if (link.isRevoked()) {
            throw new ApiException(HttpStatus.GONE, "This share link has been revoked by the owner");
        }
        if (link.isExpired()) {
            throw new ApiException(HttpStatus.GONE, "This share link has expired");
        }
        if (link.isUsageLimitReached()) {
            throw new ApiException(HttpStatus.GONE, "This share link has reached its maximum number of uses");
        }
        if (link.isRequireAuth() && currentUser == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "You must sign in to My Space to access this link");
        }
        if (link.isPasswordProtected()) {
            if (rawPassword == null || rawPassword.isBlank()
                    || !passwordEncoder.matches(rawPassword, link.getPasswordHash())) {
                throw new ApiException(HttpStatus.FORBIDDEN, "Incorrect password for this shared link");
            }
        }

        link.setUseCount(link.getUseCount() + 1);
        shareLinkRepository.save(link);

        String shareJwt = jwtService.generateShareAccessToken(link.getId(), folder.getId(), link.getToken());
        return new ShareDtos.UnlockShareResponse(shareJwt, getPublicLinkInfo(token));
    }

    @Transactional(readOnly = true)
    public ShareDtos.SharedFolderContentsResponse getSharedContentsByLink(
            String token,
            String shareAccessJwt,
            AuthenticatedUser currentUser,
            UUID subfolderId
    ) {
        ActiveShareContext ctx = resolveLinkContext(token, shareAccessJwt, currentUser);
        return loadSharedFolderContents(ctx, subfolderId);
    }

    @Transactional
    public List<DriveDtos.FileDto> uploadToSharedByLink(
            String token,
            String shareAccessJwt,
            AuthenticatedUser currentUser,
            UUID subfolderId,
            List<MultipartFile> files,
            List<String> relativePaths
    ) {
        ActiveShareContext ctx = resolveLinkContext(token, shareAccessJwt, currentUser);
        if (!ctx.permission().canUpload()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "This link does not allow uploading files");
        }
        UUID targetFolderId = resolveTargetFolderInSubtree(ctx, subfolderId);
        return driveService.uploadFiles(ctx.ownerId(), targetFolderId, files, relativePaths);
    }

    @Transactional
    public DriveDtos.FolderDto createSubfolderByLink(
            String token,
            String shareAccessJwt,
            AuthenticatedUser currentUser,
            DriveDtos.CreateFolderRequest request
    ) {
        ActiveShareContext ctx = resolveLinkContext(token, shareAccessJwt, currentUser);
        if (!ctx.permission().canUpload()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "This link does not allow creating folders");
        }
        UUID targetParentId = resolveTargetFolderInSubtree(ctx, request.parentId());
        return driveService.createFolder(
                ctx.ownerId(),
                new DriveDtos.CreateFolderRequest(request.name(), targetParentId)
        );
    }

    @Transactional
    public DriveDtos.FileDto renameFileByLink(
            String token,
            String shareAccessJwt,
            AuthenticatedUser currentUser,
            UUID fileId,
            String newName
    ) {
        ActiveShareContext ctx = resolveLinkContext(token, shareAccessJwt, currentUser);
        if (!ctx.permission().canEdit()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Editing is not permitted on this link");
        }
        requireFileInsideSubtree(ctx, fileId);
        return driveService.updateFile(
                ctx.ownerId(),
                fileId,
                new DriveDtos.UpdateFileRequest(newName, false, null, null)
        );
    }

    @Transactional
    public void deleteFileByLink(
            String token,
            String shareAccessJwt,
            AuthenticatedUser currentUser,
            UUID fileId
    ) {
        ActiveShareContext ctx = resolveLinkContext(token, shareAccessJwt, currentUser);
        if (!ctx.permission().canEdit()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Deleting is not permitted on this link");
        }
        requireFileInsideSubtree(ctx, fileId);
        driveService.softDeleteFile(ctx.ownerId(), fileId);
    }

    @Transactional
    public void deleteFolderByLink(
            String token,
            String shareAccessJwt,
            AuthenticatedUser currentUser,
            UUID folderId
    ) {
        ActiveShareContext ctx = resolveLinkContext(token, shareAccessJwt, currentUser);
        if (!ctx.permission().canEdit()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Deleting folders is not permitted on this link");
        }
        if (folderId.equals(ctx.rootFolderId())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot delete the root shared folder");
        }
        resolveTargetFolderInSubtree(ctx, folderId);
        driveService.softDeleteFolder(ctx.ownerId(), folderId);
    }

    @Transactional(readOnly = true)
    public DriveService.FileDownload loadFileByLink(
            String token,
            String shareAccessJwt,
            AuthenticatedUser currentUser,
            UUID fileId,
            boolean isDownload
    ) {
        ActiveShareContext ctx = resolveLinkContext(token, shareAccessJwt, currentUser);
        if (isDownload && !ctx.allowDownload()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Downloads are disabled for this shared link");
        }
        StoredFile file = requireFileInsideSubtree(ctx, fileId);
        Resource resource = storageService.loadAsResource(file.getStorageKey());
        return new DriveService.FileDownload(file, resource);
    }

    // =========================================================================
    // Shared With Me (Invited My Space Users)
    // =========================================================================

    @Transactional(readOnly = true)
    public List<ShareDtos.SharedWithMeItemDto> listSharedWithMe(UUID userId) {
        List<FolderMember> memberships = folderMemberRepository.findByUserIdOrderByCreatedAtDesc(userId);
        List<ShareDtos.SharedWithMeItemDto> items = new ArrayList<>();

        for (FolderMember m : memberships) {
            Folder folder = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(m.getFolderId(), m.getOwnerId())
                    .orElse(null);
            if (folder == null) continue;

            User owner = userRepository.findById(m.getOwnerId()).orElse(null);
            items.add(new ShareDtos.SharedWithMeItemDto(
                    folder.getId(),
                    folder.getName(),
                    owner != null ? owner.getUsername() : "My Space User",
                    owner != null ? owner.getEmail() : "",
                    m.getPermission(),
                    m.getCreatedAt()
            ));
        }

        return items;
    }

    @Transactional(readOnly = true)
    public ShareDtos.SharedFolderContentsResponse getSharedContentsForMember(
            UUID memberUserId,
            UUID rootFolderId,
            UUID subfolderId
    ) {
        ActiveShareContext ctx = resolveMemberContext(memberUserId, rootFolderId);
        return loadSharedFolderContents(ctx, subfolderId);
    }

    @Transactional
    public List<DriveDtos.FileDto> uploadForMember(
            UUID memberUserId,
            UUID rootFolderId,
            UUID subfolderId,
            List<MultipartFile> files,
            List<String> relativePaths
    ) {
        ActiveShareContext ctx = resolveMemberContext(memberUserId, rootFolderId);
        if (!ctx.permission().canUpload()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "You do not have upload permission in this folder");
        }
        UUID targetFolderId = resolveTargetFolderInSubtree(ctx, subfolderId);
        return driveService.uploadFiles(ctx.ownerId(), targetFolderId, files, relativePaths);
    }

    @Transactional
    public DriveDtos.FolderDto createSubfolderForMember(
            UUID memberUserId,
            UUID rootFolderId,
            DriveDtos.CreateFolderRequest request
    ) {
        ActiveShareContext ctx = resolveMemberContext(memberUserId, rootFolderId);
        if (!ctx.permission().canUpload()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "You do not have permission to create folders here");
        }
        UUID targetParentId = resolveTargetFolderInSubtree(ctx, request.parentId());
        return driveService.createFolder(
                ctx.ownerId(),
                new DriveDtos.CreateFolderRequest(request.name(), targetParentId)
        );
    }

    @Transactional
    public DriveDtos.FileDto renameFileForMember(
            UUID memberUserId,
            UUID rootFolderId,
            UUID fileId,
            String newName
    ) {
        ActiveShareContext ctx = resolveMemberContext(memberUserId, rootFolderId);
        if (!ctx.permission().canEdit()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "You do not have edit permission in this folder");
        }
        requireFileInsideSubtree(ctx, fileId);
        return driveService.updateFile(
                ctx.ownerId(),
                fileId,
                new DriveDtos.UpdateFileRequest(newName, false, null, null)
        );
    }

    @Transactional
    public void deleteFileForMember(UUID memberUserId, UUID rootFolderId, UUID fileId) {
        ActiveShareContext ctx = resolveMemberContext(memberUserId, rootFolderId);
        if (!ctx.permission().canEdit()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "You do not have edit permission in this folder");
        }
        requireFileInsideSubtree(ctx, fileId);
        driveService.softDeleteFile(ctx.ownerId(), fileId);
    }

    @Transactional
    public void deleteFolderForMember(UUID memberUserId, UUID rootFolderId, UUID folderId) {
        ActiveShareContext ctx = resolveMemberContext(memberUserId, rootFolderId);
        if (!ctx.permission().canEdit()) {
            throw new ApiException(HttpStatus.FORBIDDEN, "You do not have edit permission in this folder");
        }
        if (folderId.equals(ctx.rootFolderId())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot delete the root shared folder");
        }
        resolveTargetFolderInSubtree(ctx, folderId);
        driveService.softDeleteFolder(ctx.ownerId(), folderId);
    }

    @Transactional(readOnly = true)
    public DriveService.FileDownload loadFileForMember(UUID memberUserId, UUID rootFolderId, UUID fileId) {
        ActiveShareContext ctx = resolveMemberContext(memberUserId, rootFolderId);
        StoredFile file = requireFileInsideSubtree(ctx, fileId);
        Resource resource = storageService.loadAsResource(file.getStorageKey());
        return new DriveService.FileDownload(file, resource);
    }

    // =========================================================================
    // Internal Helpers
    // =========================================================================

    private ActiveShareContext resolveLinkContext(
            String token,
            String shareAccessJwt,
            AuthenticatedUser currentUser
    ) {
        if (shareAccessJwt == null || shareAccessJwt.isBlank()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Share access token is required. Unlock this link first.");
        }

        JwtService.ShareAccessClaims claims;
        try {
            claims = jwtService.parseShareAccessToken(shareAccessJwt);
        } catch (JwtException | IllegalArgumentException e) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Share session expired. Please unlock the link again.");
        }

        if (!token.equals(claims.token())) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Share access token does not match this link");
        }

        FolderShareLink link = shareLinkRepository.findById(claims.shareLinkId())
                .orElseThrow(() -> new ApiException(HttpStatus.GONE, "Share link no longer exists"));

        if (link.isRevoked()) {
            throw new ApiException(HttpStatus.GONE, "This share link has been revoked");
        }
        if (link.isExpired()) {
            throw new ApiException(HttpStatus.GONE, "This share link has expired");
        }
        if (link.isRequireAuth() && currentUser == null) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Sign in to My Space to access this shared folder");
        }

        Folder rootFolder = folderRepository
                .findByIdAndOwnerIdAndDeletedAtIsNull(link.getFolderId(), link.getOwnerId())
                .orElseThrow(() -> new ApiException(HttpStatus.GONE, "Shared folder is no longer available"));

        String ownerName = userRepository.findById(link.getOwnerId())
                .map(User::getUsername)
                .orElse("My Space User");

        return new ActiveShareContext(
                link.getOwnerId(),
                rootFolder.getId(),
                rootFolder.getName(),
                ownerName,
                link.getPermission(),
                link.isAllowDownload()
        );
    }

    private ActiveShareContext resolveMemberContext(UUID memberUserId, UUID rootFolderId) {
        FolderMember member = folderMemberRepository.findByFolderIdAndUserId(rootFolderId, memberUserId)
                .orElseThrow(() -> new ApiException(HttpStatus.FORBIDDEN, "You do not have access to this folder"));

        Folder rootFolder = folderRepository
                .findByIdAndOwnerIdAndDeletedAtIsNull(member.getFolderId(), member.getOwnerId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Shared folder is no longer available"));

        String ownerName = userRepository.findById(member.getOwnerId())
                .map(User::getUsername)
                .orElse("My Space User");

        return new ActiveShareContext(
                member.getOwnerId(),
                rootFolder.getId(),
                rootFolder.getName(),
                ownerName,
                member.getPermission(),
                true
        );
    }

    private ShareDtos.SharedFolderContentsResponse loadSharedFolderContents(
            ActiveShareContext ctx,
            UUID subfolderId
    ) {
        UUID activeFolderId = resolveTargetFolderInSubtree(ctx, subfolderId);
        Folder activeFolder = folderRepository
                .findByIdAndOwnerIdAndDeletedAtIsNull(activeFolderId, ctx.ownerId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Folder not found"));

        List<DriveDtos.BreadcrumbItem> breadcrumbs = buildScopedBreadcrumbs(ctx, activeFolder);
        List<Folder> subFolders = folderRepository.findByOwnerIdAndParentIdAndDeletedAtIsNull(
                ctx.ownerId(),
                activeFolderId,
                Sort.by(Sort.Direction.ASC, "name")
        );
        List<StoredFile> files = fileRepository.findByOwnerIdAndFolderIdAndDeletedAtIsNull(
                ctx.ownerId(),
                activeFolderId,
                Sort.by(Sort.Direction.DESC, "createdAt")
        );

        return new ShareDtos.SharedFolderContentsResponse(
                ctx.rootFolderId(),
                ctx.rootFolderName(),
                ctx.ownerName(),
                ctx.permission(),
                ctx.allowDownload(),
                DriveDtos.FolderDto.from(activeFolder),
                breadcrumbs,
                subFolders.stream().map(DriveDtos.FolderDto::from).toList(),
                files.stream().map(DriveDtos.FileDto::from).toList()
        );
    }

    private UUID resolveTargetFolderInSubtree(ActiveShareContext ctx, UUID candidateFolderId) {
        if (candidateFolderId == null || candidateFolderId.equals(ctx.rootFolderId())) {
            return ctx.rootFolderId();
        }
        Folder cursor = folderRepository
                .findByIdAndOwnerIdAndDeletedAtIsNull(candidateFolderId, ctx.ownerId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Folder not found"));

        int guard = 0;
        while (cursor != null && guard++ < 100) {
            if (cursor.getId().equals(ctx.rootFolderId())) {
                return candidateFolderId;
            }
            UUID parentId = cursor.getParentId();
            cursor = (parentId != null)
                    ? folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(parentId, ctx.ownerId()).orElse(null)
                    : null;
        }
        throw new ApiException(HttpStatus.FORBIDDEN, "Access denied outside the shared folder");
    }

    private StoredFile requireFileInsideSubtree(ActiveShareContext ctx, UUID fileId) {
        StoredFile file = fileRepository.findByIdAndOwnerIdAndDeletedAtIsNull(fileId, ctx.ownerId())
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "File not found"));
        if (file.getFolderId() == null) {
            throw new ApiException(HttpStatus.FORBIDDEN, "Access denied outside the shared folder");
        }
        resolveTargetFolderInSubtree(ctx, file.getFolderId());
        return file;
    }

    private List<DriveDtos.BreadcrumbItem> buildScopedBreadcrumbs(ActiveShareContext ctx, Folder activeFolder) {
        LinkedList<DriveDtos.BreadcrumbItem> trail = new LinkedList<>();
        Folder cursor = activeFolder;
        int guard = 0;
        while (cursor != null && guard++ < 100) {
            trail.addFirst(new DriveDtos.BreadcrumbItem(cursor.getId(), cursor.getName()));
            if (cursor.getId().equals(ctx.rootFolderId())) {
                break;
            }
            UUID parentId = cursor.getParentId();
            cursor = (parentId != null)
                    ? folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(parentId, ctx.ownerId()).orElse(null)
                    : null;
        }
        return trail;
    }

    private Folder requireOwnedActiveFolder(UUID ownerId, UUID folderId) {
        return folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(folderId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Folder not found"));
    }

    private ShareDtos.FolderMemberDto toMemberDto(FolderMember member) {
        return userRepository.findById(member.getUserId())
                .map(u -> new ShareDtos.FolderMemberDto(
                        member.getId(),
                        member.getFolderId(),
                        u.getId(),
                        u.getUsername(),
                        u.getEmail(),
                        member.getPermission(),
                        member.getCreatedAt()
                ))
                .orElse(null);
    }

    private String generateSecureToken() {
        byte[] bytes = new byte[24];
        secureRandom.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }
}

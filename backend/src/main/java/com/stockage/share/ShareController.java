package com.stockage.share;

import com.stockage.auth.AuthenticatedUser;
import com.stockage.drive.DriveDtos;
import com.stockage.drive.DriveService;
import jakarta.validation.Valid;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class ShareController {

    private static final String SHARE_TOKEN_HEADER = "X-Share-Token";

    private static final Set<String> UNSAFE_INLINE_MIME_TYPES = Set.of(
            "text/html",
            "application/xhtml+xml",
            "image/svg+xml",
            "application/javascript",
            "text/javascript"
    );

    private final ShareService shareService;

    public ShareController(ShareService shareService) {
        this.shareService = shareService;
    }

    // =========================================================================
    // Owner Sharing Management
    // =========================================================================

    @GetMapping("/folders/{folderId}/shares")
    public ResponseEntity<ShareDtos.FolderSharingSummaryResponse> getFolderShares(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID folderId
    ) {
        return ResponseEntity.ok(shareService.getFolderSharingSummary(user.id(), folderId));
    }

    @PostMapping("/folders/{folderId}/shares/links")
    public ResponseEntity<ShareDtos.ShareLinkDto> createShareLink(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID folderId,
            @Valid @RequestBody ShareDtos.CreateShareLinkRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(shareService.createShareLink(user.id(), folderId, request));
    }

    @PatchMapping("/folders/{folderId}/shares/links/{linkId}")
    public ResponseEntity<ShareDtos.ShareLinkDto> updateShareLink(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID folderId,
            @PathVariable UUID linkId,
            @Valid @RequestBody ShareDtos.UpdateShareLinkRequest request
    ) {
        return ResponseEntity.ok(shareService.updateShareLink(user.id(), folderId, linkId, request));
    }

    @DeleteMapping("/folders/{folderId}/shares/links/{linkId}")
    public ResponseEntity<Void> deleteShareLink(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID folderId,
            @PathVariable UUID linkId
    ) {
        shareService.deleteShareLink(user.id(), folderId, linkId);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/folders/{folderId}/shares/invite")
    public ResponseEntity<ShareDtos.FolderMemberDto> inviteMember(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID folderId,
            @Valid @RequestBody ShareDtos.InviteMemberRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(shareService.inviteMember(user.id(), folderId, request));
    }

    @PatchMapping("/folders/{folderId}/shares/members/{memberId}")
    public ResponseEntity<ShareDtos.FolderMemberDto> updateMember(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID folderId,
            @PathVariable UUID memberId,
            @Valid @RequestBody ShareDtos.UpdateMemberRequest request
    ) {
        return ResponseEntity.ok(shareService.updateMember(user.id(), folderId, memberId, request));
    }

    @DeleteMapping("/folders/{folderId}/shares/members/{memberId}")
    public ResponseEntity<Void> removeMember(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID folderId,
            @PathVariable UUID memberId
    ) {
        shareService.removeMember(user.id(), folderId, memberId);
        return ResponseEntity.noContent().build();
    }

    // =========================================================================
    // Public / Protected Share Link Endpoints (/api/shared/{token}/...)
    // =========================================================================

    @GetMapping("/shared/{token}/info")
    public ResponseEntity<ShareDtos.SharedLinkPublicInfo> getPublicLinkInfo(@PathVariable String token) {
        return ResponseEntity.ok(shareService.getPublicLinkInfo(token));
    }

    @PostMapping("/shared/{token}/unlock")
    public ResponseEntity<ShareDtos.UnlockShareResponse> unlockShareLink(
            @PathVariable String token,
            @RequestBody(required = false) ShareDtos.UnlockShareRequest request,
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        String pwd = request != null ? request.password() : null;
        return ResponseEntity.ok(shareService.unlockShareLink(token, pwd, user));
    }

    @GetMapping("/shared/{token}/contents")
    public ResponseEntity<ShareDtos.SharedFolderContentsResponse> getSharedContents(
            @PathVariable String token,
            @RequestHeader(value = SHARE_TOKEN_HEADER, required = false) String shareJwt,
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) UUID subfolderId
    ) {
        return ResponseEntity.ok(shareService.getSharedContentsByLink(token, shareJwt, user, subfolderId));
    }

    @PostMapping(value = "/shared/{token}/files/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<List<DriveDtos.FileDto>> uploadToSharedLink(
            @PathVariable String token,
            @RequestHeader(value = SHARE_TOKEN_HEADER, required = false) String shareJwt,
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) UUID subfolderId,
            @RequestParam("files") List<MultipartFile> files,
            @RequestParam(value = "relativePaths", required = false) List<String> relativePaths
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(shareService.uploadToSharedByLink(token, shareJwt, user, subfolderId, files, relativePaths));
    }

    @PostMapping("/shared/{token}/folders")
    public ResponseEntity<DriveDtos.FolderDto> createSubfolderOnSharedLink(
            @PathVariable String token,
            @RequestHeader(value = SHARE_TOKEN_HEADER, required = false) String shareJwt,
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody DriveDtos.CreateFolderRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(shareService.createSubfolderByLink(token, shareJwt, user, request));
    }

    @PatchMapping("/shared/{token}/files/{fileId}")
    public ResponseEntity<DriveDtos.FileDto> renameFileOnSharedLink(
            @PathVariable String token,
            @RequestHeader(value = SHARE_TOKEN_HEADER, required = false) String shareJwt,
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID fileId,
            @Valid @RequestBody ShareDtos.RenameItemRequest request
    ) {
        return ResponseEntity.ok(shareService.renameFileByLink(token, shareJwt, user, fileId, request.name()));
    }

    @DeleteMapping("/shared/{token}/files/{fileId}")
    public ResponseEntity<Void> deleteFileOnSharedLink(
            @PathVariable String token,
            @RequestHeader(value = SHARE_TOKEN_HEADER, required = false) String shareJwt,
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID fileId
    ) {
        shareService.deleteFileByLink(token, shareJwt, user, fileId);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/shared/{token}/folders/{folderId}")
    public ResponseEntity<Void> deleteFolderOnSharedLink(
            @PathVariable String token,
            @RequestHeader(value = SHARE_TOKEN_HEADER, required = false) String shareJwt,
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID folderId
    ) {
        shareService.deleteFolderByLink(token, shareJwt, user, folderId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/shared/{token}/files/{fileId}/download")
    public ResponseEntity<Resource> downloadFromSharedLink(
            @PathVariable String token,
            @RequestHeader(value = SHARE_TOKEN_HEADER, required = false) String shareJwt,
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID fileId
    ) {
        DriveService.FileDownload dl = shareService.loadFileByLink(token, shareJwt, user, fileId, true);
        return buildDownloadResponse(dl);
    }

    @GetMapping("/shared/{token}/files/{fileId}/preview")
    public ResponseEntity<Resource> previewFromSharedLink(
            @PathVariable String token,
            @RequestHeader(value = SHARE_TOKEN_HEADER, required = false) String shareJwt,
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID fileId
    ) {
        DriveService.FileDownload dl = shareService.loadFileByLink(token, shareJwt, user, fileId, false);
        return buildPreviewResponse(dl);
    }

    // =========================================================================
    // Shared With Me (Direct Invited Members)
    // =========================================================================

    @GetMapping("/shared-with-me")
    public ResponseEntity<List<ShareDtos.SharedWithMeItemDto>> listSharedWithMe(
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(shareService.listSharedWithMe(user.id()));
    }

    @GetMapping("/shared-with-me/{rootFolderId}/contents")
    public ResponseEntity<ShareDtos.SharedFolderContentsResponse> getMemberFolderContents(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID rootFolderId,
            @RequestParam(required = false) UUID subfolderId
    ) {
        return ResponseEntity.ok(shareService.getSharedContentsForMember(user.id(), rootFolderId, subfolderId));
    }

    @PostMapping(value = "/shared-with-me/{rootFolderId}/files/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<List<DriveDtos.FileDto>> uploadToMemberFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID rootFolderId,
            @RequestParam(required = false) UUID subfolderId,
            @RequestParam("files") List<MultipartFile> files,
            @RequestParam(value = "relativePaths", required = false) List<String> relativePaths
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(shareService.uploadForMember(user.id(), rootFolderId, subfolderId, files, relativePaths));
    }

    @PostMapping("/shared-with-me/{rootFolderId}/folders")
    public ResponseEntity<DriveDtos.FolderDto> createSubfolderInMemberFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID rootFolderId,
            @Valid @RequestBody DriveDtos.CreateFolderRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(shareService.createSubfolderForMember(user.id(), rootFolderId, request));
    }

    @PatchMapping("/shared-with-me/{rootFolderId}/files/{fileId}")
    public ResponseEntity<DriveDtos.FileDto> renameFileInMemberFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID rootFolderId,
            @PathVariable UUID fileId,
            @Valid @RequestBody ShareDtos.RenameItemRequest request
    ) {
        return ResponseEntity.ok(shareService.renameFileForMember(user.id(), rootFolderId, fileId, request.name()));
    }

    @DeleteMapping("/shared-with-me/{rootFolderId}/files/{fileId}")
    public ResponseEntity<Void> deleteFileInMemberFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID rootFolderId,
            @PathVariable UUID fileId
    ) {
        shareService.deleteFileForMember(user.id(), rootFolderId, fileId);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/shared-with-me/{rootFolderId}/folders/{folderId}")
    public ResponseEntity<Void> deleteFolderInMemberFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID rootFolderId,
            @PathVariable UUID folderId
    ) {
        shareService.deleteFolderForMember(user.id(), rootFolderId, folderId);
        return ResponseEntity.noContent().build();
    }

    @GetMapping("/shared-with-me/{rootFolderId}/files/{fileId}/download")
    public ResponseEntity<Resource> downloadFromMemberFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID rootFolderId,
            @PathVariable UUID fileId
    ) {
        return buildDownloadResponse(shareService.loadFileForMember(user.id(), rootFolderId, fileId));
    }

    @GetMapping("/shared-with-me/{rootFolderId}/files/{fileId}/preview")
    public ResponseEntity<Resource> previewFromMemberFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID rootFolderId,
            @PathVariable UUID fileId
    ) {
        return buildPreviewResponse(shareService.loadFileForMember(user.id(), rootFolderId, fileId));
    }

    // ---- File Streaming Helpers ----

    private ResponseEntity<Resource> buildDownloadResponse(DriveService.FileDownload download) {
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename(download.file().getOriginalName(), StandardCharsets.UTF_8)
                .build();
        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .contentType(parseMediaTypeSafe(download.file().getMimeType()))
                .contentLength(download.file().getSizeBytes())
                .body(download.resource());
    }

    private ResponseEntity<Resource> buildPreviewResponse(DriveService.FileDownload download) {
        String mime = download.file().getMimeType() != null
                ? download.file().getMimeType().toLowerCase()
                : MediaType.APPLICATION_OCTET_STREAM_VALUE;

        MediaType safeType = UNSAFE_INLINE_MIME_TYPES.contains(mime)
                ? MediaType.TEXT_PLAIN
                : parseMediaTypeSafe(mime);

        ContentDisposition disposition = ContentDisposition.inline()
                .filename(download.file().getOriginalName(), StandardCharsets.UTF_8)
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .header("X-Content-Type-Options", "nosniff")
                .contentType(safeType)
                .contentLength(download.file().getSizeBytes())
                .body(download.resource());
    }

    private MediaType parseMediaTypeSafe(String raw) {
        try {
            return raw != null ? MediaType.parseMediaType(raw) : MediaType.APPLICATION_OCTET_STREAM;
        } catch (InvalidMediaTypeException e) {
            return MediaType.APPLICATION_OCTET_STREAM;
        }
    }
}

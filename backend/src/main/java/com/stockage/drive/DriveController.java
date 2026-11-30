package com.stockage.drive;

import com.stockage.auth.AuthenticatedUser;
import com.stockage.common.ApiException;
import jakarta.validation.Valid;
import org.springframework.core.io.Resource;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
@RequestMapping("/api")
public class DriveController {

    private static final Set<String> UNSAFE_INLINE_MIME_TYPES = Set.of(
            "text/html",
            "application/xhtml+xml",
            "image/svg+xml",
            "application/javascript",
            "text/javascript"
    );

    private final DriveService driveService;

    public DriveController(DriveService driveService) {
        this.driveService = driveService;
    }

    // ---- Folders ----

    @GetMapping("/folders/root")
    public ResponseEntity<DriveDtos.FolderContentsResponse> getRootFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) UUID spaceId,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir
    ) {
        return ResponseEntity.ok(driveService.getFolderContents(user.id(), spaceId, null, sortBy, sortDir));
    }

    @GetMapping("/folders/{id}")
    public ResponseEntity<DriveDtos.FolderContentsResponse> getFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir
    ) {
        return ResponseEntity.ok(driveService.getFolderContents(user.id(), null, id, sortBy, sortDir));
    }

    @GetMapping("/folders/all")
    public ResponseEntity<List<DriveDtos.FolderDto>> listAllFolders(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) UUID spaceId
    ) {
        return ResponseEntity.ok(driveService.listAllFolders(user.id(), spaceId));
    }

    @PostMapping("/folders")
    public ResponseEntity<DriveDtos.FolderDto> createFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @Valid @RequestBody DriveDtos.CreateFolderRequest request
    ) {
        return ResponseEntity.status(HttpStatus.CREATED).body(driveService.createFolder(user.id(), request));
    }

    @PatchMapping("/folders/{id}")
    public ResponseEntity<DriveDtos.FolderDto> updateFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody DriveDtos.UpdateFolderRequest request
    ) {
        return ResponseEntity.ok(driveService.updateFolder(user.id(), id, request));
    }

    @DeleteMapping("/folders/{id}")
    public ResponseEntity<Void> deleteFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id
    ) {
        driveService.softDeleteFolder(user.id(), id);
        return ResponseEntity.noContent().build();
    }

    // ---- Files ----

    @PostMapping(value = "/files/upload", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public ResponseEntity<List<DriveDtos.FileDto>> uploadFiles(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) UUID spaceId,
            @RequestParam(required = false) UUID folderId,
            @RequestParam("files") List<MultipartFile> files,
            @RequestParam(value = "relativePaths", required = false) List<String> relativePaths
    ) {
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(driveService.uploadFiles(user.id(), spaceId, folderId, files, relativePaths));
    }

    @GetMapping("/files/{id}/download")
    public ResponseEntity<Resource> downloadFile(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id
    ) {
        DriveService.FileDownload download = driveService.loadFileForDownload(user.id(), id);
        ContentDisposition disposition = ContentDisposition.attachment()
                .filename(download.file().getOriginalName(), StandardCharsets.UTF_8)
                .build();

        return ResponseEntity.ok()
                .header(HttpHeaders.CONTENT_DISPOSITION, disposition.toString())
                .contentType(parseMediaTypeSafe(download.file().getMimeType()))
                .contentLength(download.file().getSizeBytes())
                .body(download.resource());
    }

    @GetMapping("/files/{id}/preview")
    public ResponseEntity<Resource> previewFile(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id
    ) {
        DriveService.FileDownload download = driveService.loadFileForDownload(user.id(), id);
        String mime = download.file().getMimeType() != null
                ? download.file().getMimeType().toLowerCase()
                : MediaType.APPLICATION_OCTET_STREAM_VALUE;

        // Neutralize active web content so previews cannot execute scripts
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

    @PatchMapping("/files/{id}")
    public ResponseEntity<DriveDtos.FileDto> updateFile(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id,
            @Valid @RequestBody DriveDtos.UpdateFileRequest request
    ) {
        return ResponseEntity.ok(driveService.updateFile(user.id(), id, request));
    }

    @DeleteMapping("/files/{id}")
    public ResponseEntity<Void> deleteFile(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id
    ) {
        driveService.softDeleteFile(user.id(), id);
        return ResponseEntity.noContent().build();
    }

    // ---- Date Timeline, Search & Starred ----

    @GetMapping("/items/timeline")
    public ResponseEntity<DriveDtos.TimelineResponse> getTimeline(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(defaultValue = "day") String granularity,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String category,
            @RequestParam(required = false) String q
    ) {
        return ResponseEntity.ok(driveService.getTimeline(
                user.id(),
                granularity,
                parseFromDate(from),
                parseToDate(to),
                category,
                q
        ));
    }

    @GetMapping("/items/search")
    public ResponseEntity<List<DriveDtos.FileDto>> search(
            @AuthenticationPrincipal AuthenticatedUser user,
            @RequestParam(required = false) UUID spaceId,
            @RequestParam(required = false) String q,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String category,
            @RequestParam(defaultValue = "createdAt") String sortBy,
            @RequestParam(defaultValue = "desc") String sortDir
    ) {
        return ResponseEntity.ok(driveService.searchFiles(
                user.id(),
                spaceId,
                q,
                parseFromDate(from),
                parseToDate(to),
                category,
                sortBy,
                sortDir
        ));
    }

    @GetMapping("/items/starred")
    public ResponseEntity<List<DriveDtos.FileDto>> getStarred(
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(driveService.getStarredFiles(user.id()));
    }

    // ---- Trash ----

    @GetMapping("/trash")
    public ResponseEntity<DriveDtos.TrashResponse> getTrash(
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        return ResponseEntity.ok(driveService.getTrash(user.id()));
    }

    @PostMapping("/trash/file/{id}/restore")
    public ResponseEntity<Void> restoreFile(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id
    ) {
        driveService.restoreFile(user.id(), id);
        return ResponseEntity.noContent().build();
    }

    @PostMapping("/trash/folder/{id}/restore")
    public ResponseEntity<Void> restoreFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id
    ) {
        driveService.restoreFolder(user.id(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/trash/file/{id}")
    public ResponseEntity<Void> permanentlyDeleteFile(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id
    ) {
        driveService.permanentlyDeleteFile(user.id(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/trash/folder/{id}")
    public ResponseEntity<Void> permanentlyDeleteFolder(
            @AuthenticationPrincipal AuthenticatedUser user,
            @PathVariable UUID id
    ) {
        driveService.permanentlyDeleteFolder(user.id(), id);
        return ResponseEntity.noContent().build();
    }

    @DeleteMapping("/trash")
    public ResponseEntity<Void> emptyTrash(
            @AuthenticationPrincipal AuthenticatedUser user
    ) {
        driveService.emptyTrash(user.id());
        return ResponseEntity.noContent().build();
    }

    // ---- Helpers ----

    private MediaType parseMediaTypeSafe(String raw) {
        try {
            return raw != null ? MediaType.parseMediaType(raw) : MediaType.APPLICATION_OCTET_STREAM;
        } catch (InvalidMediaTypeException e) {
            return MediaType.APPLICATION_OCTET_STREAM;
        }
    }

    private Instant parseFromDate(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            if (raw.length() == 10) {
                return LocalDate.parse(raw).atStartOfDay(ZoneId.systemDefault()).toInstant();
            }
            return Instant.parse(raw);
        } catch (Exception e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid 'from' date format (use YYYY-MM-DD or ISO-8601)");
        }
    }

    private Instant parseToDate(String raw) {
        if (raw == null || raw.isBlank()) return null;
        try {
            if (raw.length() == 10) {
                return LocalDate.parse(raw).plusDays(1).atStartOfDay(ZoneId.systemDefault()).toInstant().minusNanos(1);
            }
            return Instant.parse(raw);
        } catch (Exception e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Invalid 'to' date format (use YYYY-MM-DD or ISO-8601)");
        }
    }
}

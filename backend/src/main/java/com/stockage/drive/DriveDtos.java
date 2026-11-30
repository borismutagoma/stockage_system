package com.stockage.drive;

import com.stockage.file.StoredFile;
import com.stockage.folder.Folder;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

public final class DriveDtos {

    private DriveDtos() {}

    public record FolderDto(
            UUID id,
            UUID spaceId,
            UUID parentId,
            String name,
            Instant createdAt,
            Instant updatedAt,
            Instant deletedAt
    ) {
        public static FolderDto from(Folder f) {
            return new FolderDto(
                    f.getId(),
                    f.getSpaceId(),
                    f.getParentId(),
                    f.getName(),
                    f.getCreatedAt(),
                    f.getUpdatedAt(),
                    f.getDeletedAt()
            );
        }
    }

    public record FileDto(
            UUID id,
            UUID spaceId,
            UUID folderId,
            String originalName,
            String mimeType,
            String category,
            long sizeBytes,
            String sha256Checksum,
            boolean starred,
            Instant createdAt,
            Instant updatedAt,
            Instant deletedAt
    ) {
        public static FileDto from(StoredFile f) {
            return new FileDto(
                    f.getId(),
                    f.getSpaceId(),
                    f.getFolderId(),
                    f.getOriginalName(),
                    f.getMimeType(),
                    classifyMimeType(f.getMimeType(), f.getOriginalName()),
                    f.getSizeBytes(),
                    f.getSha256Checksum(),
                    f.isStarred(),
                    f.getCreatedAt(),
                    f.getUpdatedAt(),
                    f.getDeletedAt()
            );
        }
    }

    public record BreadcrumbItem(UUID id, String name) {}

    public record FolderContentsResponse(
            UUID spaceId,
            String spaceName,
            FolderDto currentFolder,
            List<BreadcrumbItem> breadcrumbs,
            List<FolderDto> folders,
            List<FileDto> files
    ) {}

    public record CreateFolderRequest(
            @NotBlank(message = "Folder name is required")
            @Size(max = 200, message = "Folder name is too long")
            String name,
            UUID parentId,
            UUID spaceId
    ) {
        public CreateFolderRequest(String name, UUID parentId) {
            this(name, parentId, null);
        }
    }

    public record UpdateFolderRequest(
            @Size(max = 200, message = "Folder name is too long")
            String name,
            boolean move,
            UUID parentId,
            UUID spaceId
    ) {
        public UpdateFolderRequest(String name, boolean move, UUID parentId) {
            this(name, move, parentId, null);
        }
    }

    public record UpdateFileRequest(
            @Size(max = 255, message = "File name is too long")
            String name,
            boolean move,
            UUID folderId,
            Boolean starred,
            UUID spaceId
    ) {
        public UpdateFileRequest(String name, boolean move, UUID folderId, Boolean starred) {
            this(name, move, folderId, starred, null);
        }
    }

    public record TimelineBucketDto(
            String key,
            String label,
            int fileCount,
            long totalSizeBytes,
            List<FileDto> files
    ) {}

    public record TimelineResponse(
            String granularity,
            int totalFiles,
            long totalSizeBytes,
            List<TimelineBucketDto> buckets
    ) {}

    public record TrashResponse(
            List<FolderDto> folders,
            List<FileDto> files
    ) {}

    public static String classifyMimeType(String mimeType, String filename) {
        String mime = mimeType != null ? mimeType.toLowerCase() : "";
        String lowerName = filename != null ? filename.toLowerCase() : "";

        if (mime.startsWith("image/")) return "image";
        if (mime.startsWith("video/")) return "video";
        if (mime.startsWith("audio/")) return "audio";
        if (mime.equals("application/pdf")
                || mime.startsWith("text/")
                || mime.contains("word")
                || mime.contains("document")
                || mime.contains("spreadsheet")
                || mime.contains("excel")
                || mime.contains("presentation")
                || mime.contains("powerpoint")
                || mime.equals("application/json")
                || mime.equals("application/xml")
                || lowerName.endsWith(".md")
                || lowerName.endsWith(".csv")
                || lowerName.endsWith(".txt")
                || lowerName.endsWith(".pdf")) {
            return "document";
        }
        if (mime.contains("zip")
                || mime.contains("tar")
                || mime.contains("gzip")
                || mime.contains("rar")
                || mime.contains("7z")
                || lowerName.endsWith(".zip")
                || lowerName.endsWith(".rar")
                || lowerName.endsWith(".7z")
                || lowerName.endsWith(".tar.gz")) {
            return "archive";
        }
        return "other";
    }
}

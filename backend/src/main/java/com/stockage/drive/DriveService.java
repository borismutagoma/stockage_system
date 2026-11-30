package com.stockage.drive;

import com.stockage.common.ApiException;
import com.stockage.file.StoredFile;
import com.stockage.file.StoredFileRepository;
import com.stockage.folder.Folder;
import com.stockage.folder.FolderRepository;
import com.stockage.space.Space;
import com.stockage.space.SpaceService;
import com.stockage.storage.StorageService;
import com.stockage.storage.StoredObject;
import com.stockage.user.User;
import com.stockage.user.UserRepository;
import org.springframework.core.io.Resource;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.file.Paths;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;

@Service
public class DriveService {

    public record FileDownload(StoredFile file, Resource resource) {}

    private final FolderRepository folderRepository;
    private final StoredFileRepository fileRepository;
    private final UserRepository userRepository;
    private final StorageService storageService;
    private final SpaceService spaceService;

    public DriveService(
            FolderRepository folderRepository,
            StoredFileRepository fileRepository,
            UserRepository userRepository,
            StorageService storageService,
            SpaceService spaceService
    ) {
        this.folderRepository = folderRepository;
        this.fileRepository = fileRepository;
        this.userRepository = userRepository;
        this.storageService = storageService;
        this.spaceService = spaceService;
    }

    @Transactional
    public DriveDtos.FolderContentsResponse getFolderContents(
            UUID ownerId,
            UUID spaceId,
            UUID folderId,
            String sortBy,
            String sortDir
    ) {
        Space defaultSpace = spaceService.ensureDefaultSpace(ownerId);
        Folder currentFolder = null;
        List<DriveDtos.BreadcrumbItem> breadcrumbs = new ArrayList<>();
        Space activeSpace;

        if (folderId != null) {
            currentFolder = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(folderId, ownerId)
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Folder not found"));
            activeSpace = spaceService.resolveSpaceOrDefault(ownerId, currentFolder.getSpaceId());
            breadcrumbs = buildBreadcrumbs(ownerId, currentFolder);
        } else {
            activeSpace = (spaceId != null)
                    ? spaceService.resolveSpaceOrDefault(ownerId, spaceId)
                    : defaultSpace;
        }

        Sort folderSort = buildFolderSort(sortBy, sortDir);
        Sort fileSort = buildFileSort(sortBy, sortDir);

        List<Folder> folders = (folderId == null)
                ? folderRepository.findByOwnerIdAndSpaceIdAndParentIdIsNullAndDeletedAtIsNull(
                        ownerId, activeSpace.getId(), folderSort)
                : folderRepository.findByOwnerIdAndParentIdAndDeletedAtIsNull(ownerId, folderId, folderSort);

        List<StoredFile> files = (folderId == null)
                ? fileRepository.findByOwnerIdAndSpaceIdAndFolderIdIsNullAndDeletedAtIsNull(
                        ownerId, activeSpace.getId(), fileSort)
                : fileRepository.findByOwnerIdAndFolderIdAndDeletedAtIsNull(ownerId, folderId, fileSort);

        return new DriveDtos.FolderContentsResponse(
                activeSpace.getId(),
                activeSpace.getName(),
                currentFolder != null ? DriveDtos.FolderDto.from(currentFolder) : null,
                breadcrumbs,
                folders.stream().map(DriveDtos.FolderDto::from).toList(),
                files.stream().map(DriveDtos.FileDto::from).toList()
        );
    }

    @Transactional
    public List<DriveDtos.FolderDto> listAllFolders(UUID ownerId, UUID spaceId) {
        spaceService.ensureDefaultSpace(ownerId);
        List<Folder> folders = (spaceId != null)
                ? folderRepository.findByOwnerIdAndSpaceIdAndDeletedAtIsNullOrderByNameAsc(ownerId, spaceId)
                : folderRepository.findByOwnerIdAndDeletedAtIsNullOrderByNameAsc(ownerId);
        return folders.stream().map(DriveDtos.FolderDto::from).toList();
    }

    @Transactional
    public DriveDtos.FolderDto createFolder(UUID ownerId, DriveDtos.CreateFolderRequest request) {
        String cleanName = sanitizeItemName(request.name());
        UUID parentId = request.parentId();
        UUID targetSpaceId;

        if (parentId != null) {
            Folder parent = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(parentId, ownerId)
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Parent folder not found"));
            targetSpaceId = (parent.getSpaceId() != null)
                    ? parent.getSpaceId()
                    : spaceService.ensureDefaultSpace(ownerId).getId();

            if (folderRepository.existsByOwnerIdAndParentIdAndNameIgnoreCaseAndDeletedAtIsNull(ownerId, parentId, cleanName)) {
                throw new ApiException(HttpStatus.CONFLICT, "A folder with this name already exists here");
            }
        } else {
            Space space = spaceService.resolveSpaceOrDefault(ownerId, request.spaceId());
            targetSpaceId = space.getId();
            if (folderRepository.existsByOwnerIdAndSpaceIdAndParentIdIsNullAndNameIgnoreCaseAndDeletedAtIsNull(
                    ownerId, targetSpaceId, cleanName)) {
                throw new ApiException(HttpStatus.CONFLICT, "A folder with this name already exists in " + space.getName());
            }
        }

        Folder folder = new Folder();
        folder.setOwnerId(ownerId);
        folder.setSpaceId(targetSpaceId);
        folder.setParentId(parentId);
        folder.setName(cleanName);

        return DriveDtos.FolderDto.from(folderRepository.save(folder));
    }

    @Transactional
    public DriveDtos.FolderDto updateFolder(UUID ownerId, UUID folderId, DriveDtos.UpdateFolderRequest request) {
        Folder folder = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(folderId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Folder not found"));

        if (request.name() != null && !request.name().isBlank()) {
            folder.setName(sanitizeItemName(request.name()));
        }

        if (request.move()) {
            UUID targetParentId = request.parentId();
            UUID newSpaceId;

            if (targetParentId != null) {
                if (targetParentId.equals(folderId)) {
                    throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot move a folder into itself");
                }
                Folder target = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(targetParentId, ownerId)
                        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Destination folder not found"));

                // Prevent cycles
                UUID cursor = target.getParentId();
                int guard = 0;
                while (cursor != null && guard++ < 100) {
                    if (cursor.equals(folderId)) {
                        throw new ApiException(HttpStatus.BAD_REQUEST, "Cannot move a folder into one of its subfolders");
                    }
                    cursor = folderRepository.findByIdAndOwnerId(cursor, ownerId)
                            .map(Folder::getParentId)
                            .orElse(null);
                }
                newSpaceId = (target.getSpaceId() != null)
                        ? target.getSpaceId()
                        : spaceService.ensureDefaultSpace(ownerId).getId();
            } else {
                Space targetSpace = (request.spaceId() != null)
                        ? spaceService.resolveSpaceOrDefault(ownerId, request.spaceId())
                        : spaceService.resolveSpaceOrDefault(ownerId, folder.getSpaceId());
                newSpaceId = targetSpace.getId();
            }

            folder.setParentId(targetParentId);
            if (!Objects.equals(folder.getSpaceId(), newSpaceId)) {
                propagateSpaceIdRecursive(ownerId, folder, newSpaceId);
            }
        }

        return DriveDtos.FolderDto.from(folderRepository.save(folder));
    }

    private void propagateSpaceIdRecursive(UUID ownerId, Folder folder, UUID newSpaceId) {
        folder.setSpaceId(newSpaceId);
        folderRepository.save(folder);

        for (StoredFile f : fileRepository.findByOwnerIdAndFolderId(ownerId, folder.getId())) {
            f.setSpaceId(newSpaceId);
            fileRepository.save(f);
        }
        for (Folder child : folderRepository.findByOwnerIdAndParentId(ownerId, folder.getId())) {
            propagateSpaceIdRecursive(ownerId, child, newSpaceId);
        }
    }

    @Transactional
    public void softDeleteFolder(UUID ownerId, UUID folderId) {
        Folder folder = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(folderId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Folder not found"));
        Instant now = Instant.now();
        softDeleteFolderRecursive(ownerId, folder, now);
    }

    private void softDeleteFolderRecursive(UUID ownerId, Folder folder, Instant deletedAt) {
        if (folder.getDeletedAt() == null) {
            folder.setDeletedAt(deletedAt);
            folderRepository.save(folder);
        }
        List<StoredFile> childFiles = fileRepository.findByOwnerIdAndFolderId(ownerId, folder.getId());
        for (StoredFile f : childFiles) {
            if (f.getDeletedAt() == null) {
                f.setDeletedAt(deletedAt);
                fileRepository.save(f);
            }
        }
        List<Folder> childFolders = folderRepository.findByOwnerIdAndParentId(ownerId, folder.getId());
        for (Folder child : childFolders) {
            softDeleteFolderRecursive(ownerId, child, deletedAt);
        }
    }

    @Transactional
    public List<DriveDtos.FileDto> uploadFiles(UUID ownerId, UUID folderId, List<MultipartFile> multipartFiles) {
        return uploadFiles(ownerId, null, folderId, multipartFiles, null);
    }

    @Transactional
    public List<DriveDtos.FileDto> uploadFiles(
            UUID ownerId,
            UUID folderId,
            List<MultipartFile> multipartFiles,
            List<String> relativePaths
    ) {
        return uploadFiles(ownerId, null, folderId, multipartFiles, relativePaths);
    }

    @Transactional
    public List<DriveDtos.FileDto> uploadFiles(
            UUID ownerId,
            UUID spaceId,
            UUID folderId,
            List<MultipartFile> multipartFiles,
            List<String> relativePaths
    ) {
        if (multipartFiles == null || multipartFiles.isEmpty()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "No files provided for upload");
        }

        UUID resolvedSpaceId;
        if (folderId != null) {
            Folder targetFolder = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(folderId, ownerId)
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Target folder not found"));
            resolvedSpaceId = (targetFolder.getSpaceId() != null)
                    ? targetFolder.getSpaceId()
                    : spaceService.ensureDefaultSpace(ownerId).getId();
        } else {
            resolvedSpaceId = spaceService.resolveSpaceOrDefault(ownerId, spaceId).getId();
        }

        User user = userRepository.findById(ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "User not found"));

        long incomingTotal = multipartFiles.stream().mapToLong(MultipartFile::getSize).sum();
        if (user.getStorageUsedBytes() + incomingTotal > user.getStorageQuotaBytes()) {
            throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Storage quota exceeded");
        }

        List<DriveDtos.FileDto> savedDtos = new ArrayList<>();
        List<String> writtenKeys = new ArrayList<>();
        Map<String, UUID> folderPathCache = new HashMap<>();
        long actualAddedBytes = 0L;

        try {
            for (int i = 0; i < multipartFiles.size(); i++) {
                MultipartFile mf = multipartFiles.get(i);
                if (mf.isEmpty() && (mf.getOriginalFilename() == null || mf.getOriginalFilename().isBlank())) {
                    continue;
                }

                String relPath = (relativePaths != null && i < relativePaths.size())
                        ? relativePaths.get(i)
                        : null;

                UUID destinationFolderId = resolveDestinationFolder(
                        ownerId, resolvedSpaceId, folderId, relPath, folderPathCache
                );
                String rawName = (relPath != null && !relPath.isBlank()) ? relPath : mf.getOriginalFilename();
                String originalName = extractCleanFilename(rawName);
                String mimeType = (mf.getContentType() != null && !mf.getContentType().isBlank())
                        ? mf.getContentType()
                        : "application/octet-stream";

                Instant now = Instant.now();
                StoredObject stored;
                try (InputStream is = mf.getInputStream()) {
                    stored = storageService.store(ownerId, is, now);
                }
                writtenKeys.add(stored.storageKey());

                if (user.getStorageUsedBytes() + actualAddedBytes + stored.sizeBytes() > user.getStorageQuotaBytes()) {
                    throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "Storage quota exceeded");
                }

                StoredFile entity = new StoredFile();
                entity.setOwnerId(ownerId);
                entity.setSpaceId(resolvedSpaceId);
                entity.setFolderId(destinationFolderId);
                entity.setOriginalName(originalName);
                entity.setStorageKey(stored.storageKey());
                entity.setMimeType(mimeType);
                entity.setSizeBytes(stored.sizeBytes());
                entity.setSha256Checksum(stored.sha256Checksum());
                entity.setCreatedAt(now);
                entity.setUpdatedAt(now);

                StoredFile saved = fileRepository.save(entity);
                actualAddedBytes += stored.sizeBytes();
                savedDtos.add(DriveDtos.FileDto.from(saved));
            }

            user.setStorageUsedBytes(user.getStorageUsedBytes() + actualAddedBytes);
            userRepository.save(user);
            return savedDtos;
        } catch (IOException e) {
            writtenKeys.forEach(storageService::delete);
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "Failed to read uploaded file stream");
        } catch (RuntimeException e) {
            writtenKeys.forEach(storageService::delete);
            throw e;
        }
    }

    private UUID resolveDestinationFolder(
            UUID ownerId,
            UUID spaceId,
            UUID baseFolderId,
            String relativePath,
            Map<String, UUID> cache
    ) {
        if (relativePath == null || relativePath.isBlank()) {
            return baseFolderId;
        }
        String normalized = relativePath.replace('\\', '/').trim();
        while (normalized.startsWith("/")) {
            normalized = normalized.substring(1);
        }
        int lastSlash = normalized.lastIndexOf('/');
        if (lastSlash <= 0) {
            return baseFolderId;
        }
        String dirPath = normalized.substring(0, lastSlash);
        String[] segments = dirPath.split("/");

        UUID currentParent = baseFolderId;
        StringBuilder keyBuilder = new StringBuilder(spaceId.toString())
                .append(':')
                .append(baseFolderId != null ? baseFolderId.toString() : "root");

        for (String rawSegment : segments) {
            String segment = rawSegment.trim();
            if (segment.isEmpty() || segment.equals(".") || segment.equals("..")) {
                continue;
            }
            keyBuilder.append('/').append(segment.toLowerCase());
            String cacheKey = keyBuilder.toString();

            UUID cachedId = cache.get(cacheKey);
            if (cachedId != null) {
                currentParent = cachedId;
                continue;
            }

            UUID parentForQuery = currentParent;
            Folder folder = (parentForQuery == null)
                    ? folderRepository
                            .findFirstByOwnerIdAndSpaceIdAndParentIdIsNullAndNameIgnoreCaseAndDeletedAtIsNull(
                                    ownerId, spaceId, segment)
                            .orElseGet(() -> createFolderEntity(ownerId, spaceId, null, segment))
                    : folderRepository
                            .findFirstByOwnerIdAndParentIdAndNameIgnoreCaseAndDeletedAtIsNull(
                                    ownerId, parentForQuery, segment)
                            .orElseGet(() -> createFolderEntity(ownerId, spaceId, parentForQuery, segment));

            cache.put(cacheKey, folder.getId());
            currentParent = folder.getId();
        }

        return currentParent;
    }

    private Folder createFolderEntity(UUID ownerId, UUID spaceId, UUID parentId, String name) {
        Folder folder = new Folder();
        folder.setOwnerId(ownerId);
        folder.setSpaceId(spaceId);
        folder.setParentId(parentId);
        folder.setName(sanitizeItemName(name));
        return folderRepository.save(folder);
    }

    @Transactional(readOnly = true)
    public FileDownload loadFileForDownload(UUID ownerId, UUID fileId) {
        StoredFile file = fileRepository.findByIdAndOwnerIdAndDeletedAtIsNull(fileId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "File not found"));
        Resource resource = storageService.loadAsResource(file.getStorageKey());
        return new FileDownload(file, resource);
    }

    @Transactional
    public DriveDtos.FileDto updateFile(UUID ownerId, UUID fileId, DriveDtos.UpdateFileRequest request) {
        StoredFile file = fileRepository.findByIdAndOwnerIdAndDeletedAtIsNull(fileId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "File not found"));

        if (request.name() != null && !request.name().isBlank()) {
            file.setOriginalName(sanitizeItemName(request.name()));
        }

        if (request.move()) {
            if (request.folderId() != null) {
                Folder dest = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(request.folderId(), ownerId)
                        .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Destination folder not found"));
                file.setFolderId(dest.getId());
                file.setSpaceId(dest.getSpaceId() != null
                        ? dest.getSpaceId()
                        : spaceService.ensureDefaultSpace(ownerId).getId());
            } else {
                file.setFolderId(null);
                if (request.spaceId() != null) {
                    Space destSpace = spaceService.resolveSpaceOrDefault(ownerId, request.spaceId());
                    file.setSpaceId(destSpace.getId());
                }
            }
        }

        if (request.starred() != null) {
            file.setStarred(request.starred());
        }

        return DriveDtos.FileDto.from(fileRepository.save(file));
    }

    @Transactional
    public void softDeleteFile(UUID ownerId, UUID fileId) {
        StoredFile file = fileRepository.findByIdAndOwnerIdAndDeletedAtIsNull(fileId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "File not found"));
        file.setDeletedAt(Instant.now());
        fileRepository.save(file);
    }

    @Transactional(readOnly = true)
    public DriveDtos.TimelineResponse getTimeline(
            UUID ownerId,
            String granularity,
            Instant from,
            Instant to,
            String category,
            String query
    ) {
        String mode = (granularity == null || granularity.isBlank()) ? "day" : granularity.toLowerCase();
        if (!mode.equals("day") && !mode.equals("month") && !mode.equals("year")) {
            mode = "day";
        }

        List<StoredFile> allFiles = fileRepository.findByOwnerIdAndDeletedAtIsNullOrderByCreatedAtDesc(ownerId);
        List<StoredFile> filtered = filterFiles(allFiles, from, to, category, query);

        ZoneId zone = ZoneId.systemDefault();
        LocalDate today = LocalDate.now(zone);
        LocalDate yesterday = today.minusDays(1);

        DateTimeFormatter dayKeyFmt = DateTimeFormatter.ISO_LOCAL_DATE;
        DateTimeFormatter dayLabelFmt = DateTimeFormatter.ofPattern("EEE, MMM d, yyyy", Locale.ENGLISH);
        DateTimeFormatter monthKeyFmt = DateTimeFormatter.ofPattern("yyyy-MM");
        DateTimeFormatter monthLabelFmt = DateTimeFormatter.ofPattern("MMMM yyyy", Locale.ENGLISH);

        Map<String, List<StoredFile>> grouped = new LinkedHashMap<>();
        Map<String, String> labels = new LinkedHashMap<>();

        for (StoredFile file : filtered) {
            LocalDate localDate = file.getCreatedAt().atZone(zone).toLocalDate();
            String key;
            String label;
            if (mode.equals("year")) {
                key = String.valueOf(localDate.getYear());
                label = key;
            } else if (mode.equals("month")) {
                key = localDate.format(monthKeyFmt);
                label = localDate.format(monthLabelFmt);
            } else {
                key = localDate.format(dayKeyFmt);
                if (localDate.equals(today)) {
                    label = "Today — " + localDate.format(dayLabelFmt);
                } else if (localDate.equals(yesterday)) {
                    label = "Yesterday — " + localDate.format(dayLabelFmt);
                } else {
                    label = localDate.format(dayLabelFmt);
                }
            }
            grouped.computeIfAbsent(key, k -> new ArrayList<>()).add(file);
            labels.putIfAbsent(key, label);
        }

        List<DriveDtos.TimelineBucketDto> buckets = new ArrayList<>();
        long totalSize = 0L;
        for (Map.Entry<String, List<StoredFile>> entry : grouped.entrySet()) {
            List<StoredFile> bucketFiles = entry.getValue();
            long bucketSize = bucketFiles.stream().mapToLong(StoredFile::getSizeBytes).sum();
            totalSize += bucketSize;
            buckets.add(new DriveDtos.TimelineBucketDto(
                    entry.getKey(),
                    labels.get(entry.getKey()),
                    bucketFiles.size(),
                    bucketSize,
                    bucketFiles.stream().map(DriveDtos.FileDto::from).toList()
            ));
        }

        return new DriveDtos.TimelineResponse(mode, filtered.size(), totalSize, buckets);
    }

    @Transactional
    public List<DriveDtos.FileDto> searchFiles(
            UUID ownerId,
            UUID spaceId,
            String query,
            Instant from,
            Instant to,
            String category,
            String sortBy,
            String sortDir
    ) {
        spaceService.ensureDefaultSpace(ownerId);
        List<StoredFile> allFiles = (spaceId != null)
                ? fileRepository.findByOwnerIdAndSpaceIdAndDeletedAtIsNullOrderByCreatedAtDesc(ownerId, spaceId)
                : fileRepository.findByOwnerIdAndDeletedAtIsNullOrderByCreatedAtDesc(ownerId);
        List<StoredFile> filtered = new ArrayList<>(filterFiles(allFiles, from, to, category, query));

        Comparator<StoredFile> cmp = switch (sortBy != null ? sortBy : "createdAt") {
            case "name" -> Comparator.comparing(StoredFile::getOriginalName, String.CASE_INSENSITIVE_ORDER);
            case "size" -> Comparator.comparingLong(StoredFile::getSizeBytes);
            case "updatedAt" -> Comparator.comparing(StoredFile::getUpdatedAt);
            default -> Comparator.comparing(StoredFile::getCreatedAt);
        };
        if (!"asc".equalsIgnoreCase(sortDir)) {
            cmp = cmp.reversed();
        }
        filtered.sort(cmp);
        return filtered.stream().map(DriveDtos.FileDto::from).toList();
    }

    @Transactional(readOnly = true)
    public List<DriveDtos.FileDto> getStarredFiles(UUID ownerId) {
        return fileRepository.findByOwnerIdAndStarredTrueAndDeletedAtIsNullOrderByUpdatedAtDesc(ownerId)
                .stream()
                .map(DriveDtos.FileDto::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public DriveDtos.TrashResponse getTrash(UUID ownerId) {
        List<Folder> deletedFolders = folderRepository.findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(ownerId);
        Set<UUID> deletedFolderIds = new HashSet<>();
        for (Folder f : deletedFolders) {
            deletedFolderIds.add(f.getId());
        }

        List<DriveDtos.FolderDto> topFolders = deletedFolders.stream()
                .filter(f -> f.getParentId() == null || !deletedFolderIds.contains(f.getParentId()))
                .map(DriveDtos.FolderDto::from)
                .toList();

        List<DriveDtos.FileDto> topFiles = fileRepository.findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(ownerId)
                .stream()
                .filter(f -> f.getFolderId() == null || !deletedFolderIds.contains(f.getFolderId()))
                .map(DriveDtos.FileDto::from)
                .toList();

        return new DriveDtos.TrashResponse(topFolders, topFiles);
    }

    @Transactional
    public void restoreFile(UUID ownerId, UUID fileId) {
        StoredFile file = fileRepository.findByIdAndOwnerId(fileId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "File not found"));
        if (file.getDeletedAt() == null) {
            return;
        }
        if (file.getFolderId() != null) {
            boolean parentActive = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(file.getFolderId(), ownerId).isPresent();
            if (!parentActive) {
                file.setFolderId(null);
            }
        }
        if (file.getSpaceId() == null) {
            file.setSpaceId(spaceService.ensureDefaultSpace(ownerId).getId());
        }
        file.setDeletedAt(null);
        fileRepository.save(file);
    }

    @Transactional
    public void restoreFolder(UUID ownerId, UUID folderId) {
        Folder folder = folderRepository.findByIdAndOwnerId(folderId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Folder not found"));
        if (folder.getDeletedAt() == null) {
            return;
        }
        if (folder.getParentId() != null) {
            boolean parentActive = folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(folder.getParentId(), ownerId).isPresent();
            if (!parentActive) {
                folder.setParentId(null);
            }
        }
        if (folder.getSpaceId() == null) {
            folder.setSpaceId(spaceService.ensureDefaultSpace(ownerId).getId());
        }
        restoreFolderRecursive(ownerId, folder);
    }

    private void restoreFolderRecursive(UUID ownerId, Folder folder) {
        folder.setDeletedAt(null);
        folderRepository.save(folder);
        for (StoredFile f : fileRepository.findByOwnerIdAndFolderId(ownerId, folder.getId())) {
            f.setDeletedAt(null);
            fileRepository.save(f);
        }
        for (Folder child : folderRepository.findByOwnerIdAndParentId(ownerId, folder.getId())) {
            restoreFolderRecursive(ownerId, child);
        }
    }

    @Transactional
    public void permanentlyDeleteFile(UUID ownerId, UUID fileId) {
        StoredFile file = fileRepository.findByIdAndOwnerId(fileId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "File not found"));

        long freedBytes = file.getSizeBytes();
        String key = file.getStorageKey();
        fileRepository.delete(file);
        storageService.delete(key);

        decrementUserStorage(ownerId, freedBytes);
    }

    @Transactional
    public void permanentlyDeleteFolder(UUID ownerId, UUID folderId) {
        Folder folder = folderRepository.findByIdAndOwnerId(folderId, ownerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "Folder not found"));

        long freedBytes = purgeFolderRecursive(ownerId, folder);
        decrementUserStorage(ownerId, freedBytes);
    }

    private long purgeFolderRecursive(UUID ownerId, Folder folder) {
        long freed = 0L;
        for (StoredFile f : fileRepository.findByOwnerIdAndFolderId(ownerId, folder.getId())) {
            freed += f.getSizeBytes();
            String key = f.getStorageKey();
            fileRepository.delete(f);
            storageService.delete(key);
        }
        for (Folder child : folderRepository.findByOwnerIdAndParentId(ownerId, folder.getId())) {
            freed += purgeFolderRecursive(ownerId, child);
        }
        folderRepository.delete(folder);
        return freed;
    }

    @Transactional
    public void emptyTrash(UUID ownerId) {
        List<StoredFile> deletedFiles = fileRepository.findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(ownerId);
        long freed = 0L;
        for (StoredFile f : deletedFiles) {
            freed += f.getSizeBytes();
            String key = f.getStorageKey();
            fileRepository.delete(f);
            storageService.delete(key);
        }
        List<Folder> deletedFolders = folderRepository.findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(ownerId);
        folderRepository.deleteAll(deletedFolders);

        decrementUserStorage(ownerId, freed);
    }

    private void decrementUserStorage(UUID ownerId, long freedBytes) {
        if (freedBytes <= 0) return;
        userRepository.findById(ownerId).ifPresent(user -> {
            user.setStorageUsedBytes(Math.max(0L, user.getStorageUsedBytes() - freedBytes));
            userRepository.save(user);
        });
    }

    private List<StoredFile> filterFiles(
            List<StoredFile> files,
            Instant from,
            Instant to,
            String category,
            String query
    ) {
        String q = (query != null && !query.isBlank()) ? query.trim().toLowerCase() : null;
        String cat = (category != null && !category.isBlank() && !category.equalsIgnoreCase("all"))
                ? category.trim().toLowerCase()
                : null;

        return files.stream()
                .filter(f -> from == null || !f.getCreatedAt().isBefore(from))
                .filter(f -> to == null || !f.getCreatedAt().isAfter(to))
                .filter(f -> q == null || f.getOriginalName().toLowerCase().contains(q))
                .filter(f -> cat == null || DriveDtos.classifyMimeType(f.getMimeType(), f.getOriginalName()).equals(cat))
                .toList();
    }

    private List<DriveDtos.BreadcrumbItem> buildBreadcrumbs(UUID ownerId, Folder currentFolder) {
        LinkedList<DriveDtos.BreadcrumbItem> trail = new LinkedList<>();
        Folder cursor = currentFolder;
        int guard = 0;
        while (cursor != null && guard++ < 100) {
            trail.addFirst(new DriveDtos.BreadcrumbItem(cursor.getId(), cursor.getName()));
            UUID parentId = cursor.getParentId();
            cursor = (parentId != null)
                    ? folderRepository.findByIdAndOwnerIdAndDeletedAtIsNull(parentId, ownerId).orElse(null)
                    : null;
        }
        return trail;
    }

    private Sort buildFolderSort(String sortBy, String sortDir) {
        Sort.Direction dir = "asc".equalsIgnoreCase(sortDir) ? Sort.Direction.ASC : Sort.Direction.DESC;
        String prop = switch (sortBy != null ? sortBy : "createdAt") {
            case "name" -> "name";
            case "updatedAt" -> "updatedAt";
            default -> "createdAt";
        };
        return Sort.by(dir, prop);
    }

    private Sort buildFileSort(String sortBy, String sortDir) {
        Sort.Direction dir = "asc".equalsIgnoreCase(sortDir) ? Sort.Direction.ASC : Sort.Direction.DESC;
        String prop = switch (sortBy != null ? sortBy : "createdAt") {
            case "name" -> "originalName";
            case "size" -> "sizeBytes";
            case "updatedAt" -> "updatedAt";
            default -> "createdAt";
        };
        return Sort.by(dir, prop);
    }

    private String sanitizeItemName(String raw) {
        if (raw == null || raw.isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Name cannot be empty");
        }
        String trimmed = raw.trim();
        if (trimmed.contains("/") || trimmed.contains("\\") || trimmed.equals(".") || trimmed.equals("..")) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "Name contains invalid characters");
        }
        return trimmed;
    }

    private String extractCleanFilename(String originalFilename) {
        if (originalFilename == null || originalFilename.isBlank()) {
            return "untitled";
        }
        String base = Paths.get(originalFilename.replace('\\', '/')).getFileName().toString().trim();
        return base.isEmpty() ? "untitled" : base;
    }
}

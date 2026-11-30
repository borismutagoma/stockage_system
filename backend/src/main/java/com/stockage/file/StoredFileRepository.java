package com.stockage.file;

import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface StoredFileRepository extends JpaRepository<StoredFile, UUID> {
    Optional<StoredFile> findByIdAndOwnerIdAndDeletedAtIsNull(UUID id, UUID ownerId);
    Optional<StoredFile> findByIdAndOwnerId(UUID id, UUID ownerId);

    List<StoredFile> findByOwnerIdAndSpaceIdAndFolderIdIsNullAndDeletedAtIsNull(UUID ownerId, UUID spaceId, Sort sort);
    List<StoredFile> findByOwnerIdAndFolderIdAndDeletedAtIsNull(UUID ownerId, UUID folderId, Sort sort);
    List<StoredFile> findByOwnerIdAndDeletedAtIsNullOrderByCreatedAtDesc(UUID ownerId);
    List<StoredFile> findByOwnerIdAndSpaceIdAndDeletedAtIsNullOrderByCreatedAtDesc(UUID ownerId, UUID spaceId);
    List<StoredFile> findByOwnerIdAndStarredTrueAndDeletedAtIsNullOrderByUpdatedAtDesc(UUID ownerId);
    List<StoredFile> findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(UUID ownerId);
    List<StoredFile> findByOwnerIdAndFolderId(UUID ownerId, UUID folderId);

    long countByOwnerIdAndSpaceIdAndDeletedAtIsNull(UUID ownerId, UUID spaceId);

    @Query("SELECT COALESCE(SUM(f.sizeBytes), 0) FROM StoredFile f " +
            "WHERE f.ownerId = :ownerId AND f.spaceId = :spaceId AND f.deletedAt IS NULL")
    long sumSizeByOwnerIdAndSpaceIdAndDeletedAtIsNull(@Param("ownerId") UUID ownerId, @Param("spaceId") UUID spaceId);

    @Modifying
    @Query("UPDATE StoredFile f SET f.spaceId = :spaceId WHERE f.ownerId = :ownerId AND f.spaceId IS NULL")
    int assignDefaultSpaceWhereNull(@Param("ownerId") UUID ownerId, @Param("spaceId") UUID spaceId);

    @Modifying
    @Query("UPDATE StoredFile f SET f.spaceId = :targetSpaceId WHERE f.ownerId = :ownerId AND f.spaceId = :sourceSpaceId")
    int reassignSpace(
            @Param("ownerId") UUID ownerId,
            @Param("sourceSpaceId") UUID sourceSpaceId,
            @Param("targetSpaceId") UUID targetSpaceId
    );

    @Modifying
    @Query("UPDATE StoredFile f SET f.deletedAt = :deletedAt, f.spaceId = :fallbackSpaceId, f.folderId = null " +
            "WHERE f.ownerId = :ownerId AND f.spaceId = :spaceId AND f.deletedAt IS NULL")
    int softDeleteAndReassignSpace(
            @Param("ownerId") UUID ownerId,
            @Param("spaceId") UUID spaceId,
            @Param("fallbackSpaceId") UUID fallbackSpaceId,
            @Param("deletedAt") Instant deletedAt
    );
}

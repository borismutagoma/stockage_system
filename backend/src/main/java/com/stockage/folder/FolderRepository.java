package com.stockage.folder;

import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FolderRepository extends JpaRepository<Folder, UUID> {
    Optional<Folder> findByIdAndOwnerIdAndDeletedAtIsNull(UUID id, UUID ownerId);
    Optional<Folder> findByIdAndOwnerId(UUID id, UUID ownerId);

    List<Folder> findByOwnerIdAndSpaceIdAndParentIdIsNullAndDeletedAtIsNull(UUID ownerId, UUID spaceId, Sort sort);
    List<Folder> findByOwnerIdAndParentIdAndDeletedAtIsNull(UUID ownerId, UUID parentId, Sort sort);
    List<Folder> findByOwnerIdAndDeletedAtIsNullOrderByNameAsc(UUID ownerId);
    List<Folder> findByOwnerIdAndSpaceIdAndDeletedAtIsNullOrderByNameAsc(UUID ownerId, UUID spaceId);
    List<Folder> findByOwnerIdAndParentId(UUID ownerId, UUID parentId);
    List<Folder> findByOwnerIdAndDeletedAtIsNotNullOrderByDeletedAtDesc(UUID ownerId);

    boolean existsByOwnerIdAndSpaceIdAndParentIdIsNullAndNameIgnoreCaseAndDeletedAtIsNull(
            UUID ownerId, UUID spaceId, String name
    );
    boolean existsByOwnerIdAndParentIdAndNameIgnoreCaseAndDeletedAtIsNull(
            UUID ownerId, UUID parentId, String name
    );
    Optional<Folder> findFirstByOwnerIdAndSpaceIdAndParentIdIsNullAndNameIgnoreCaseAndDeletedAtIsNull(
            UUID ownerId, UUID spaceId, String name
    );
    Optional<Folder> findFirstByOwnerIdAndParentIdAndNameIgnoreCaseAndDeletedAtIsNull(
            UUID ownerId, UUID parentId, String name
    );

    @Modifying
    @Query("UPDATE Folder f SET f.spaceId = :targetSpaceId WHERE f.ownerId = :ownerId AND f.spaceId = :sourceSpaceId")
    int reassignSpace(
            @Param("ownerId") UUID ownerId,
            @Param("sourceSpaceId") UUID sourceSpaceId,
            @Param("targetSpaceId") UUID targetSpaceId
    );

    @Modifying
    @Query("UPDATE Folder f SET f.spaceId = :spaceId WHERE f.ownerId = :ownerId AND f.spaceId IS NULL")
    int assignDefaultSpaceWhereNull(@Param("ownerId") UUID ownerId, @Param("spaceId") UUID spaceId);

    @Modifying
    @Query("UPDATE Folder f SET f.deletedAt = :deletedAt, f.spaceId = :fallbackSpaceId, f.parentId = null " +
            "WHERE f.ownerId = :ownerId AND f.spaceId = :spaceId AND f.deletedAt IS NULL")
    int softDeleteAndReassignSpace(
            @Param("ownerId") UUID ownerId,
            @Param("spaceId") UUID spaceId,
            @Param("fallbackSpaceId") UUID fallbackSpaceId,
            @Param("deletedAt") Instant deletedAt
    );
}

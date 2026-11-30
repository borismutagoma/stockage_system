package com.stockage.share;

import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;

public interface FolderShareLinkRepository extends JpaRepository<FolderShareLink, UUID> {
    Optional<FolderShareLink> findByToken(String token);
    Optional<FolderShareLink> findByIdAndOwnerId(UUID id, UUID ownerId);
    List<FolderShareLink> findByFolderIdAndOwnerIdOrderByCreatedAtDesc(UUID folderId, UUID ownerId);
    void deleteByFolderId(UUID folderId);
}

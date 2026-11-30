package com.stockage.share;

public enum SharePermission {
    VIEW,
    UPLOAD,
    EDIT;

    public boolean canUpload() {
        return this == UPLOAD || this == EDIT;
    }

    public boolean canEdit() {
        return this == EDIT;
    }
}

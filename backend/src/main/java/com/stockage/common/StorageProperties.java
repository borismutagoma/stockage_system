package com.stockage.common;

import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.stereotype.Component;

@Component
@ConfigurationProperties(prefix = "app.storage")
public class StorageProperties {
    private String rootDir = "../storage";
    private long defaultQuotaBytes = 5L * 1024 * 1024 * 1024; // 5 GB

    public String getRootDir() {
        return rootDir;
    }

    public void setRootDir(String rootDir) {
        this.rootDir = rootDir;
    }

    public long getDefaultQuotaBytes() {
        return defaultQuotaBytes;
    }

    public void setDefaultQuotaBytes(long defaultQuotaBytes) {
        this.defaultQuotaBytes = defaultQuotaBytes;
    }
}

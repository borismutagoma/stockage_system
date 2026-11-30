package com.stockage;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.AutoConfigureMockMvc;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.http.MediaType;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.MvcResult;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

@SpringBootTest
@AutoConfigureMockMvc
class StockageBackendApplicationTests {

    private static Path tempStorageDir;

    @DynamicPropertySource
    static void registerProperties(DynamicPropertyRegistry registry) throws Exception {
        tempStorageDir = Files.createTempDirectory("stockage-test-storage");
        registry.add("spring.datasource.url", () -> "jdbc:h2:mem:stockagetest;MODE=PostgreSQL;DB_CLOSE_DELAY=-1");
        registry.add("app.storage.root-dir", () -> tempStorageDir.toAbsolutePath().toString());
    }

    @Autowired
    private MockMvc mockMvc;

    @Autowired
    private ObjectMapper objectMapper;

    @Test
    void fullMultiUserDriveLifecycle() throws Exception {
        // 1. Register User A and User B
        String tokenA = registerAndGetToken("alice@example.com", "Alice", "secret123");
        String tokenB = registerAndGetToken("bob@example.com", "Bob", "secret456");

        // 2. Unauthenticated request rejected with 401
        mockMvc.perform(get("/api/folders/root"))
                .andExpect(status().isUnauthorized());

        // 3. Alice creates a folder
        MvcResult folderRes = mockMvc.perform(post("/api/folders")
                        .header("Authorization", "Bearer " + tokenA)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("name", "Projects 2026"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("Projects 2026"))
                .andReturn();
        String folderId = objectMapper.readTree(folderRes.getResponse().getContentAsString()).get("id").asText();

        // 4. Alice uploads a file into the folder
        byte[] payload = "Hello Stockage Cloud Storage!".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile multipartFile = new MockMultipartFile(
                "files", "notes.txt", "text/plain", payload
        );
        MvcResult uploadRes = mockMvc.perform(multipart("/api/files/upload")
                        .file(multipartFile)
                        .param("folderId", folderId)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$[0].originalName").value("notes.txt"))
                .andExpect(jsonPath("$[0].sizeBytes").value(payload.length))
                .andReturn();
        String fileId = objectMapper.readTree(uploadRes.getResponse().getContentAsString()).get(0).get("id").asText();

        // 5. Multi-user isolation: Bob cannot read Alice's folder or download Alice's file
        mockMvc.perform(get("/api/folders/" + folderId)
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        mockMvc.perform(get("/api/files/" + fileId + "/download")
                        .header("Authorization", "Bearer " + tokenB))
                .andExpect(status().isNotFound());

        // 6. Alice downloads her file and bytes match
        MvcResult dlRes = mockMvc.perform(get("/api/files/" + fileId + "/download")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andReturn();
        assertThat(dlRes.getResponse().getContentAsByteArray()).isEqualTo(payload);

        // 7. Timeline endpoint groups Alice's file by date
        mockMvc.perform(get("/api/items/timeline")
                        .param("granularity", "day")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.totalFiles").value(1))
                .andExpect(jsonPath("$.buckets[0].files[0].originalName").value("notes.txt"));

        // 8. Soft delete -> appears in Trash -> restore -> permanent delete reclaims quota
        mockMvc.perform(delete("/api/files/" + fileId)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isNoContent());

        mockMvc.perform(get("/api/trash")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.files[0].id").value(fileId));

        mockMvc.perform(post("/api/trash/file/" + fileId + "/restore")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isNoContent());

        mockMvc.perform(delete("/api/trash/file/" + fileId)
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isNoContent());

        // Quota used should be back to 0
        mockMvc.perform(get("/api/auth/me")
                        .header("Authorization", "Bearer " + tokenA))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.storageUsedBytes").value(0));
    }

    @Test
    void protectedFolderShareLinkAndPermissionsLifecycle() throws Exception {
        String tokenOwner = registerAndGetToken("owner-share@example.com", "Owner", "secret123");
        String tokenInvited = registerAndGetToken("invited-share@example.com", "Invited", "secret456");

        // Owner creates folder & uploads a file
        MvcResult folderRes = mockMvc.perform(post("/api/folders")
                        .header("Authorization", "Bearer " + tokenOwner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("name", "Client Pitch"))))
                .andExpect(status().isCreated())
                .andReturn();
        String folderId = objectMapper.readTree(folderRes.getResponse().getContentAsString()).get("id").asText();

        MockMultipartFile initialFile = new MockMultipartFile(
                "files", "deck.pdf", "application/pdf", "%PDF-1.4 fake".getBytes(StandardCharsets.UTF_8)
        );
        MvcResult uploadRes = mockMvc.perform(multipart("/api/files/upload")
                        .file(initialFile)
                        .param("folderId", folderId)
                        .header("Authorization", "Bearer " + tokenOwner))
                .andExpect(status().isCreated())
                .andReturn();
        String fileId = objectMapper.readTree(uploadRes.getResponse().getContentAsString()).get(0).get("id").asText();

        // 1. Owner creates a password-protected VIEW-only link with downloads disabled
        MvcResult linkRes = mockMvc.perform(post("/api/folders/" + folderId + "/shares/links")
                        .header("Authorization", "Bearer " + tokenOwner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "permission", "VIEW",
                                "password", "topsecret",
                                "requireAuth", false,
                                "allowDownload", false,
                                "expiresInHours", 24,
                                "label", "Client Preview"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.passwordProtected").value(true))
                .andExpect(jsonPath("$.permission").value("VIEW"))
                .andExpect(jsonPath("$.allowDownload").value(false))
                .andReturn();
        JsonNode linkNode = objectMapper.readTree(linkRes.getResponse().getContentAsString());
        String linkId = linkNode.get("id").asText();
        String shareToken = linkNode.get("token").asText();

        // 2. Guest checks public info (no files leaked)
        mockMvc.perform(get("/api/shared/" + shareToken + "/info"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.folderName").value("Client Pitch"))
                .andExpect(jsonPath("$.passwordProtected").value(true));

        // 3. Wrong password rejected with 403
        mockMvc.perform(post("/api/shared/" + shareToken + "/unlock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("password", "wrong"))))
                .andExpect(status().isForbidden());

        // 4. Correct password returns shareAccessToken
        MvcResult unlockRes = mockMvc.perform(post("/api/shared/" + shareToken + "/unlock")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("password", "topsecret"))))
                .andExpect(status().isOk())
                .andReturn();
        String shareJwt = objectMapper.readTree(unlockRes.getResponse().getContentAsString())
                .get("shareAccessToken").asText();

        // 5. Guest can browse contents, cannot download (disabled), cannot upload (VIEW only)
        mockMvc.perform(get("/api/shared/" + shareToken + "/contents")
                        .header("X-Share-Token", shareJwt))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.files[0].originalName").value("deck.pdf"));

        mockMvc.perform(get("/api/shared/" + shareToken + "/files/" + fileId + "/download")
                        .header("X-Share-Token", shareJwt))
                .andExpect(status().isForbidden());

        MockMultipartFile guestUpload = new MockMultipartFile(
                "files", "feedback.txt", "text/plain", "Looks great".getBytes(StandardCharsets.UTF_8)
        );
        mockMvc.perform(multipart("/api/shared/" + shareToken + "/files/upload")
                        .file(guestUpload)
                        .header("X-Share-Token", shareJwt))
                .andExpect(status().isForbidden());

        // 6. Owner upgrades link to EDIT + allowDownload=true -> takes effect immediately
        mockMvc.perform(patch("/api/folders/" + folderId + "/shares/links/" + linkId)
                        .header("Authorization", "Bearer " + tokenOwner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "permission", "EDIT",
                                "allowDownload", true
                        ))))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.permission").value("EDIT"));

        mockMvc.perform(multipart("/api/shared/" + shareToken + "/files/upload")
                        .file(guestUpload)
                        .header("X-Share-Token", shareJwt))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$[0].originalName").value("feedback.txt"));

        // 7. Owner revokes link -> guest immediately gets 410 Gone
        mockMvc.perform(patch("/api/folders/" + folderId + "/shares/links/" + linkId)
                        .header("Authorization", "Bearer " + tokenOwner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("revoked", true))))
                .andExpect(status().isOk());

        mockMvc.perform(get("/api/shared/" + shareToken + "/contents")
                        .header("X-Share-Token", shareJwt))
                .andExpect(status().isGone());

        // 8. Owner invites another My Space user directly by email
        mockMvc.perform(post("/api/folders/" + folderId + "/shares/invite")
                        .header("Authorization", "Bearer " + tokenOwner)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", "invited-share@example.com",
                                "permission", "UPLOAD"
                        ))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.permission").value("UPLOAD"));

        mockMvc.perform(get("/api/shared-with-me")
                        .header("Authorization", "Bearer " + tokenInvited))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].folderName").value("Client Pitch"))
                .andExpect(jsonPath("$[0].permission").value("UPLOAD"));
    }

    @Test
    void importWholeNestedFolderPreservesHierarchy() throws Exception {
        String token = registerAndGetToken("folder-import@example.com", "Importer", "secret123");

        MockMultipartFile f1 = new MockMultipartFile("files", "cv.pdf", "application/pdf", "pdf-bytes".getBytes(StandardCharsets.UTF_8));
        MockMultipartFile f2 = new MockMultipartFile("files", "avatar.png", "image/png", "png-bytes".getBytes(StandardCharsets.UTF_8));

        mockMvc.perform(multipart("/api/files/upload")
                        .file(f1)
                        .file(f2)
                        .param("relativePaths", "Portfolio/2026/cv.pdf")
                        .param("relativePaths", "Portfolio/images/avatar.png")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$[0].originalName").value("cv.pdf"))
                .andExpect(jsonPath("$[1].originalName").value("avatar.png"));

        // Root should now have the "Portfolio" folder
        MvcResult rootRes = mockMvc.perform(get("/api/folders/root")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.folders[0].name").value("Portfolio"))
                .andReturn();
        String portfolioId = objectMapper.readTree(rootRes.getResponse().getContentAsString())
                .get("folders").get(0).get("id").asText();

        // Inside Portfolio should be "2026" and "images"
        MvcResult subRes = mockMvc.perform(get("/api/folders/" + portfolioId)
                        .param("sortBy", "name")
                        .param("sortDir", "asc")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.folders[0].name").value("2026"))
                .andExpect(jsonPath("$.folders[1].name").value("images"))
                .andReturn();
        String yearFolderId = objectMapper.readTree(subRes.getResponse().getContentAsString())
                .get("folders").get(0).get("id").asText();

        // Inside 2026 should be cv.pdf
        mockMvc.perform(get("/api/folders/" + yearFolderId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.files[0].originalName").value("cv.pdf"));
    }

    @Test
    void multipleSpacesIsolationAndImportIntoChosenSpace() throws Exception {
        String token = registerAndGetToken("spaces-user@example.com", "SpacesUser", "secret123");

        // 1. Default Home space exists automatically
        MvcResult spacesRes = mockMvc.perform(get("/api/spaces")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$[0].name").value("Home"))
                .andExpect(jsonPath("$[0].defaultSpace").value(true))
                .andReturn();
        String homeSpaceId = objectMapper.readTree(spacesRes.getResponse().getContentAsString())
                .get(0).get("id").asText();

        // 2. Create Work and School spaces
        MvcResult schoolRes = mockMvc.perform(post("/api/spaces")
                        .header("Authorization", "Bearer " + token)
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of("name", "School", "color", "emerald"))))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$.name").value("School"))
                .andReturn();
        String schoolSpaceId = objectMapper.readTree(schoolRes.getResponse().getContentAsString())
                .get("id").asText();

        // 3. Import a whole folder directly into the School space
        MockMultipartFile lecture = new MockMultipartFile(
                "files", "lecture1.pdf", "application/pdf", "%PDF-1.4".getBytes(StandardCharsets.UTF_8)
        );
        mockMvc.perform(multipart("/api/files/upload")
                        .file(lecture)
                        .param("spaceId", schoolSpaceId)
                        .param("relativePaths", "Semester1/Math/lecture1.pdf")
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isCreated())
                .andExpect(jsonPath("$[0].spaceId").value(schoolSpaceId));

        // 4. School space has Semester1; Home space remains clean/empty
        mockMvc.perform(get("/api/folders/root")
                        .param("spaceId", schoolSpaceId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.spaceName").value("School"))
                .andExpect(jsonPath("$.folders[0].name").value("Semester1"));

        mockMvc.perform(get("/api/folders/root")
                        .param("spaceId", homeSpaceId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.spaceName").value("Home"))
                .andExpect(jsonPath("$.folders").isEmpty());

        // 5. Cannot delete default Home space
        mockMvc.perform(delete("/api/spaces/" + homeSpaceId)
                        .header("Authorization", "Bearer " + token))
                .andExpect(status().isBadRequest());
    }

    private String registerAndGetToken(String email, String username, String password) throws Exception {
        MvcResult res = mockMvc.perform(post("/api/auth/register")
                        .contentType(MediaType.APPLICATION_JSON)
                        .content(objectMapper.writeValueAsString(Map.of(
                                "email", email,
                                "username", username,
                                "password", password
                        ))))
                .andExpect(status().isCreated())
                .andReturn();
        JsonNode json = objectMapper.readTree(res.getResponse().getContentAsString());
        return json.get("accessToken").asText();
    }
}

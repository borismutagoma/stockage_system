package com.stockage.demo;

import com.stockage.auth.AuthDtos;
import com.stockage.auth.AuthService;
import com.stockage.drive.DriveDtos;
import com.stockage.drive.DriveService;
import com.stockage.share.ShareDtos;
import com.stockage.share.SharePermission;
import com.stockage.share.ShareService;
import com.stockage.space.SpaceDtos;
import com.stockage.space.SpaceService;
import com.stockage.user.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;
import org.springframework.web.multipart.MultipartFile;

import javax.imageio.ImageIO;
import java.awt.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.UUID;

@Component
public class DemoDataSeeder implements ApplicationRunner {

    private static final Logger log = LoggerFactory.getLogger(DemoDataSeeder.class);

    public static final String DEMO_OWNER_EMAIL = "alex@myspace.demo";
    public static final String DEMO_TEAMMATE_EMAIL = "sam@myspace.demo";
    public static final String DEMO_PASSWORD = "demo1234";

    private final boolean demoEnabled;
    private final UserRepository userRepository;
    private final AuthService authService;
    private final SpaceService spaceService;
    private final DriveService driveService;
    private final ShareService shareService;

    public DemoDataSeeder(
            @Value("${app.demo.enabled:false}") boolean demoEnabled,
            UserRepository userRepository,
            AuthService authService,
            SpaceService spaceService,
            DriveService driveService,
            ShareService shareService
    ) {
        this.demoEnabled = demoEnabled;
        this.userRepository = userRepository;
        this.authService = authService;
        this.spaceService = spaceService;
        this.driveService = driveService;
        this.shareService = shareService;
    }

    @Override
    public void run(ApplicationArguments args) {
        if (!demoEnabled) {
            return;
        }
        if (userRepository.existsByEmailIgnoreCase(DEMO_OWNER_EMAIL)) {
            log.info("Demo data already seeded ({}). Skipping.", DEMO_OWNER_EMAIL);
            return;
        }

        try {
            log.info("Seeding My Space demo accounts, spaces, sample files, and shared folders...");

            // 1. Register demo users
            AuthDtos.AuthResponse alexAuth = authService.register(
                    new AuthDtos.RegisterRequest(DEMO_OWNER_EMAIL, "Alex Rivera", DEMO_PASSWORD)
            );
            UUID alexId = alexAuth.user().id();

            if (!userRepository.existsByEmailIgnoreCase(DEMO_TEAMMATE_EMAIL)) {
                authService.register(
                        new AuthDtos.RegisterRequest(DEMO_TEAMMATE_EMAIL, "Sam Chen", DEMO_PASSWORD)
                );
            }

            // 2. Spaces: Home (default) + Work + School
            List<SpaceDtos.SpaceDto> spaces = spaceService.listSpaces(alexId);
            UUID homeSpaceId = spaces.get(0).id();
            SpaceDtos.SpaceDto workSpace = spaceService.createSpace(
                    alexId, new SpaceDtos.CreateSpaceRequest("Work", "emerald")
            );
            SpaceDtos.SpaceDto schoolSpace = spaceService.createSpace(
                    alexId, new SpaceDtos.CreateSpaceRequest("School", "amber")
            );

            // 3. Home Space sample files & folder
            driveService.createFolder(alexId, new DriveDtos.CreateFolderRequest("Personal Docs", null, homeSpaceId));
            driveService.uploadFiles(
                    alexId,
                    homeSpaceId,
                    null,
                    List.of(
                            inMemoryFile("Welcome-to-My-Space.pdf", "application/pdf", buildSamplePdf(
                                    "Welcome to My Space",
                                    "This is a live sample PDF inside your Home space.",
                                    "Try switching Spaces, importing a whole folder, or sharing a folder with a password!"
                            )),
                            inMemoryFile("My-Space-Preview.png", "image/png", buildSamplePng())
                    ),
                    null
            );

            // 4. Work Space folder + files + Share Link + Direct Invite to Sam
            DriveDtos.FolderDto clientFolder = driveService.createFolder(
                    alexId, new DriveDtos.CreateFolderRequest("Client Proposal", null, workSpace.id())
            );
            String roadmapMd = """
                    # Q4 Launch Roadmap

                    ## Milestones
                    - [x] Multi-user authentication with JWT
                    - [x] Spaces (Home, Work, School)
                    - [x] Protected folder share links (Viewer / Contributor / Editor)
                    - [x] Whole-folder import preserving nested structure
                    - [ ] Cloud object storage adapter (S3 / Cloudflare R2)
                    """;
            String configJson = """
                    {
                      "app": "My Space",
                      "environment": "demo",
                      "features": ["spaces", "protected-sharing", "folder-import", "dark-mode"]
                    }
                    """;
            driveService.uploadFiles(
                    alexId,
                    workSpace.id(),
                    clientFolder.id(),
                    List.of(
                            inMemoryFile("Project-Roadmap.md", "text/markdown", roadmapMd.getBytes(StandardCharsets.UTF_8)),
                            inMemoryFile("workspace-config.json", "application/json", configJson.getBytes(StandardCharsets.UTF_8))
                    ),
                    null
            );

            // Invite Sam directly as Editor
            shareService.inviteMember(
                    alexId,
                    clientFolder.id(),
                    new ShareDtos.InviteMemberRequest(DEMO_TEAMMATE_EMAIL, SharePermission.EDIT)
            );

            // Create a sample password-protected link (password: demo1234)
            ShareDtos.ShareLinkDto demoLink = shareService.createShareLink(
                    alexId,
                    clientFolder.id(),
                    new ShareDtos.CreateShareLinkRequest(
                            SharePermission.VIEW,
                            DEMO_PASSWORD,
                            false,
                            true,
                            720,
                            null,
                            "Demo Protected Link (password: demo1234)"
                    )
            );

            // 5. School Space nested folder import sample
            driveService.uploadFiles(
                    alexId,
                    schoolSpace.id(),
                    null,
                    List.of(
                            inMemoryFile("Linear-Algebra-Notes.pdf", "application/pdf", buildSamplePdf(
                                    "Linear Algebra - Week 1",
                                    "Vectors, Matrices, and Eigenvalues.",
                                    "Stored neatly inside your School space -> Semester 1 -> Math."
                            ))
                    ),
                    List.of("Semester 1/Math/Linear-Algebra-Notes.pdf")
            );

            log.info("Demo seed complete! Login as {} or {} (password: {}). Sample share link token: /share/{}",
                    DEMO_OWNER_EMAIL, DEMO_TEAMMATE_EMAIL, DEMO_PASSWORD, demoLink.token());
        } catch (Exception e) {
            log.warn("Failed to seed demo data: {}", e.getMessage());
        }
    }

    private MultipartFile inMemoryFile(String filename, String contentType, byte[] bytes) {
        return new MultipartFile() {
            @Override public String getName() { return "files"; }
            @Override public String getOriginalFilename() { return filename; }
            @Override public String getContentType() { return contentType; }
            @Override public boolean isEmpty() { return bytes.length == 0; }
            @Override public long getSize() { return bytes.length; }
            @Override public byte[] getBytes() { return bytes; }
            @Override public InputStream getInputStream() { return new ByteArrayInputStream(bytes); }
            @Override public void transferTo(File dest) throws IOException {
                try (OutputStream os = new FileOutputStream(dest)) { os.write(bytes); }
            }
        };
    }

    /**
     * Generates a clean, valid single-page PDF 1.4 document with zero external PDF libraries.
     */
    private byte[] buildSamplePdf(String title, String line1, String line2) {
        String safeTitle = escapePdfText(title);
        String safeL1 = escapePdfText(line1);
        String safeL2 = escapePdfText(line2);

        String stream = "BT\n" +
                "/F1 20 Tf 56 720 Td (" + safeTitle + ") Tj\n" +
                "/F1 12 Tf 0 -32 Td (" + safeL1 + ") Tj\n" +
                "0 -22 Td (" + safeL2 + ") Tj\n" +
                "ET\n";

        StringBuilder pdf = new StringBuilder();
        pdf.append("%PDF-1.4\n");
        int obj1 = pdf.length();
        pdf.append("1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n");
        int obj2 = pdf.length();
        pdf.append("2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n");
        int obj3 = pdf.length();
        pdf.append("3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n");
        int obj4 = pdf.length();
        pdf.append("4 0 obj << /Length ").append(stream.length()).append(" >> stream\n")
                .append(stream).append("endstream endobj\n");
        int obj5 = pdf.length();
        pdf.append("5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n");

        int xrefPos = pdf.length();
        pdf.append("xref\n0 6\n0000000000 65535 f \n");
        pdf.append(String.format("%010d 00000 n \n", obj1));
        pdf.append(String.format("%010d 00000 n \n", obj2));
        pdf.append(String.format("%010d 00000 n \n", obj3));
        pdf.append(String.format("%010d 00000 n \n", obj4));
        pdf.append(String.format("%010d 00000 n \n", obj5));
        pdf.append("trailer << /Size 6 /Root 1 0 R >>\nstartxref\n").append(xrefPos).append("\n%%EOF\n");

        return pdf.toString().getBytes(StandardCharsets.US_ASCII);
    }

    private String escapePdfText(String s) {
        return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)");
    }

    private byte[] buildSamplePng() throws IOException {
        BufferedImage img = new BufferedImage(640, 360, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = img.createGraphics();
        g.setRenderingHint(RenderingHints.KEY_ANTIALIASING, RenderingHints.VALUE_ANTIALIAS_ON);

        GradientPaint bg = new GradientPaint(0, 0, new Color(79, 70, 229), 640, 360, new Color(15, 23, 42));
        g.setPaint(bg);
        g.fillRect(0, 0, 640, 360);

        g.setColor(new Color(255, 255, 255, 28));
        g.fillOval(420, -60, 300, 300);
        g.fillOval(-80, 180, 260, 260);

        g.setColor(Color.WHITE);
        g.setFont(new Font("SansSerif", Font.BOLD, 34));
        g.drawString("My Space", 56, 155);

        g.setColor(new Color(199, 210, 254));
        g.setFont(new Font("SansSerif", Font.PLAIN, 18));
        g.drawString("Personal Cloud Storage • Spaces • Protected Sharing", 56, 198);

        g.dispose();
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        ImageIO.write(img, "png", baos);
        return baos.toByteArray();
    }
}

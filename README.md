<p align="center">
  <img src="frontend/public/logo.png" alt="My Space Logo" width="84" />
</p>

<h1 align="center">My Space</h1>

<p align="center">
  A modern, multi-user personal cloud storage platform with isolated <strong>Spaces</strong>, whole-folder imports, password-protected folder sharing, and rich file previews.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Java-21%2B-orange?style=flat-square" alt="Java 21+" />
  <img src="https://img.shields.io/badge/Spring%20Boot-3.5-6DB33F?style=flat-square" alt="Spring Boot 3.5" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind%20CSS-4-38BDF8?style=flat-square" alt="Tailwind CSS" />
  <img src="https://img.shields.io/badge/License-MIT-slate?style=flat-square" alt="MIT License" />
</p>

---

## Highlights

- **Multi-User Isolation & JWT Auth** — BCrypt password hashing, stateless JWT authentication, per-user storage quotas (5 GB default), and strict ownership checks on every query.
- **Multiple Spaces** — Every account starts with a default **Home** space and can create custom color-coded spaces (*Work*, *School*, *Personal*, etc.) with clean sidebar switching and cross-space moving.
- **Whole-Folder Import** — Click **Import Folder** or drag & drop an entire directory from your computer, choose which **Space** and destination folder to place it in (or create a new space inline), and preserve the full nested folder hierarchy.
- **Protected Folder Sharing Popup** — Generate `/share/<token>` links with granular permissions (**Viewer**, **Contributor**, **Editor**), optional BCrypt-hashed **password protection**, **expiration**, **download toggle**, and **sign-in requirement**—or invite another My Space user directly by email into their **Shared with me** tab.
- **Rich File Previews & Visuals** — Dedicated PDF cards and inline PDF viewer, live image thumbnails, code/text/audio/video previews, date range & file-type filters, Starred files, and soft-delete Trash with restore & quota reclamation.
- **Light & Dark Mode** — Minimalist theme switcher on the login screen and inside the logged-in Settings menu (`Light`, `Dark`, or `System`).

---

## Live Interactive Demo (No Install Required!)

Try **My Space** directly in your browser—no downloads, no setup, and \$0 server cost:

> **Live Demo URL:** `https://<borismutagoma>.github.io/<stockage_system>/`

The hosted GitHub Pages demo runs in **Interactive Browser Sandbox Mode** (backed by your browser's `IndexedDB` + `localStorage`), so visitors can immediately:
- Sign in with one click as **Alex (Owner)** or **Sam (Teammate)** (or register a new account)
- Switch between **Home**, **Work**, and **School** spaces & create custom Spaces
- Upload real files and **import whole folders** from their computer
- Preview PDFs, images, Markdown, JSON, audio, and video inline
- Create and test **password-protected share links** (`#/share/...`) and switch accounts to test **Shared with me**
- Reset all demo data anytime with one click

### Deploying Your Own Live Demo on GitHub Pages
1. Push this repository to GitHub.
2. Go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.
3. The included [deploy-pages.yml](.github/workflows/deploy-pages.yml) workflow automatically builds and deploys the interactive demo on every push!

---

## Run Full Stack Locally (Java Backend + React Frontend)

### Option 1 — Docker Compose *(Zero Java/Node install required)*

```bash
git clone https://github.com/<your-username>/stockage_system.git
cd stockage_system
docker compose up --build
```

Open **http://localhost:5173** and click either one-click **Demo Mode** account button on the login screen!

---

### Option 2 — One-Command Script *(Requires Java 21+ & Node.js 20+)*

**Windows (PowerShell):**
```powershell
.\start-demo.ps1
```

**macOS / Linux:**
```bash
chmod +x start-demo.sh
./start-demo.sh
```

This installs frontend dependencies (if needed), starts the Spring Boot backend in **Demo Mode** on `:8080`, starts the Vite frontend on `:5173`, and pre-seeds sample data automatically.

---

### Option 3 — Manual Startup

**Terminal 1 — Java Backend (`:8080`):**
```bash
cd backend
# Run with pre-seeded demo data:
./mvnw spring-boot:run -Dspring-boot.run.profiles=demo
# (On Windows use .\mvnw.cmd spring-boot:run "-Dspring-boot.run.profiles=demo")
```

**Terminal 2 — React Frontend (`:5173`):**
```bash
cd frontend
npm install
npm run dev
```

---

## Demo Accounts (When Demo Mode Is Enabled)

Demo Mode (`APP_DEMO_ENABLED=true` or `-Dspring-boot.run.profiles=demo`) automatically seeds two users, three Spaces (**Home**, **Work**, **School**), sample PDF/PNG/Markdown/JSON files, a pre-configured password-protected share link, and a direct team share:

| Role | Email | Password | What to Try |
| :--- | :--- | :--- | :--- |
| **Owner** | `alex@myspace.demo` | `demo1234` | Switch between **Home**, **Work**, and **School**; open **Share Folder** on *Client Proposal*; import a local folder |
| **Teammate** | `sam@myspace.demo` | `demo1234` | Open **Shared with me** to collaborate on Alex's *Client Proposal* folder; verify multi-user isolation |

> You can also click **Sign up** to create your own fresh account at any time.

---

## Architecture

```mermaid
flowchart LR
    subgraph Frontend ["React 19 + TypeScript + Tailwind"]
        Auth["Auth & One-Click Demo"]
        Spaces["Spaces & Drive UI"]
        ShareModal["Protected Share Popup"]
        ShareView["/share/:token Portal"]
    end

    subgraph Backend ["Java 21 + Spring Boot 3.5"]
        Sec["Spring Security (JWT + Share Token)"]
        Controllers["REST Controllers"]
        Services["SpaceService / DriveService / ShareService"]
        Storage["StorageService Interface"]
    end

    subgraph Data ["Persistence"]
        DB[("H2 (Local) / PostgreSQL (Prod)")]
        Blobs["Local Disk (storage/userId/YYYY/MM/uuid) / S3-ready"]
    end

    Auth --> Sec
    Spaces --> Sec
    ShareModal --> Sec
    ShareView --> Sec
    Sec --> Controllers --> Services
    Services --> DB
    Services --> Storage --> Blobs
```

### Production / Cloud Readiness
- **PostgreSQL**: Switch from embedded H2 to PostgreSQL with `--spring.profiles.active=postgres` and environment variables from [.env.example](.env.example).
- **Object Storage**: All file bytes stream through the `StorageService` interface (`store`, `loadAsResource`, `delete`), making it straightforward to add an AWS S3, Cloudflare R2, or MinIO implementation without changing controllers or frontend code.
- **Security**: Always set a strong `APP_JWT_SECRET` and `APP_DEMO_ENABLED=false` before deploying publicly.

---

## Running Tests

```bash
# Backend integration tests (auth, isolation, protected shares, folder import, multi-space)
cd backend
./mvnw test

# Frontend type-check & production bundle
cd frontend
npm run build
```

## License

MIT — see [LICENSE](LICENSE).

# SkillSwap — Students Skill Exchange Platform

> **"Learn Your Way. Understand Every Concept. Test Your Knowledge. Grow Your Skills."**

SkillSwap is a full-stack academic skill-exchange platform built on **Supabase PostgreSQL + Storage**, a standalone **Node.js + Express** REST API, and a responsive **HTML5 / CSS3 / Vanilla ES6+** frontend. Every Concept unifies a **Video Lesson**, a **Written Explanation** (Markdown + code snippets + downloadable PDF notes), and a **Mastery Quiz** under a single `concepts` record and unified `learning_progress` tracker.

---

## Directory Structure

```text
SkillSwapExchange/
├── database/
│   ├── schema.sql          # 21 normalized PostgreSQL tables, ENUMs, FKs, and GIN/composite indexes
│   └── seed.sql            # Default categories, skills, demo accounts, and 2 complete Concepts
├── backend/
│   ├── .env.example        # Environment variable template
│   ├── package.json        # Node.js ES Modules + Express + pg + @supabase/supabase-js + pdfkit
│   ├── server.js           # Express app entry point
│   ├── config/             # db.js, supabase.js, mailer.js
│   ├── middleware/         # authMiddleware.js, uploadMiddleware.js, errorMiddleware.js
│   ├── services/           # storageService.js, graderService.js, certPdfService.js
│   ├── controllers/        # auth, teacher, concept, quiz, progress, interaction, admin
│   └── routes/             # REST API route definitions
└── frontend/
    ├── index.html          # Landing page
    ├── auth.html           # Login, Student Register, Email Verification, Password Reset
    ├── explore.html        # Full-Text Search, Filters, and Certificate Code Verification
    ├── concept.html        # Flagship Unified Workspace (Video | Written | Combined | Quiz)
    ├── quiz.html           # Timed Quiz Runner (5 question types) & Instant Results
    ├── dashboards/
    │   ├── student.html    # Progress, Streaks, Chart.js Analytics, Badges, PDF Certificates
    │   ├── teacher.html    # Teacher Verification Application & Content Studio
    │   └── admin.html      # Certificate Verification Queue, Moderation, Users, Reports
    ├── css/                # tokens.css, main.css, workspace.css
    └── js/                 # config.js, api.js, auth.js, conceptPlayer.js, quizEngine.js, dashboards/
```

---

## Step 1: Supabase Database & Storage Setup

1. Create a new project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** → **New Query**, paste the contents of `database/schema.sql`, and click **Run** to create all 21 tables, ENUMs, and indexes.
3. Open another query, paste `database/seed.sql`, and click **Run** to insert default categories, skills, demo accounts, and 2 complete sample concepts (each with a video, written explanation, and 5-question quiz).
4. Open **Storage** in the Supabase Dashboard and create these **4 buckets**:

| Bucket Name | Visibility | Max File Size | Allowed MIME Types |
| --- | --- | --- | --- |
| `avatars` | **Public** | 2 MB | `image/jpeg`, `image/png`, `image/webp` |
| `lesson-videos` | **Public** | 250 MB | `video/mp4`, `video/webm`, `text/vtt` |
| `lesson-notes` | **Public** | 15 MB | `application/pdf`, `image/png`, `image/jpeg` |
| `teacher-certificates` | **Private** | 10 MB | `application/pdf`, `image/png`, `image/jpeg` |

---

## Step 2: Backend Setup (`/backend`)

1. Copy `backend/.env.example` to `backend/.env` and fill in your Supabase credentials:
   - `DATABASE_URL`: Supabase **Project Settings → Database → Connection String** (URI).
   - `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`: Supabase **Project Settings → API**.
   - `JWT_SECRET`: A strong random string (64+ characters).
   - `FRONTEND_URL`: `http://127.0.0.1:5500` (or your VS Code Live Server origin).
   - *(Optional)* `SMTP_*`: If left blank, email verification and password reset links are printed to the backend console.
2. Install dependencies and start the API server in VS Code terminal:

```bash
cd backend
npm install
npm run dev
```

The API will listen on `http://localhost:5000` (`GET /api/health` returns `{ status: "ok" }`).

---

## Step 3: Frontend Setup (`/frontend`)

1. Open the repository in VS Code.
2. Install/use the **Live Server** extension (`ritwickdey.LiveServer`).
3. Right-click `frontend/index.html` → **Open with Live Server** (typically `http://127.0.0.1:5500/frontend/index.html`).
   - Note: If you serve `/frontend` as the root folder, URLs like `http://127.0.0.1:5500/index.html` match `FRONTEND_URL` in `backend/.env`.
   - Ensure `frontend/js/config.js` points to `http://localhost:5000/api`.

---

## Step 4: End-to-End Verification Checklist

### Seeded Demo Accounts
- **Admin:** `admin@skillswap.edu` / `Admin@123`
- **Verified Teacher:** `teacher@skillswap.edu` / `Teacher@123`
- **Student:** `student@skillswap.edu` / `Student@123`

### Full Workflow Test
1. **Register:** Go to `auth.html` → **Student Register**, create a new student account.
2. **Apply as Teacher:** Go to `dashboards/teacher.html` → **Teacher Verification**, fill out qualifications and upload a PDF/PNG/JPG certificate (stored in private `teacher-certificates` bucket).
3. **Admin Approves:** Log in as `admin@skillswap.edu` → `dashboards/admin.html` → **Teacher Verification Queue**, click **Preview Certificate** (opens 5-minute signed URL in modal), and click **Approve**.
4. **Publish Unified Concept:** Log back in as the approved teacher → `dashboards/teacher.html` → **Content Studio**, create a Concept, attach a Video, Written Explanation (Markdown), and 5-question Quiz. Admin publishes it from **Content Moderation** (or test with the 2 seeded published concepts).
5. **Switch Video / Written / Combined:** Open `concept.html?slug=breadth-first-search-bfs`, switch between **Watch Video**, **Read Explanation**, and **Combined View**, and observe unified progress syncing.
6. **Take Quiz & Earn Badge/Certificate:** Click **Take Quiz**, submit answers, view instant auto-graded results with explanations, earn badges (`Quiz Explorer` / `Perfectionist`), and claim + download the PDF **Course-Completion Certificate** from `dashboards/student.html` once all concepts in a skill track are completed.

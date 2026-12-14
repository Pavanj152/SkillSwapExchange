-- SkillSwap: Students Skill Exchange Platform
-- Complete PostgreSQL Schema for Supabase (21 Normalized Tables)

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. ENUM TYPES
DO $$ BEGIN
  CREATE TYPE user_role AS ENUM ('student', 'teacher', 'admin');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE account_status AS ENUM ('active', 'suspended', 'banned');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE application_status AS ENUM ('pending', 'approved', 'rejected', 'resubmission_requested');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE certificate_type AS ENUM ('teacher_qualification', 'course_completion');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE cert_verification_status AS ENUM ('pending', 'verified', 'invalid');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE difficulty_level AS ENUM ('Beginner', 'Intermediate', 'Advanced');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE content_approval_status AS ENUM ('draft', 'pending_review', 'published', 'rejected');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE question_type AS ENUM ('mcq', 'true_false', 'fill_blank', 'matching', 'short_answer');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE learning_format AS ENUM ('video', 'written', 'combined');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE concept_progress_status AS ENUM ('not_started', 'in_progress', 'completed');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE comment_type AS ENUM ('comment', 'question');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE notification_type AS ENUM ('reply', 'new_lesson', 'quiz_result', 'teacher_verification', 'message', 'achievement');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE admin_action_type AS ENUM ('verify_teacher', 'reject_teacher', 'moderate_concept', 'ban_user', 'content_report', 'resolve_report');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 2. USERS & CATALOG CORE (Tables 1-4)
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  role user_role NOT NULL DEFAULT 'student',
  is_verified_teacher BOOLEAN NOT NULL DEFAULT FALSE,
  is_email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  email_verify_token TEXT,
  email_verify_expires TIMESTAMPTZ,
  reset_password_token TEXT,
  reset_password_expires TIMESTAMPTZ,
  college_name VARCHAR(200),
  department VARCHAR(120),
  year_of_study SMALLINT CHECK (year_of_study BETWEEN 1 AND 6),
  profile_picture_url TEXT,
  bio TEXT,
  streak_count INT NOT NULL DEFAULT 0,
  last_active_date DATE,
  account_status account_status NOT NULL DEFAULT 'active',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name VARCHAR(100) UNIQUE NOT NULL,
  slug VARCHAR(120) UNIQUE NOT NULL,
  description TEXT,
  icon VARCHAR(100),
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE skills (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  name VARCHAR(120) NOT NULL,
  slug VARCHAR(140) UNIQUE NOT NULL,
  description TEXT,
  thumbnail_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE user_skill_interests (
  user_id UUID REFERENCES users(id) ON DELETE CASCADE,
  skill_id UUID REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, skill_id)
);

-- 3. TEACHER VERIFICATION & CERTIFICATES (Tables 5-7)
CREATE TABLE teacher_applications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  contact_phone VARCHAR(20) NOT NULL,
  qualifications TEXT NOT NULL,
  experience_years SMALLINT NOT NULL DEFAULT 0,
  description TEXT NOT NULL,
  status application_status NOT NULL DEFAULT 'pending',
  admin_feedback TEXT,
  reviewed_by UUID REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE teacher_application_skills (
  application_id UUID REFERENCES teacher_applications(id) ON DELETE CASCADE,
  skill_id UUID REFERENCES skills(id) ON DELETE CASCADE,
  PRIMARY KEY (application_id, skill_id)
);

CREATE TABLE certificates (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  application_id UUID REFERENCES teacher_applications(id) ON DELETE SET NULL,
  skill_id UUID REFERENCES skills(id) ON DELETE SET NULL,
  certificate_type certificate_type NOT NULL,
  title VARCHAR(200) NOT NULL,
  issuing_authority VARCHAR(200) NOT NULL,
  storage_path TEXT NOT NULL,
  file_mime_type VARCHAR(100),
  verification_code VARCHAR(64) UNIQUE,
  verification_status cert_verification_status NOT NULL DEFAULT 'pending',
  issued_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. UNIFIED CONCEPTS: VIDEO + WRITTEN EXPLANATION (Tables 8-10)
CREATE TABLE concepts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  skill_id UUID NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  teacher_id UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  title VARCHAR(200) NOT NULL,
  slug VARCHAR(220) UNIQUE NOT NULL,
  summary TEXT,
  difficulty difficulty_level NOT NULL DEFAULT 'Beginner',
  order_index INT NOT NULL DEFAULT 0,
  tags TEXT[] DEFAULT '{}',
  approval_status content_approval_status NOT NULL DEFAULT 'draft',
  average_rating NUMERIC(3,2) NOT NULL DEFAULT 0.00,
  ratings_count INT NOT NULL DEFAULT 0,
  views_count INT NOT NULL DEFAULT 0,
  search_vector TSVECTOR GENERATED ALWAYS AS (
    to_tsvector('english', coalesce(title, '') || ' ' || coalesce(summary, ''))
  ) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE videos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_id UUID UNIQUE NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES users(id),
  title VARCHAR(200) NOT NULL,
  description TEXT,
  video_url TEXT NOT NULL,
  thumbnail_url TEXT,
  duration_seconds INT NOT NULL DEFAULT 0,
  captions JSONB NOT NULL DEFAULT '[]',
  file_size_bytes BIGINT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE written_explanations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_id UUID UNIQUE NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES users(id),
  title VARCHAR(200) NOT NULL,
  content_markdown TEXT NOT NULL,
  diagrams JSONB NOT NULL DEFAULT '[]',
  code_snippets JSONB NOT NULL DEFAULT '[]',
  downloadable_notes JSONB NOT NULL DEFAULT '[]',
  estimated_read_minutes SMALLINT NOT NULL DEFAULT 5,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. QUIZZES & ASSESSMENTS (Tables 11-13)
CREATE TABLE quizzes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_id UUID UNIQUE NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  teacher_id UUID NOT NULL REFERENCES users(id),
  title VARCHAR(200) NOT NULL,
  instructions TEXT,
  time_limit_minutes SMALLINT NOT NULL DEFAULT 0,
  total_marks INT NOT NULL DEFAULT 0,
  passing_percentage SMALLINT NOT NULL DEFAULT 60,
  allow_retakes BOOLEAN NOT NULL DEFAULT TRUE,
  max_attempts SMALLINT NOT NULL DEFAULT 0,
  is_published BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE questions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  question_type question_type NOT NULL,
  prompt TEXT NOT NULL,
  options JSONB NOT NULL DEFAULT '[]',
  correct_answer JSONB NOT NULL,
  explanation TEXT,
  marks SMALLINT NOT NULL DEFAULT 1,
  order_index SMALLINT NOT NULL DEFAULT 0
);

CREATE TABLE quiz_attempts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  quiz_id UUID NOT NULL REFERENCES quizzes(id) ON DELETE CASCADE,
  concept_id UUID NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  attempt_number SMALLINT NOT NULL,
  answers JSONB NOT NULL,
  score_obtained NUMERIC(6,2) NOT NULL DEFAULT 0,
  total_marks INT NOT NULL,
  percentage NUMERIC(5,2) NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  time_taken_seconds INT NOT NULL DEFAULT 0,
  submitted_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. PROGRESS, BOOKMARKS & ACHIEVEMENTS (Tables 14-16)
CREATE TABLE learning_progress (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  concept_id UUID NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  skill_id UUID NOT NULL REFERENCES skills(id) ON DELETE CASCADE,
  preferred_format learning_format NOT NULL DEFAULT 'video',
  video_watched_seconds INT NOT NULL DEFAULT 0,
  video_progress_percent SMALLINT NOT NULL DEFAULT 0,
  video_completed BOOLEAN NOT NULL DEFAULT FALSE,
  written_scroll_percent SMALLINT NOT NULL DEFAULT 0,
  written_completed BOOLEAN NOT NULL DEFAULT FALSE,
  quiz_passed BOOLEAN NOT NULL DEFAULT FALSE,
  best_quiz_score_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  concept_status concept_progress_status NOT NULL DEFAULT 'not_started',
  last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, concept_id)
);

CREATE TABLE bookmarks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  concept_id UUID NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  saved_format learning_format NOT NULL DEFAULT 'written',
  personal_note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (student_id, concept_id)
);

CREATE TABLE achievements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  badge_code VARCHAR(60) NOT NULL,
  title VARCHAR(120) NOT NULL,
  description TEXT,
  icon_url TEXT,
  earned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, badge_code)
);

-- 7. INTERACTION, MESSAGING & ADMIN GOVERNANCE (Tables 17-21)
CREATE TABLE comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_id UUID NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  parent_comment_id UUID REFERENCES comments(id) ON DELETE CASCADE,
  type comment_type NOT NULL DEFAULT 'comment',
  body TEXT NOT NULL,
  is_resolved BOOLEAN NOT NULL DEFAULT FALSE,
  is_reported BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  concept_id UUID NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
  student_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  rating SMALLINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  review_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (concept_id, student_id)
);

CREATE TABLE messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_key VARCHAR(80) NOT NULL,
  sender_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  receiver_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  concept_id UUID REFERENCES concepts(id) ON DELETE SET NULL,
  content TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type notification_type NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  link_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE admin_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID REFERENCES users(id) ON DELETE SET NULL,
  reporter_id UUID REFERENCES users(id) ON DELETE SET NULL,
  action_type admin_action_type NOT NULL,
  target_table VARCHAR(60) NOT NULL,
  target_id UUID NOT NULL,
  reason TEXT,
  status VARCHAR(20) NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. PERFORMANCE INDEXES
CREATE INDEX idx_concepts_search ON concepts USING GIN (search_vector);
CREATE INDEX idx_concepts_tags ON concepts USING GIN (tags);
CREATE INDEX idx_concepts_status_cat_skill ON concepts (approval_status, category_id, skill_id);
CREATE INDEX idx_progress_recent ON learning_progress (student_id, last_accessed_at DESC);
CREATE INDEX idx_messages_convo ON messages (conversation_key, created_at ASC);
CREATE INDEX idx_notifications_unread ON notifications (user_id, is_read, created_at DESC);
CREATE INDEX idx_comments_concept ON comments (concept_id, created_at DESC);

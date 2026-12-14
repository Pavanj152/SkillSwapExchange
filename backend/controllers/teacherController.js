import { query, withTransaction } from '../config/db.js';
import { BUCKETS } from '../config/supabase.js';
import { createSignedUrl, uploadToBucket } from '../services/storageService.js';
import { AppError } from '../middleware/errorMiddleware.js';

export async function applyAsTeacher(req, res, next) {
  try {
    const {
      contact_phone,
      qualifications,
      experience_years,
      description,
      certificate_title,
      issuing_authority,
      skill_ids
    } = req.body;

    if (!contact_phone || !qualifications || !description) {
      throw new AppError('Contact phone, qualifications, and description are required.', 400);
    }
    if (!req.file) {
      throw new AppError('Please upload a qualification certificate (PDF, PNG, or JPG).', 400);
    }

    let parsedSkills = [];
    if (typeof skill_ids === 'string') {
      try {
        parsedSkills = JSON.parse(skill_ids);
      } catch {
        parsedSkills = skill_ids.split(',').map((s) => s.trim()).filter(Boolean);
      }
    } else if (Array.isArray(skill_ids)) {
      parsedSkills = skill_ids;
    }

    // Upload certificate to PRIVATE teacher-certificates bucket
    const uploaded = await uploadToBucket({
      bucket: BUCKETS.TEACHER_CERTIFICATES,
      folder: req.user.id,
      file: req.file,
      isPublic: false
    });

    const application = await withTransaction(async (client) => {
      const appRes = await client.query(
        `INSERT INTO teacher_applications (
          user_id, contact_phone, qualifications, experience_years, description, status
        ) VALUES ($1, $2, $3, $4, $5, 'pending')
        RETURNING *`,
        [
          req.user.id,
          contact_phone.trim(),
          qualifications.trim(),
          Number(experience_years) || 0,
          description.trim()
        ]
      );
      const createdApp = appRes.rows[0];

      for (const skillId of parsedSkills) {
        await client.query(
          `INSERT INTO teacher_application_skills (application_id, skill_id)
           VALUES ($1, $2) ON CONFLICT DO NOTHING`,
          [createdApp.id, skillId]
        );
      }

      await client.query(
        `INSERT INTO certificates (
          user_id, application_id, certificate_type, title, issuing_authority,
          storage_path, file_mime_type, verification_status
        ) VALUES ($1, $2, 'teacher_qualification', $3, $4, $5, $6, 'pending')`,
        [
          req.user.id,
          createdApp.id,
          certificate_title?.trim() || 'Teaching Qualification Certificate',
          issuing_authority?.trim() || 'Academic / Professional Body',
          uploaded.storagePath,
          uploaded.mimeType
        ]
      );

      return createdApp;
    });

    res.status(201).json({
      message: 'Teacher application submitted! An admin will review your certificate shortly.',
      application
    });
  } catch (err) {
    next(err);
  }
}

export async function getApplicationStatus(req, res, next) {
  try {
    const { rows } = await query(
      `SELECT ta.*,
              COALESCE(
                (SELECT json_agg(json_build_object('id', s.id, 'name', s.name))
                 FROM teacher_application_skills tas
                 JOIN skills s ON s.id = tas.skill_id
                 WHERE tas.application_id = ta.id), '[]'::json
              ) AS skills,
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'id', c.id, 'title', c.title, 'issuing_authority', c.issuing_authority,
                  'file_mime_type', c.file_mime_type, 'verification_status', c.verification_status,
                  'issued_at', c.issued_at
                ))
                 FROM certificates c WHERE c.application_id = ta.id), '[]'::json
              ) AS certificates
       FROM teacher_applications ta
       WHERE ta.user_id = $1
       ORDER BY ta.created_at DESC`,
      [req.user.id]
    );

    res.json({ applications: rows });
  } catch (err) {
    next(err);
  }
}

export async function getOwnCertificateSignedUrl(req, res, next) {
  try {
    const { id } = req.params;
    const { rows } = await query(
      `SELECT id, user_id, storage_path, file_mime_type
       FROM certificates
       WHERE id = $1 AND certificate_type = 'teacher_qualification'`,
      [id]
    );

    const cert = rows[0];
    if (!cert) throw new AppError('Certificate not found.', 404);
    if (cert.user_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError('Unauthorized to view this certificate.', 403);
    }

    const signedUrl = await createSignedUrl(BUCKETS.TEACHER_CERTIFICATES, cert.storage_path, 300);
    res.json({ signedUrl, expiresInSeconds: 300, mimeType: cert.file_mime_type });
  } catch (err) {
    next(err);
  }
}

export async function getTeacherAnalytics(req, res, next) {
  try {
    const teacherId = req.user.id;

    const conceptsRes = await query(
      `SELECT c.id, c.title, c.slug, c.difficulty, c.approval_status, c.views_count,
              c.average_rating, c.ratings_count, c.created_at,
              s.name AS skill_name, cat.name AS category_name,
              (SELECT COUNT(*) FROM learning_progress lp WHERE lp.concept_id = c.id) AS learners_count,
              (SELECT COUNT(*) FROM learning_progress lp WHERE lp.concept_id = c.id AND lp.concept_status = 'completed') AS completions_count,
              (SELECT ROUND(AVG(qa.percentage), 1) FROM quiz_attempts qa WHERE qa.concept_id = c.id) AS avg_quiz_score,
              EXISTS(SELECT 1 FROM videos v WHERE v.concept_id = c.id) AS has_video,
              EXISTS(SELECT 1 FROM written_explanations we WHERE we.concept_id = c.id) AS has_written,
              EXISTS(SELECT 1 FROM quizzes q WHERE q.concept_id = c.id) AS has_quiz
       FROM concepts c
       JOIN skills s ON s.id = c.skill_id
       JOIN categories cat ON cat.id = c.category_id
       WHERE c.teacher_id = $1
       ORDER BY c.created_at DESC`,
      [teacherId]
    );

    const feedbackRes = await query(
      `SELECT r.rating, r.review_text, r.created_at, u.full_name AS student_name, c.title AS concept_title
       FROM reviews r
       JOIN concepts c ON c.id = r.concept_id
       JOIN users u ON u.id = r.student_id
       WHERE c.teacher_id = $1
       ORDER BY r.created_at DESC
       LIMIT 15`,
      [teacherId]
    );

    const studentAnalyticsRes = await query(
      `SELECT u.id AS student_id, u.full_name AS student_name, u.email AS student_email,
              u.college_name, u.department,
              c.id AS concept_id, c.title AS concept_title,
              lp.preferred_format, lp.video_progress_percent, lp.written_completed,
              lp.quiz_passed, lp.best_quiz_score_percent, lp.concept_status, lp.last_accessed_at
       FROM learning_progress lp
       JOIN concepts c ON c.id = lp.concept_id
       JOIN users u ON u.id = lp.student_id
       WHERE c.teacher_id = $1
       ORDER BY lp.last_accessed_at DESC
       LIMIT 50`,
      [teacherId]
    );

    const totals = conceptsRes.rows.reduce(
      (acc, row) => {
        acc.totalConcepts += 1;
        acc.totalViews += Number(row.views_count) || 0;
        acc.totalLearners += Number(row.learners_count) || 0;
        acc.totalCompletions += Number(row.completions_count) || 0;
        return acc;
      },
      { totalConcepts: 0, totalViews: 0, totalLearners: 0, totalCompletions: 0 }
    );

    res.json({
      totals,
      concepts: conceptsRes.rows,
      recentFeedback: feedbackRes.rows,
      studentAnalytics: studentAnalyticsRes.rows
    });
  } catch (err) {
    next(err);
  }
}

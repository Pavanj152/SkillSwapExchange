import { query, withTransaction } from '../config/db.js';
import { BUCKETS } from '../config/supabase.js';
import { createSignedUrl } from '../services/storageService.js';
import { AppError } from '../middleware/errorMiddleware.js';

export async function getPlatformStats(_req, res, next) {
  try {
    const [usersRes, conceptsRes, pendingAppsRes, pendingConceptsRes, reportsRes, attemptsRes] = await Promise.all([
      query(`SELECT COUNT(*) AS total,
                    COUNT(*) FILTER (WHERE role = 'teacher' AND is_verified_teacher) AS verified_teachers
             FROM users`),
      query(`SELECT COUNT(*) AS total,
                    COUNT(*) FILTER (WHERE approval_status = 'published') AS published
             FROM concepts`),
      query(`SELECT COUNT(*) AS total FROM teacher_applications WHERE status = 'pending'`),
      query(`SELECT COUNT(*) AS total FROM concepts WHERE approval_status = 'pending_review'`),
      query(`SELECT COUNT(*) AS total FROM admin_logs WHERE action_type = 'content_report' AND status = 'open'`),
      query(`SELECT COUNT(*) AS total FROM quiz_attempts`)
    ]);

    res.json({
      stats: {
        totalUsers: Number(usersRes.rows[0].total),
        verifiedTeachers: Number(usersRes.rows[0].verified_teachers),
        totalConcepts: Number(conceptsRes.rows[0].total),
        publishedConcepts: Number(conceptsRes.rows[0].published),
        pendingApplications: Number(pendingAppsRes.rows[0].total),
        pendingConcepts: Number(pendingConceptsRes.rows[0].total),
        openReports: Number(reportsRes.rows[0].total),
        totalQuizAttempts: Number(attemptsRes.rows[0].total)
      }
    });
  } catch (err) {
    next(err);
  }
}

export async function listTeacherApplications(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT ta.*, u.full_name, u.email, u.college_name, u.department,
              COALESCE(
                (SELECT json_agg(json_build_object('id', s.id, 'name', s.name))
                 FROM teacher_application_skills tas
                 JOIN skills s ON s.id = tas.skill_id
                 WHERE tas.application_id = ta.id), '[]'::json
              ) AS skills,
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'id', c.id, 'title', c.title, 'issuing_authority', c.issuing_authority,
                  'file_mime_type', c.file_mime_type, 'verification_status', c.verification_status
                ))
                 FROM certificates c WHERE c.application_id = ta.id), '[]'::json
              ) AS certificates
       FROM teacher_applications ta
       JOIN users u ON u.id = ta.user_id
       ORDER BY
         CASE ta.status WHEN 'pending' THEN 0 WHEN 'resubmission_requested' THEN 1 ELSE 2 END,
         ta.created_at DESC`
    );
    res.json({ applications: rows });
  } catch (err) {
    next(err);
  }
}

export async function reviewTeacherApplication(req, res, next) {
  try {
    const { id } = req.params;
    const { status, admin_feedback = '' } = req.body;

    if (!['approved', 'rejected', 'resubmission_requested'].includes(status)) {
      throw new AppError('Invalid status. Use approved, rejected, or resubmission_requested.', 400);
    }

    const updatedApp = await withTransaction(async (client) => {
      const appRes = await client.query(
        `UPDATE teacher_applications
         SET status = $1, admin_feedback = $2, reviewed_by = $3, reviewed_at = NOW(), updated_at = NOW()
         WHERE id = $4
         RETURNING *`,
        [status, admin_feedback, req.user.id, id]
      );
      const app = appRes.rows[0];
      if (!app) throw new AppError('Application not found.', 404);

      if (status === 'approved') {
        await client.query(
          `UPDATE users SET role = 'teacher', is_verified_teacher = TRUE, updated_at = NOW() WHERE id = $1`,
          [app.user_id]
        );
        await client.query(
          `UPDATE certificates SET verification_status = 'verified' WHERE application_id = $1`,
          [app.id]
        );
      } else if (status === 'rejected') {
        await client.query(
          `UPDATE certificates SET verification_status = 'invalid' WHERE application_id = $1`,
          [app.id]
        );
      }

      const notifMsg = status === 'approved'
        ? 'Your teacher application has been approved! You can now publish concepts in the Teacher Studio.'
        : `Your teacher application status is now: ${status}. ${admin_feedback ? `Feedback: ${admin_feedback}` : ''}`;

      await client.query(
        `INSERT INTO notifications (user_id, type, title, message, link_url)
         VALUES ($1, 'teacher_verification', 'Teacher Verification Update', $2, '/dashboards/teacher.html')`,
        [app.user_id, notifMsg]
      );

      await client.query(
        `INSERT INTO admin_logs (admin_id, action_type, target_table, target_id, reason, status)
         VALUES ($1, $2, 'teacher_applications', $3, $4, 'resolved')`,
        [
          req.user.id,
          status === 'approved' ? 'verify_teacher' : 'reject_teacher',
          app.id,
          admin_feedback || status
        ]
      );

      return app;
    });

    res.json({ message: `Application marked as ${status}.`, application: updatedApp });
  } catch (err) {
    next(err);
  }
}

export async function getCertificateSignedUrlAdmin(req, res, next) {
  try {
    const { id } = req.params;
    const { rows } = await query(
      `SELECT id, storage_path, file_mime_type, title
       FROM certificates
       WHERE id = $1 AND certificate_type = 'teacher_qualification'`,
      [id]
    );
    const cert = rows[0];
    if (!cert) throw new AppError('Certificate not found.', 404);

    const signedUrl = await createSignedUrl(BUCKETS.TEACHER_CERTIFICATES, cert.storage_path, 300);
    res.json({ signedUrl, expiresInSeconds: 300, mimeType: cert.file_mime_type, title: cert.title });
  } catch (err) {
    next(err);
  }
}

export async function listAllConceptsAdmin(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT c.id, c.title, c.slug, c.difficulty, c.approval_status, c.created_at,
              u.full_name AS teacher_name, s.name AS skill_name, cat.name AS category_name
       FROM concepts c
       JOIN users u ON u.id = c.teacher_id
       JOIN skills s ON s.id = c.skill_id
       JOIN categories cat ON cat.id = c.category_id
       ORDER BY
         CASE c.approval_status WHEN 'pending_review' THEN 0 WHEN 'draft' THEN 1 ELSE 2 END,
         c.created_at DESC`
    );
    res.json({ concepts: rows });
  } catch (err) {
    next(err);
  }
}

export async function moderateConcept(req, res, next) {
  try {
    const { id } = req.params;
    const { approval_status, reason = '' } = req.body;
    if (!['published', 'rejected', 'draft'].includes(approval_status)) {
      throw new AppError('Invalid approval_status.', 400);
    }

    const { rows } = await query(
      `UPDATE concepts SET approval_status = $1, updated_at = NOW() WHERE id = $2 RETURNING *`,
      [approval_status, id]
    );
    if (!rows[0]) throw new AppError('Concept not found.', 404);

    await query(
      `INSERT INTO notifications (user_id, type, title, message, link_url)
       VALUES ($1, 'new_lesson', $2, $3, $4)`,
      [
        rows[0].teacher_id,
        `Concept ${approval_status}: ${rows[0].title}`,
        reason || `Your concept "${rows[0].title}" status was updated to ${approval_status}.`,
        `/concept.html?slug=${rows[0].slug}`
      ]
    );

    await query(
      `INSERT INTO admin_logs (admin_id, action_type, target_table, target_id, reason, status)
       VALUES ($1, 'moderate_concept', 'concepts', $2, $3, 'resolved')`,
      [req.user.id, id, reason || approval_status]
    );

    res.json({ message: `Concept ${approval_status}.`, concept: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function listUsers(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT id, full_name, email, role, is_verified_teacher, is_email_verified,
              college_name, department, account_status, created_at
       FROM users
       ORDER BY created_at DESC`
    );
    res.json({ users: rows });
  } catch (err) {
    next(err);
  }
}

export async function updateUserAdmin(req, res, next) {
  try {
    const { id } = req.params;
    const { role, account_status, is_verified_teacher } = req.body;

    const { rows } = await query(
      `UPDATE users
       SET role = COALESCE($1, role),
           account_status = COALESCE($2, account_status),
           is_verified_teacher = COALESCE($3, is_verified_teacher),
           updated_at = NOW()
       WHERE id = $4
       RETURNING id, full_name, email, role, is_verified_teacher, account_status`,
      [role || null, account_status || null, is_verified_teacher ?? null, id]
    );
    if (!rows[0]) throw new AppError('User not found.', 404);

    if (account_status === 'banned' || account_status === 'suspended') {
      await query(
        `INSERT INTO admin_logs (admin_id, action_type, target_table, target_id, reason, status)
         VALUES ($1, 'ban_user', 'users', $2, $3, 'resolved')`,
        [req.user.id, id, `Account status set to ${account_status}`]
      );
    }

    res.json({ message: 'User updated.', user: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function createCategory(req, res, next) {
  try {
    const { name, description = '', icon = 'book' } = req.body;
    if (!name) throw new AppError('Category name is required.', 400);
    const slug = name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');

    const { rows } = await query(
      `INSERT INTO categories (name, slug, description, icon) VALUES ($1, $2, $3, $4) RETURNING *`,
      [name.trim(), slug, description, icon]
    );
    res.status(201).json({ category: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function createSkill(req, res, next) {
  try {
    const { category_id, name, description = '' } = req.body;
    if (!category_id || !name) throw new AppError('Category and skill name are required.', 400);
    const slug = `${name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-')}-${Date.now().toString(36)}`;

    const { rows } = await query(
      `INSERT INTO skills (category_id, name, slug, description) VALUES ($1, $2, $3, $4) RETURNING *`,
      [category_id, name.trim(), slug, description]
    );
    res.status(201).json({ skill: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function listReportsAndLogs(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT al.*,
              admin_u.full_name AS admin_name,
              rep_u.full_name AS reporter_name
       FROM admin_logs al
       LEFT JOIN users admin_u ON admin_u.id = al.admin_id
       LEFT JOIN users rep_u ON rep_u.id = al.reporter_id
       ORDER BY al.created_at DESC
       LIMIT 100`
    );
    res.json({ logs: rows });
  } catch (err) {
    next(err);
  }
}

export async function resolveReport(req, res, next) {
  try {
    const { id } = req.params;
    const { status = 'resolved' } = req.body;
    if (!['resolved', 'dismissed'].includes(status)) {
      throw new AppError('Invalid status.', 400);
    }

    const { rows } = await query(
      `UPDATE admin_logs SET status = $1, admin_id = $2 WHERE id = $3 RETURNING *`,
      [status, req.user.id, id]
    );
    if (!rows[0]) throw new AppError('Log/report not found.', 404);

    res.json({ message: `Report marked as ${status}.`, log: rows[0] });
  } catch (err) {
    next(err);
  }
}

import crypto from 'crypto';
import { query } from '../config/db.js';
import { generateCourseCertificatePdf } from '../services/certPdfService.js';
import { broadcastEvent } from '../services/realtimeService.js';
import { AppError } from '../middleware/errorMiddleware.js';

export async function syncConceptProgress(req, res, next) {
  try {
    const { conceptId } = req.params;
    const {
      preferred_format,
      video_watched_seconds,
      video_progress_percent,
      video_completed,
      written_scroll_percent,
      written_completed
    } = req.body;

    const conceptRes = await query('SELECT id, skill_id, teacher_id FROM concepts WHERE id = $1', [conceptId]);
    const concept = conceptRes.rows[0];
    if (!concept) throw new AppError('Concept not found.', 404);

    const { rows } = await query(
      `INSERT INTO learning_progress (
        student_id, concept_id, skill_id, preferred_format,
        video_watched_seconds, video_progress_percent, video_completed,
        written_scroll_percent, written_completed, concept_status, last_accessed_at
      ) VALUES (
        $1, $2, $3, COALESCE($4, 'video'::learning_format),
        COALESCE($5, 0), COALESCE($6, 0), COALESCE($7, FALSE),
        COALESCE($8, 0), COALESCE($9, FALSE), 'in_progress', NOW()
      )
      ON CONFLICT (student_id, concept_id) DO UPDATE SET
        preferred_format = COALESCE($4, learning_progress.preferred_format),
        video_watched_seconds = COALESCE($5, learning_progress.video_watched_seconds),
        video_progress_percent = GREATEST(learning_progress.video_progress_percent, COALESCE($6, 0)),
        video_completed = learning_progress.video_completed OR COALESCE($7, FALSE),
        written_scroll_percent = GREATEST(learning_progress.written_scroll_percent, COALESCE($8, 0)),
        written_completed = learning_progress.written_completed OR COALESCE($9, FALSE),
        concept_status = CASE
          WHEN learning_progress.quiz_passed THEN 'completed'::concept_progress_status
          WHEN (learning_progress.video_completed OR COALESCE($7, FALSE))
               AND (learning_progress.written_completed OR COALESCE($9, FALSE)) THEN 'completed'::concept_progress_status
          ELSE 'in_progress'::concept_progress_status
        END,
        last_accessed_at = NOW()
      RETURNING *`,
      [
        req.user.id,
        conceptId,
        concept.skill_id,
        preferred_format || null,
        video_watched_seconds !== undefined ? Number(video_watched_seconds) : null,
        video_progress_percent !== undefined ? Number(video_progress_percent) : null,
        video_completed !== undefined ? Boolean(video_completed) : null,
        written_scroll_percent !== undefined ? Number(written_scroll_percent) : null,
        written_completed !== undefined ? Boolean(written_completed) : null
      ]
    );

    const streakRes = await query(
      `UPDATE users
       SET streak_count = CASE
             WHEN last_active_date = CURRENT_DATE THEN GREATEST(streak_count, 1)
             WHEN last_active_date = CURRENT_DATE - INTERVAL '1 day' THEN streak_count + 1
             ELSE 1
           END,
           last_active_date = CURRENT_DATE,
           updated_at = NOW()
       WHERE id = $1
       RETURNING streak_count`,
      [req.user.id]
    );

    const newStreak = streakRes.rows[0]?.streak_count ?? 1;
    broadcastEvent('streak_update', { userId: req.user.id, streak_count: newStreak });
    broadcastEvent('teacher_analytics_update', { teacherId: concept.teacher_id, conceptId });

    res.json({
      progress: rows[0],
      streak_count: newStreak
    });
  } catch (err) {
    next(err);
  }
}

export async function getStudentDashboard(req, res, next) {
  try {
    const userId = req.user.id;

    const [userRes, recentRes, bookmarksRes, quizStatsRes, achievementsRes, certsRes, skillTrackRes] = await Promise.all([
      query('SELECT streak_count, last_active_date FROM users WHERE id = $1', [userId]),
      query(
        `SELECT lp.*, c.title, c.slug, c.difficulty, s.name AS skill_name, cat.name AS category_name
         FROM learning_progress lp
         JOIN concepts c ON c.id = lp.concept_id
         JOIN skills s ON s.id = lp.skill_id
         JOIN categories cat ON cat.id = c.category_id
         WHERE lp.student_id = $1
         ORDER BY lp.last_accessed_at DESC
         LIMIT 10`,
        [userId]
      ),
      query(
        `SELECT b.*, c.title, c.slug, c.difficulty, s.name AS skill_name
         FROM bookmarks b
         JOIN concepts c ON c.id = b.concept_id
         JOIN skills s ON s.id = c.skill_id
         WHERE b.student_id = $1
         ORDER BY b.created_at DESC`,
        [userId]
      ),
      query(
        `SELECT qa.percentage, qa.passed, qa.submitted_at, q.title AS quiz_title, c.title AS concept_title
         FROM quiz_attempts qa
         JOIN quizzes q ON q.id = qa.quiz_id
         JOIN concepts c ON c.id = qa.concept_id
         WHERE qa.student_id = $1
         ORDER BY qa.submitted_at DESC
         LIMIT 10`,
        [userId]
      ),
      query(
        'SELECT * FROM achievements WHERE user_id = $1 ORDER BY earned_at DESC',
        [userId]
      ),
      query(
        `SELECT cert.*, s.name AS skill_name
         FROM certificates cert
         LEFT JOIN skills s ON s.id = cert.skill_id
         WHERE cert.user_id = $1 AND cert.certificate_type = 'course_completion'
         ORDER BY cert.issued_at DESC`,
        [userId]
      ),
      query(
        `SELECT s.id AS skill_id, s.name AS skill_name,
                COUNT(c.id) AS total_concepts,
                COUNT(lp.id) FILTER (WHERE lp.concept_status = 'completed') AS completed_concepts
         FROM skills s
         JOIN concepts c ON c.skill_id = s.id AND c.approval_status = 'published'
         LEFT JOIN learning_progress lp ON lp.concept_id = c.id AND lp.student_id = $1
         GROUP BY s.id, s.name
         HAVING COUNT(lp.id) > 0
         ORDER BY completed_concepts DESC`,
        [userId]
      )
    ]);

    res.json({
      streak_count: userRes.rows[0]?.streak_count ?? 0,
      last_active_date: userRes.rows[0]?.last_active_date ?? null,
      recentProgress: recentRes.rows,
      bookmarks: bookmarksRes.rows,
      quizHistory: quizStatsRes.rows,
      achievements: achievementsRes.rows,
      certificates: certsRes.rows,
      skillTracks: skillTrackRes.rows
    });
  } catch (err) {
    next(err);
  }
}

export async function addBookmark(req, res, next) {
  try {
    const { conceptId } = req.params;
    const { saved_format = 'written', personal_note = '' } = req.body;

    const { rows } = await query(
      `INSERT INTO bookmarks (student_id, concept_id, saved_format, personal_note)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (student_id, concept_id) DO UPDATE SET
         saved_format = EXCLUDED.saved_format,
         personal_note = EXCLUDED.personal_note
       RETURNING *`,
      [req.user.id, conceptId, saved_format, personal_note]
    );

    res.status(201).json({ message: 'Concept bookmarked.', bookmark: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function removeBookmark(req, res, next) {
  try {
    const { conceptId } = req.params;
    await query('DELETE FROM bookmarks WHERE student_id = $1 AND concept_id = $2', [req.user.id, conceptId]);
    res.json({ message: 'Bookmark removed.' });
  } catch (err) {
    next(err);
  }
}

export async function claimSkillCertificate(req, res, next) {
  try {
    const { skillId } = req.params;
    const userId = req.user.id;

    const skillRes = await query(
      `SELECT s.*, c.name AS category_name
       FROM skills s
       JOIN categories c ON c.id = s.category_id
       WHERE s.id = $1`,
      [skillId]
    );
    const skill = skillRes.rows[0];
    if (!skill) throw new AppError('Skill not found.', 404);

    // Check existing certificate
    const existingCert = await query(
      `SELECT * FROM certificates
       WHERE user_id = $1 AND skill_id = $2 AND certificate_type = 'course_completion'`,
      [userId, skillId]
    );
    if (existingCert.rows[0]) {
      return res.json({ message: 'Certificate already issued.', certificate: existingCert.rows[0] });
    }

    const checkRes = await query(
      `SELECT COUNT(c.id) AS total_concepts,
              COUNT(lp.id) FILTER (WHERE lp.concept_status = 'completed') AS completed_concepts
       FROM concepts c
       LEFT JOIN learning_progress lp ON lp.concept_id = c.id AND lp.student_id = $1
       WHERE c.skill_id = $2 AND c.approval_status = 'published'`,
      [userId, skillId]
    );

    const { total_concepts, completed_concepts } = checkRes.rows[0];
    if (Number(total_concepts) === 0) {
      throw new AppError('No published concepts exist in this skill track yet.', 400);
    }
    if (Number(completed_concepts) < Number(total_concepts)) {
      throw new AppError(
        `Complete all ${total_concepts} concepts in ${skill.name} first (${completed_concepts}/${total_concepts} completed).`,
        400
      );
    }

    const verificationCode = `SS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const { rows } = await query(
      `INSERT INTO certificates (
        user_id, skill_id, certificate_type, title, issuing_authority,
        storage_path, file_mime_type, verification_code, verification_status
      ) VALUES (
        $1, $2, 'course_completion', $3, 'SkillSwap Academic Platform',
        $4, 'application/pdf', $5, 'verified'
      )
      RETURNING *`,
      [userId, skillId, `${skill.name} — Course Completion`, `generated/pdf/${verificationCode}`, verificationCode]
    );

    res.status(201).json({
      message: 'Course completion certificate issued!',
      certificate: rows[0]
    });
  } catch (err) {
    next(err);
  }
}

export async function downloadCertificatePdf(req, res, next) {
  try {
    const { id } = req.params;
    const { rows } = await query(
      `SELECT cert.*, u.full_name AS student_name, s.name AS skill_name, cat.name AS category_name
       FROM certificates cert
       JOIN users u ON u.id = cert.user_id
       LEFT JOIN skills s ON s.id = cert.skill_id
       LEFT JOIN categories cat ON cat.id = s.category_id
       WHERE cert.id = $1 AND cert.certificate_type = 'course_completion'`,
      [id]
    );

    const cert = rows[0];
    if (!cert) throw new AppError('Certificate not found.', 404);
    if (cert.user_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError('Unauthorized.', 403);
    }

    const pdfBuffer = await generateCourseCertificatePdf({
      studentName: cert.student_name,
      skillName: cert.skill_name || cert.title,
      categoryName: cert.category_name,
      verificationCode: cert.verification_code,
      issuedAt: cert.issued_at
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="SkillSwap-Certificate-${cert.verification_code}.pdf"`);
    res.send(pdfBuffer);
  } catch (err) {
    next(err);
  }
}

export async function verifyCertificateCode(req, res, next) {
  try {
    const { code } = req.params;
    const { rows } = await query(
      `SELECT cert.id, cert.title, cert.certificate_type, cert.issuing_authority,
              cert.verification_code, cert.verification_status, cert.issued_at,
              u.full_name AS recipient_name, s.name AS skill_name
       FROM certificates cert
       JOIN users u ON u.id = cert.user_id
       LEFT JOIN skills s ON s.id = cert.skill_id
       WHERE cert.verification_code = $1`,
      [code.trim().toUpperCase()]
    );

    if (!rows[0]) throw new AppError('No certificate found with that verification code.', 404);
    res.json({ valid: rows[0].verification_status === 'verified', certificate: rows[0] });
  } catch (err) {
    next(err);
  }
}

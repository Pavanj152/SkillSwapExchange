import { query } from '../config/db.js';
import { BUCKETS } from '../config/supabase.js';
import { uploadToBucket } from '../services/storageService.js';
import { broadcastEvent } from '../services/realtimeService.js';
import { AppError } from '../middleware/errorMiddleware.js';

function slugify(text) {
  return String(text)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function listCategories(_req, res, next) {
  try {
    const { rows } = await query(
      `SELECT c.*,
              (SELECT COUNT(*) FROM concepts co WHERE co.category_id = c.id AND co.approval_status = 'published') AS concept_count
       FROM categories c
       WHERE c.is_active = TRUE
       ORDER BY c.name ASC`
    );
    res.json({ categories: rows });
  } catch (err) {
    next(err);
  }
}

export async function listSkills(req, res, next) {
  try {
    const { category_id } = req.query;
    const params = [];
    let where = '';
    if (category_id) {
      params.push(category_id);
      where = 'WHERE s.category_id = $1';
    }
    const { rows } = await query(
      `SELECT s.*, c.name AS category_name
       FROM skills s
       JOIN categories c ON c.id = s.category_id
       ${where}
       ORDER BY s.name ASC`,
      params
    );
    res.json({ skills: rows });
  } catch (err) {
    next(err);
  }
}

export async function listConcepts(req, res, next) {
  try {
    const { q, category, skill, difficulty, format, minRating, teacher, page = 1, limit = 12 } = req.query;
    const conditions = [`c.approval_status = 'published'`];
    const params = [];
    let idx = 1;

    if (q && q.trim()) {
      conditions.push(`c.search_vector @@ plainto_tsquery('english', $${idx})`);
      params.push(q.trim());
      idx++;
    }
    if (category) {
      conditions.push(`(cat.slug = $${idx} OR cat.id::text = $${idx})`);
      params.push(category);
      idx++;
    }
    if (skill) {
      conditions.push(`(s.slug = $${idx} OR s.id::text = $${idx})`);
      params.push(skill);
      idx++;
    }
    if (difficulty) {
      conditions.push(`c.difficulty = $${idx}`);
      params.push(difficulty);
      idx++;
    }
    if (minRating) {
      conditions.push(`c.average_rating >= $${idx}`);
      params.push(Number(minRating));
      idx++;
    }
    if (teacher) {
      conditions.push(`c.teacher_id = $${idx}`);
      params.push(teacher);
      idx++;
    }
    if (format === 'video') {
      conditions.push(`EXISTS (SELECT 1 FROM videos v WHERE v.concept_id = c.id)`);
    } else if (format === 'written') {
      conditions.push(`EXISTS (SELECT 1 FROM written_explanations we WHERE we.concept_id = c.id)`);
    } else if (format === 'combined') {
      conditions.push(`EXISTS (SELECT 1 FROM videos v WHERE v.concept_id = c.id) AND EXISTS (SELECT 1 FROM written_explanations we WHERE we.concept_id = c.id)`);
    }

    const pageNum = Math.max(1, Number(page));
    const pageSize = Math.min(50, Math.max(1, Number(limit)));
    const offset = (pageNum - 1) * pageSize;

    const whereClause = `WHERE ${conditions.join(' AND ')}`;

    const { rows } = await query(
      `SELECT c.id, c.title, c.slug, c.summary, c.difficulty, c.tags, c.average_rating,
              c.ratings_count, c.views_count, c.created_at,
              cat.id AS category_id, cat.name AS category_name, cat.slug AS category_slug,
              s.id AS skill_id, s.name AS skill_name, s.slug AS skill_slug,
              u.id AS teacher_id, u.full_name AS teacher_name, u.is_verified_teacher, u.profile_picture_url AS teacher_avatar,
              EXISTS(SELECT 1 FROM videos v WHERE v.concept_id = c.id) AS has_video,
              EXISTS(SELECT 1 FROM written_explanations we WHERE we.concept_id = c.id) AS has_written,
              EXISTS(SELECT 1 FROM quizzes qz WHERE qz.concept_id = c.id AND qz.is_published = TRUE) AS has_quiz
       FROM concepts c
       JOIN categories cat ON cat.id = c.category_id
       JOIN skills s ON s.id = c.skill_id
       JOIN users u ON u.id = c.teacher_id
       ${whereClause}
       ORDER BY c.created_at DESC, c.average_rating DESC, c.views_count DESC
       LIMIT $${idx} OFFSET $${idx + 1}`,
      [...params, pageSize, offset]
    );

    const countRes = await query(
      `SELECT COUNT(*) AS total
       FROM concepts c
       JOIN categories cat ON cat.id = c.category_id
       JOIN skills s ON s.id = c.skill_id
       ${whereClause}`,
      params
    );

    res.json({
      concepts: rows,
      total: Number(countRes.rows[0].total),
      page: pageNum,
      limit: pageSize
    });
  } catch (err) {
    next(err);
  }
}

export async function getRecommendations(req, res, next) {
  try {
    const userId = req.user.id;
    const { rows } = await query(
      `SELECT c.id, c.title, c.slug, c.summary, c.difficulty, c.average_rating, c.views_count,
              s.name AS skill_name, cat.name AS category_name,
              u.full_name AS teacher_name, u.is_verified_teacher,
              EXISTS(SELECT 1 FROM videos v WHERE v.concept_id = c.id) AS has_video,
              EXISTS(SELECT 1 FROM written_explanations we WHERE we.concept_id = c.id) AS has_written
       FROM concepts c
       JOIN skills s ON s.id = c.skill_id
       JOIN categories cat ON cat.id = c.category_id
       JOIN users u ON u.id = c.teacher_id
       WHERE c.approval_status = 'published'
         AND c.id NOT IN (
           SELECT concept_id FROM learning_progress
           WHERE student_id = $1 AND concept_status = 'completed'
         )
       ORDER BY
         (CASE WHEN c.skill_id IN (SELECT skill_id FROM user_skill_interests WHERE user_id = $1) THEN 0 ELSE 1 END),
         c.average_rating DESC,
         c.views_count DESC
       LIMIT 6`,
      [userId]
    );
    res.json({ recommendations: rows });
  } catch (err) {
    next(err);
  }
}

export async function getConceptBySlug(req, res, next) {
  try {
    const { slug } = req.params;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(slug);

    const { rows } = await query(
      `SELECT c.*,
              cat.name AS category_name, cat.slug AS category_slug,
              s.name AS skill_name, s.slug AS skill_slug,
              u.full_name AS teacher_name, u.is_verified_teacher, u.profile_picture_url AS teacher_avatar, u.bio AS teacher_bio
       FROM concepts c
       JOIN categories cat ON cat.id = c.category_id
       JOIN skills s ON s.id = c.skill_id
       JOIN users u ON u.id = c.teacher_id
       WHERE ${isUuid ? 'c.id = $1' : 'c.slug = $1'}`,
      [slug]
    );

    const concept = rows[0];
    if (!concept) throw new AppError('Concept not found.', 404);

    if (concept.approval_status !== 'published') {
      const isOwnerOrAdmin = req.user && (req.user.id === concept.teacher_id || req.user.role === 'admin');
      if (!isOwnerOrAdmin) {
        throw new AppError('This concept is not published yet.', 403);
      }
    } else {
      const viewRes = await query(
        'UPDATE concepts SET views_count = views_count + 1 WHERE id = $1 RETURNING views_count',
        [concept.id]
      );
      if (viewRes.rows[0]) {
        concept.views_count = viewRes.rows[0].views_count;
        broadcastEvent('concept_view', {
          conceptId: concept.id,
          slug: concept.slug,
          teacherId: concept.teacher_id,
          views_count: concept.views_count
        });
      }
    }

    if (req.user) {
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
      if (streakRes.rows[0]) {
        broadcastEvent('streak_update', {
          userId: req.user.id,
          streak_count: streakRes.rows[0].streak_count
        });
      }
    }

    const [videoRes, writtenRes, quizRes, relatedRes] = await Promise.all([
      query('SELECT * FROM videos WHERE concept_id = $1', [concept.id]),
      query('SELECT * FROM written_explanations WHERE concept_id = $1', [concept.id]),
      query(
        'SELECT id, title, instructions, time_limit_minutes, total_marks, passing_percentage, is_published FROM quizzes WHERE concept_id = $1',
        [concept.id]
      ),
      query(
        `SELECT id, title, slug, difficulty, average_rating
         FROM concepts
         WHERE skill_id = $1 AND id <> $2 AND approval_status = 'published'
         ORDER BY order_index ASC, created_at ASC
         LIMIT 4`,
        [concept.skill_id, concept.id]
      )
    ]);

    let progress = null;
    let bookmark = null;
    if (req.user) {
      const [progRes, bmRes] = await Promise.all([
        query('SELECT * FROM learning_progress WHERE student_id = $1 AND concept_id = $2', [req.user.id, concept.id]),
        query('SELECT * FROM bookmarks WHERE student_id = $1 AND concept_id = $2', [req.user.id, concept.id])
      ]);
      progress = progRes.rows[0] || null;
      bookmark = bmRes.rows[0] || null;
    }

    res.json({
      concept,
      video: videoRes.rows[0] || null,
      writtenExplanation: writtenRes.rows[0] || null,
      quiz: quizRes.rows[0] || null,
      relatedConcepts: relatedRes.rows,
      progress,
      bookmark
    });
  } catch (err) {
    next(err);
  }
}

export async function createConcept(req, res, next) {
  try {
    const { skill_id, category_id, title, summary, difficulty = 'Beginner', order_index = 0, tags = [], approval_status } = req.body;
    if (!skill_id || !category_id || !title) {
      throw new AppError('Skill, category, and title are required.', 400);
    }

    const baseSlug = slugify(title);
    const uniqueSlug = `${baseSlug}-${Date.now().toString(36)}`;
    const canPublish = req.user.role === 'admin' || req.user.is_verified_teacher;
    const status = approval_status === 'published'
      ? (canPublish ? 'published' : 'pending_review')
      : (approval_status === 'pending_review' ? 'pending_review' : 'draft');

    const parsedTags = Array.isArray(tags)
      ? tags
      : String(tags || '').split(',').map((t) => t.trim()).filter(Boolean);

    const { rows } = await query(
      `INSERT INTO concepts (
        skill_id, category_id, teacher_id, title, slug, summary, difficulty, order_index, tags, approval_status
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
      RETURNING *`,
      [skill_id, category_id, req.user.id, title.trim(), uniqueSlug, summary || '', difficulty, Number(order_index) || 0, parsedTags, status]
    );

    res.status(201).json({ message: 'Concept created.', concept: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function updateConcept(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await query('SELECT * FROM concepts WHERE id = $1', [id]);
    if (!existing.rows[0]) throw new AppError('Concept not found.', 404);
    if (existing.rows[0].teacher_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError('You can only edit your own concepts.', 403);
    }

    const { title, summary, difficulty, order_index, tags, approval_status } = req.body;
    const parsedTags = Array.isArray(tags)
      ? tags
      : typeof tags === 'string'
        ? tags.split(',').map((t) => t.trim()).filter(Boolean)
        : null;

    let nextStatus = existing.rows[0].approval_status;
    if (approval_status) {
      if (req.user.role === 'admin' || req.user.is_verified_teacher) {
        if (['draft', 'pending_review', 'published'].includes(approval_status)) {
          nextStatus = approval_status;
        }
      } else if (['draft', 'pending_review'].includes(approval_status)) {
        nextStatus = approval_status;
      }
    }

    const { rows } = await query(
      `UPDATE concepts
       SET title = COALESCE($1, title),
           summary = COALESCE($2, summary),
           difficulty = COALESCE($3, difficulty),
           order_index = COALESCE($4, order_index),
           tags = COALESCE($5, tags),
           approval_status = $6,
           updated_at = NOW()
       WHERE id = $7
       RETURNING *`,
      [
        title?.trim() || null,
        summary ?? null,
        difficulty || null,
        order_index !== undefined ? Number(order_index) : null,
        parsedTags,
        nextStatus,
        id
      ]
    );

    res.json({ message: 'Concept updated.', concept: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function deleteConcept(req, res, next) {
  try {
    const { id } = req.params;
    const existing = await query('SELECT teacher_id FROM concepts WHERE id = $1', [id]);
    if (!existing.rows[0]) throw new AppError('Concept not found.', 404);
    if (existing.rows[0].teacher_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError('Unauthorized to delete this concept.', 403);
    }

    await query('DELETE FROM concepts WHERE id = $1', [id]);
    res.json({ message: 'Concept deleted.' });
  } catch (err) {
    next(err);
  }
}

export async function upsertConceptVideo(req, res, next) {
  try {
    const { id } = req.params;
    const conceptRes = await query('SELECT id, teacher_id, title FROM concepts WHERE id = $1', [id]);
    const concept = conceptRes.rows[0];
    if (!concept) throw new AppError('Concept not found.', 404);
    if (concept.teacher_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError('Unauthorized.', 403);
    }

    const { title, description, video_url, duration_seconds } = req.body;
    let finalVideoUrl = video_url || '';
    let fileSizeBytes = null;
    const captions = [];

    const videoFile = req.files?.video?.[0];
    const captionFile = req.files?.caption?.[0];

    if (videoFile) {
      const uploadedVideo = await uploadToBucket({
        bucket: BUCKETS.LESSON_VIDEOS,
        folder: id,
        file: videoFile,
        isPublic: true
      });
      finalVideoUrl = uploadedVideo.publicUrl;
      fileSizeBytes = uploadedVideo.sizeBytes;
    }

    if (!finalVideoUrl) {
      throw new AppError('Please upload a video file or provide a valid video URL.', 400);
    }

    if (captionFile) {
      const uploadedCaption = await uploadToBucket({
        bucket: BUCKETS.LESSON_VIDEOS,
        folder: `${id}/captions`,
        file: captionFile,
        isPublic: true
      });
      captions.push({ lang: 'en', label: 'English', url: uploadedCaption.publicUrl });
    }

    const { rows } = await query(
      `INSERT INTO videos (concept_id, teacher_id, title, description, video_url, duration_seconds, captions, file_size_bytes)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8)
       ON CONFLICT (concept_id) DO UPDATE SET
         title = EXCLUDED.title,
         description = EXCLUDED.description,
         video_url = EXCLUDED.video_url,
         duration_seconds = EXCLUDED.duration_seconds,
         captions = CASE WHEN jsonb_array_length(EXCLUDED.captions) > 0 THEN EXCLUDED.captions ELSE videos.captions END,
         file_size_bytes = COALESCE(EXCLUDED.file_size_bytes, videos.file_size_bytes),
         updated_at = NOW()
       RETURNING *`,
      [
        id,
        req.user.id,
        title?.trim() || concept.title,
        description || '',
        finalVideoUrl,
        Number(duration_seconds) || 0,
        JSON.stringify(captions),
        fileSizeBytes
      ]
    );

    res.json({ message: 'Video lesson saved for concept.', video: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function upsertWrittenExplanation(req, res, next) {
  try {
    const { id } = req.params;
    const conceptRes = await query('SELECT id, teacher_id, title FROM concepts WHERE id = $1', [id]);
    const concept = conceptRes.rows[0];
    if (!concept) throw new AppError('Concept not found.', 404);
    if (concept.teacher_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError('Unauthorized.', 403);
    }

    const { title, content_markdown, diagrams, code_snippets, estimated_read_minutes } = req.body;
    if (!content_markdown || !content_markdown.trim()) {
      throw new AppError('Written explanation markdown content is required.', 400);
    }

    const parseJson = (val, fallback) => {
      if (Array.isArray(val)) return val;
      if (typeof val === 'string' && val.trim()) {
        try { return JSON.parse(val); } catch { return fallback; }
      }
      return fallback;
    };

    const parsedDiagrams = parseJson(diagrams, []);
    const parsedSnippets = parseJson(code_snippets, []);
    const downloadableNotes = [];

    if (req.file) {
      const uploadedNote = await uploadToBucket({
        bucket: BUCKETS.LESSON_NOTES,
        folder: id,
        file: req.file,
        isPublic: true
      });
      downloadableNotes.push({
        title: req.file.originalname,
        url: uploadedNote.publicUrl,
        mimeType: uploadedNote.mimeType
      });
    }

    const { rows } = await query(
      `INSERT INTO written_explanations (
        concept_id, teacher_id, title, content_markdown, diagrams, code_snippets, downloadable_notes, estimated_read_minutes
      ) VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb, $8)
      ON CONFLICT (concept_id) DO UPDATE SET
        title = EXCLUDED.title,
        content_markdown = EXCLUDED.content_markdown,
        diagrams = EXCLUDED.diagrams,
        code_snippets = EXCLUDED.code_snippets,
        downloadable_notes = CASE
          WHEN jsonb_array_length(EXCLUDED.downloadable_notes) > 0 THEN written_explanations.downloadable_notes || EXCLUDED.downloadable_notes
          ELSE written_explanations.downloadable_notes
        END,
        estimated_read_minutes = EXCLUDED.estimated_read_minutes,
        updated_at = NOW()
      RETURNING *`,
      [
        id,
        req.user.id,
        title?.trim() || concept.title,
        content_markdown,
        JSON.stringify(parsedDiagrams),
        JSON.stringify(parsedSnippets),
        JSON.stringify(downloadableNotes),
        Number(estimated_read_minutes) || 5
      ]
    );

    res.json({ message: 'Written explanation saved for concept.', writtenExplanation: rows[0] });
  } catch (err) {
    next(err);
  }
}

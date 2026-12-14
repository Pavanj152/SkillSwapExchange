import { query } from '../config/db.js';
import { AppError } from '../middleware/errorMiddleware.js';

function makeConversationKey(idA, idB) {
  return [idA, idB].sort().join('_');
}

export async function listComments(req, res, next) {
  try {
    const { conceptId } = req.params;
    const { rows } = await query(
      `SELECT cm.*, u.full_name, u.role, u.is_verified_teacher, u.profile_picture_url
       FROM comments cm
       JOIN users u ON u.id = cm.user_id
       WHERE cm.concept_id = $1
       ORDER BY cm.created_at ASC`,
      [conceptId]
    );
    res.json({ comments: rows });
  } catch (err) {
    next(err);
  }
}

export async function createComment(req, res, next) {
  try {
    const { conceptId } = req.params;
    const { body, type = 'comment', parent_comment_id = null } = req.body;
    if (!body || !body.trim()) throw new AppError('Comment body cannot be empty.', 400);

    const { rows } = await query(
      `INSERT INTO comments (concept_id, user_id, parent_comment_id, type, body)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [conceptId, req.user.id, parent_comment_id || null, type, body.trim()]
    );

    // Notify parent comment author or concept teacher
    if (parent_comment_id) {
      const parentRes = await query('SELECT user_id FROM comments WHERE id = $1', [parent_comment_id]);
      if (parentRes.rows[0] && parentRes.rows[0].user_id !== req.user.id) {
        await query(
          `INSERT INTO notifications (user_id, type, title, message, link_url)
           VALUES ($1, 'reply', 'New reply to your comment', $2, $3)`,
          [parentRes.rows[0].user_id, `${req.user.full_name} replied to your comment.`, `/concept.html?id=${conceptId}`]
        );
      }
    }

    res.status(201).json({ message: 'Comment posted.', comment: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function resolveQuestionComment(req, res, next) {
  try {
    const { commentId } = req.params;
    const { rows } = await query(
      `UPDATE comments SET is_resolved = NOT is_resolved, updated_at = NOW()
       WHERE id = $1
       RETURNING *`,
      [commentId]
    );
    if (!rows[0]) throw new AppError('Comment not found.', 404);
    res.json({ comment: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function listReviews(req, res, next) {
  try {
    const { conceptId } = req.params;
    const { rows } = await query(
      `SELECT r.*, u.full_name, u.profile_picture_url
       FROM reviews r
       JOIN users u ON u.id = r.student_id
       WHERE r.concept_id = $1
       ORDER BY r.created_at DESC`,
      [conceptId]
    );
    res.json({ reviews: rows });
  } catch (err) {
    next(err);
  }
}

export async function upsertReview(req, res, next) {
  try {
    const { conceptId } = req.params;
    const { rating, review_text = '' } = req.body;
    const numRating = Number(rating);
    if (!numRating || numRating < 1 || numRating > 5) {
      throw new AppError('Rating must be between 1 and 5.', 400);
    }

    const { rows } = await query(
      `INSERT INTO reviews (concept_id, student_id, rating, review_text)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (concept_id, student_id) DO UPDATE SET
         rating = EXCLUDED.rating,
         review_text = EXCLUDED.review_text,
         updated_at = NOW()
       RETURNING *`,
      [conceptId, req.user.id, numRating, review_text.trim()]
    );

    // Recalculate concept average rating
    const aggRes = await query(
      `UPDATE concepts
       SET average_rating = COALESCE((SELECT ROUND(AVG(rating)::numeric, 2) FROM reviews WHERE concept_id = $1), 0),
           ratings_count = (SELECT COUNT(*) FROM reviews WHERE concept_id = $1)
       WHERE id = $1
       RETURNING average_rating, ratings_count`,
      [conceptId]
    );

    res.status(201).json({
      message: 'Review submitted.',
      review: rows[0],
      ratingSummary: aggRes.rows[0]
    });
  } catch (err) {
    next(err);
  }
}

export async function listConversations(req, res, next) {
  try {
    const userId = req.user.id;
    const { rows } = await query(
      `SELECT DISTINCT ON (m.conversation_key)
              m.conversation_key, m.content AS last_message, m.created_at, m.is_read,
              CASE WHEN m.sender_id = $1 THEN m.receiver_id ELSE m.sender_id END AS partner_id,
              u.full_name AS partner_name, u.role AS partner_role, u.profile_picture_url AS partner_avatar
       FROM messages m
       JOIN users u ON u.id = (CASE WHEN m.sender_id = $1 THEN m.receiver_id ELSE m.sender_id END)
       WHERE m.sender_id = $1 OR m.receiver_id = $1
       ORDER BY m.conversation_key, m.created_at DESC`,
      [userId]
    );
    res.json({ conversations: rows });
  } catch (err) {
    next(err);
  }
}

export async function getMessagesWithUser(req, res, next) {
  try {
    const { userId: partnerId } = req.params;
    const convoKey = makeConversationKey(req.user.id, partnerId);

    await query(
      `UPDATE messages SET is_read = TRUE
       WHERE conversation_key = $1 AND receiver_id = $2 AND is_read = FALSE`,
      [convoKey, req.user.id]
    );

    const { rows } = await query(
      `SELECT m.*, u.full_name AS sender_name
       FROM messages m
       JOIN users u ON u.id = m.sender_id
       WHERE m.conversation_key = $1
       ORDER BY m.created_at ASC`,
      [convoKey]
    );
    res.json({ messages: rows });
  } catch (err) {
    next(err);
  }
}

export async function sendMessageToUser(req, res, next) {
  try {
    const { userId: receiverId } = req.params;
    const { content, concept_id = null } = req.body;
    if (!content || !content.trim()) throw new AppError('Message content cannot be empty.', 400);

    const convoKey = makeConversationKey(req.user.id, receiverId);
    const { rows } = await query(
      `INSERT INTO messages (conversation_key, sender_id, receiver_id, concept_id, content)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING *`,
      [convoKey, req.user.id, receiverId, concept_id, content.trim()]
    );

    await query(
      `INSERT INTO notifications (user_id, type, title, message, link_url)
       VALUES ($1, 'message', $2, $3, '/dashboards/student.html')`,
      [receiverId, `New message from ${req.user.full_name}`, content.trim().slice(0, 120)]
    );

    res.status(201).json({ message: 'Message sent.', data: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function listNotifications(req, res, next) {
  try {
    const { rows } = await query(
      `SELECT * FROM notifications
       WHERE user_id = $1
       ORDER BY created_at DESC
       LIMIT 30`,
      [req.user.id]
    );
    const unreadCount = rows.filter((n) => !n.is_read).length;
    res.json({ notifications: rows, unreadCount });
  } catch (err) {
    next(err);
  }
}

export async function markNotificationRead(req, res, next) {
  try {
    const { id } = req.params;
    if (id === 'read-all') {
      await query('UPDATE notifications SET is_read = TRUE WHERE user_id = $1', [req.user.id]);
      return res.json({ message: 'All notifications marked as read.' });
    }
    await query('UPDATE notifications SET is_read = TRUE WHERE id = $1 AND user_id = $2', [id, req.user.id]);
    res.json({ message: 'Notification marked as read.' });
  } catch (err) {
    next(err);
  }
}

export async function reportContent(req, res, next) {
  try {
    const { target_table, target_id, reason } = req.body;
    if (!target_table || !target_id || !reason) {
      throw new AppError('Target table, target ID, and reason are required.', 400);
    }

    const { rows } = await query(
      `INSERT INTO admin_logs (reporter_id, action_type, target_table, target_id, reason, status)
       VALUES ($1, 'content_report', $2, $3, $4, 'open')
       RETURNING *`,
      [req.user.id, target_table, target_id, reason.trim()]
    );

    if (target_table === 'comments') {
      await query('UPDATE comments SET is_reported = TRUE WHERE id = $1', [target_id]);
    }

    res.status(201).json({ message: 'Report submitted to moderators.', report: rows[0] });
  } catch (err) {
    next(err);
  }
}

import { query, withTransaction } from '../config/db.js';
import { gradeQuizQuestions } from '../services/graderService.js';
import { broadcastEvent } from '../services/realtimeService.js';
import { AppError } from '../middleware/errorMiddleware.js';

export async function getQuizByConcept(req, res, next) {
  try {
    const { conceptId } = req.params;
    const quizRes = await query(
      `SELECT q.*, c.title AS concept_title, c.slug AS concept_slug, c.skill_id
       FROM quizzes q
       JOIN concepts c ON c.id = q.concept_id
       WHERE q.concept_id = $1`,
      [conceptId]
    );
    const quiz = quizRes.rows[0];
    if (!quiz) throw new AppError('No quiz found for this concept.', 404);

    const isOwnerOrAdmin = req.user && (req.user.id === quiz.teacher_id || req.user.role === 'admin');
    if (!quiz.is_published && !isOwnerOrAdmin) {
      throw new AppError('This quiz is not published yet.', 403);
    }

    const questionsRes = await query(
      `SELECT id, quiz_id, question_type, prompt, options,
              ${isOwnerOrAdmin ? 'correct_answer, explanation,' : ''}
              marks, order_index
       FROM questions
       WHERE quiz_id = $1
       ORDER BY order_index ASC, id ASC`,
      [quiz.id]
    );

    let attempts = [];
    if (req.user) {
      const attRes = await query(
        `SELECT id, attempt_number, score_obtained, total_marks, percentage, passed, time_taken_seconds, submitted_at
         FROM quiz_attempts
         WHERE quiz_id = $1 AND student_id = $2
         ORDER BY attempt_number DESC`,
        [quiz.id, req.user.id]
      );
      attempts = attRes.rows;
    }

    res.json({
      quiz,
      questions: questionsRes.rows,
      attempts
    });
  } catch (err) {
    next(err);
  }
}

export async function upsertQuizForConcept(req, res, next) {
  try {
    const { conceptId } = req.params;
    const conceptRes = await query('SELECT id, teacher_id, title FROM concepts WHERE id = $1', [conceptId]);
    const concept = conceptRes.rows[0];
    if (!concept) throw new AppError('Concept not found.', 404);
    if (concept.teacher_id !== req.user.id && req.user.role !== 'admin') {
      throw new AppError('Unauthorized.', 403);
    }

    const {
      title,
      instructions = '',
      time_limit_minutes = 0,
      passing_percentage = 60,
      allow_retakes = true,
      max_attempts = 0,
      is_published = true,
      questions = []
    } = req.body;

    if (!Array.isArray(questions) || questions.length === 0) {
      throw new AppError('At least one question is required to save a quiz.', 400);
    }

    const totalMarks = questions.reduce((sum, q) => sum + (Number(q.marks) || 1), 0);

    const saved = await withTransaction(async (client) => {
      const quizRes = await client.query(
        `INSERT INTO quizzes (
          concept_id, teacher_id, title, instructions, time_limit_minutes,
          total_marks, passing_percentage, allow_retakes, max_attempts, is_published
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
        ON CONFLICT (concept_id) DO UPDATE SET
          title = EXCLUDED.title,
          instructions = EXCLUDED.instructions,
          time_limit_minutes = EXCLUDED.time_limit_minutes,
          total_marks = EXCLUDED.total_marks,
          passing_percentage = EXCLUDED.passing_percentage,
          allow_retakes = EXCLUDED.allow_retakes,
          max_attempts = EXCLUDED.max_attempts,
          is_published = EXCLUDED.is_published,
          updated_at = NOW()
        RETURNING *`,
        [
          conceptId,
          req.user.id,
          title?.trim() || `${concept.title} Quiz`,
          instructions,
          Number(time_limit_minutes) || 0,
          totalMarks,
          Number(passing_percentage) || 60,
          Boolean(allow_retakes),
          Number(max_attempts) || 0,
          Boolean(is_published)
        ]
      );
      const quiz = quizRes.rows[0];

      await client.query('DELETE FROM questions WHERE quiz_id = $1', [quiz.id]);

      const insertedQuestions = [];
      for (let i = 0; i < questions.length; i++) {
        const q = questions[i];
        const qRes = await client.query(
          `INSERT INTO questions (
            quiz_id, question_type, prompt, options, correct_answer, explanation, marks, order_index
          ) VALUES ($1, $2, $3, $4::jsonb, $5::jsonb, $6, $7, $8)
          RETURNING *`,
          [
            quiz.id,
            q.question_type || 'mcq',
            q.prompt,
            JSON.stringify(q.options ?? []),
            JSON.stringify(q.correct_answer ?? ''),
            q.explanation || '',
            Number(q.marks) || 1,
            q.order_index ?? i + 1
          ]
        );
        insertedQuestions.push(qRes.rows[0]);
      }

      return { quiz, questions: insertedQuestions };
    });

    res.status(201).json({ message: 'Quiz saved successfully.', ...saved });
  } catch (err) {
    next(err);
  }
}

export async function submitQuizAttempt(req, res, next) {
  try {
    const { id } = req.params;
    const { answers = {}, time_taken_seconds = 0 } = req.body;
    const studentId = req.user.id;

    const quizRes = await query(
      `SELECT q.*, c.skill_id, c.teacher_id, c.title AS concept_title
       FROM quizzes q
       JOIN concepts c ON c.id = q.concept_id
       WHERE q.id = $1`,
      [id]
    );
    const quiz = quizRes.rows[0];
    if (!quiz) throw new AppError('Quiz not found.', 404);
    if (!quiz.is_published) throw new AppError('Quiz is not published.', 403);

    const prevAttemptsRes = await query(
      'SELECT COUNT(*) AS cnt FROM quiz_attempts WHERE quiz_id = $1 AND student_id = $2',
      [quiz.id, studentId]
    );
    const attemptCount = Number(prevAttemptsRes.rows[0].cnt);

    if (!quiz.allow_retakes && attemptCount >= 1) {
      throw new AppError('Retakes are not allowed for this quiz.', 403);
    }
    if (quiz.max_attempts > 0 && attemptCount >= quiz.max_attempts) {
      throw new AppError(`Maximum attempts (${quiz.max_attempts}) reached for this quiz.`, 403);
    }

    const questionsRes = await query(
      'SELECT * FROM questions WHERE quiz_id = $1 ORDER BY order_index ASC, id ASC',
      [quiz.id]
    );

    const graded = gradeQuizQuestions(questionsRes.rows, answers);
    const passed = graded.percentage >= Number(quiz.passing_percentage);
    const attemptNumber = attemptCount + 1;

    const result = await withTransaction(async (client) => {
      const attemptRes = await client.query(
        `INSERT INTO quiz_attempts (
          quiz_id, concept_id, student_id, attempt_number, answers,
          score_obtained, total_marks, percentage, passed, time_taken_seconds
        ) VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7, $8, $9, $10)
        RETURNING *`,
        [
          quiz.id,
          quiz.concept_id,
          studentId,
          attemptNumber,
          JSON.stringify(answers),
          graded.scoreObtained,
          graded.totalMarks,
          graded.percentage,
          passed,
          Number(time_taken_seconds) || 0
        ]
      );

      // Update unified learning_progress
      await client.query(
        `INSERT INTO learning_progress (
          student_id, concept_id, skill_id, quiz_passed, best_quiz_score_percent, concept_status, last_accessed_at
        ) VALUES (
          $1, $2, $3, $4, $5,
          CASE WHEN $4 THEN 'completed'::concept_progress_status ELSE 'in_progress'::concept_progress_status END,
          NOW()
        )
        ON CONFLICT (student_id, concept_id) DO UPDATE SET
          quiz_passed = learning_progress.quiz_passed OR EXCLUDED.quiz_passed,
          best_quiz_score_percent = GREATEST(learning_progress.best_quiz_score_percent, EXCLUDED.best_quiz_score_percent),
          concept_status = CASE
            WHEN (learning_progress.quiz_passed OR EXCLUDED.quiz_passed)
                 AND (learning_progress.video_completed OR learning_progress.written_completed)
              THEN 'completed'::concept_progress_status
            WHEN (learning_progress.quiz_passed OR EXCLUDED.quiz_passed)
              THEN 'completed'::concept_progress_status
            ELSE 'in_progress'::concept_progress_status
          END,
          last_accessed_at = NOW()`,
        [studentId, quiz.concept_id, quiz.skill_id, passed, graded.percentage]
      );

      // Update user daily streak
      const streakUpdRes = await client.query(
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
        [studentId]
      );

      // Award milestone achievements
      const newBadges = [];
      if (passed) {
        const firstPass = await client.query(
          `INSERT INTO achievements (user_id, badge_code, title, description)
           VALUES ($1, 'FIRST_QUIZ_PASS', 'Quiz Explorer', 'Passed your first SkillSwap concept quiz!')
           ON CONFLICT (user_id, badge_code) DO NOTHING
           RETURNING *`,
          [studentId]
        );
        if (firstPass.rows[0]) newBadges.push(firstPass.rows[0]);
      }

      if (graded.percentage === 100) {
        const perfect = await client.query(
          `INSERT INTO achievements (user_id, badge_code, title, description)
           VALUES ($1, 'PERFECT_SCORE', 'Perfectionist', 'Scored 100% on a concept quiz!')
           ON CONFLICT (user_id, badge_code) DO NOTHING
           RETURNING *`,
          [studentId]
        );
        if (perfect.rows[0]) newBadges.push(perfect.rows[0]);
      }

      // Notify student of quiz result
      await client.query(
        `INSERT INTO notifications (user_id, type, title, message, link_url)
         VALUES ($1, 'quiz_result', $2, $3, $4)`,
        [
          studentId,
          passed ? `Passed: ${quiz.title}` : `Quiz Completed: ${quiz.title}`,
          `You scored ${graded.percentage}% (${graded.scoreObtained}/${graded.totalMarks}).`,
          `/quiz.html?conceptId=${quiz.concept_id}`
        ]
      );

      return {
        attempt: attemptRes.rows[0],
        newBadges,
        streakCount: streakUpdRes.rows[0]?.streak_count ?? 1
      };
    });

    broadcastEvent('streak_update', { userId: studentId, streak_count: result.streakCount });
    broadcastEvent('teacher_analytics_update', { teacherId: quiz.teacher_id, conceptId: quiz.concept_id });

    res.status(201).json({
      message: passed ? 'Congratulations! You passed the quiz.' : 'Quiz submitted. Review the explanations and try again!',
      attempt: result.attempt,
      passed,
      score_obtained: graded.scoreObtained,
      total_marks: graded.totalMarks,
      percentage: graded.percentage,
      breakdown: graded.breakdown,
      newBadges: result.newBadges
    });
  } catch (err) {
    next(err);
  }
}

export async function getAttemptHistory(req, res, next) {
  try {
    const { id } = req.params;
    const { rows } = await query(
      `SELECT * FROM quiz_attempts
       WHERE quiz_id = $1 AND student_id = $2
       ORDER BY attempt_number DESC`,
      [id, req.user.id]
    );
    res.json({ attempts: rows });
  } catch (err) {
    next(err);
  }
}

import { Router } from 'express';
import {
  getQuizByConcept,
  upsertQuizForConcept,
  submitQuizAttempt,
  getAttemptHistory
} from '../controllers/quizController.js';
import { optionalAuth, requireAuth, requireVerifiedTeacher } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/concept/:conceptId', optionalAuth, getQuizByConcept);
router.post('/concept/:conceptId', requireAuth, requireVerifiedTeacher, upsertQuizForConcept);
router.post('/:id/attempt', requireAuth, submitQuizAttempt);
router.get('/:id/history', requireAuth, getAttemptHistory);

export default router;

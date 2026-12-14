import { Router } from 'express';
import {
  listComments,
  createComment,
  resolveQuestionComment,
  listReviews,
  upsertReview,
  listConversations,
  getMessagesWithUser,
  sendMessageToUser,
  listNotifications,
  markNotificationRead,
  reportContent
} from '../controllers/interactionController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/comments/:conceptId', listComments);
router.post('/comments/:conceptId', requireAuth, createComment);
router.put('/comments/:commentId/resolve', requireAuth, resolveQuestionComment);

router.get('/reviews/:conceptId', listReviews);
router.post('/reviews/:conceptId', requireAuth, upsertReview);

router.get('/messages/conversations', requireAuth, listConversations);
router.get('/messages/:userId', requireAuth, getMessagesWithUser);
router.post('/messages/:userId', requireAuth, sendMessageToUser);

router.get('/notifications', requireAuth, listNotifications);
router.put('/notifications/:id/read', requireAuth, markNotificationRead);
router.put('/notifications/read-all', requireAuth, (req, res, next) => {
  req.params.id = 'read-all';
  return markNotificationRead(req, res, next);
});

router.post('/reports', requireAuth, reportContent);

export default router;

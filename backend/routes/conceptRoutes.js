import { Router } from 'express';
import {
  listCategories,
  listSkills,
  listConcepts,
  getRecommendations,
  getConceptBySlug,
  createConcept,
  updateConcept,
  deleteConcept,
  upsertConceptVideo,
  upsertWrittenExplanation
} from '../controllers/conceptController.js';
import { optionalAuth, requireAuth, requireVerifiedTeacher } from '../middleware/authMiddleware.js';
import { uploadLessonNotes, uploadLessonVideo } from '../middleware/uploadMiddleware.js';

const router = Router();

router.get('/categories', listCategories);
router.get('/skills', listSkills);
router.get('/recommendations', requireAuth, getRecommendations);
router.get('/', listConcepts);
router.get('/:slug', optionalAuth, getConceptBySlug);

router.post('/', requireAuth, requireVerifiedTeacher, createConcept);
router.put('/:id', requireAuth, requireVerifiedTeacher, updateConcept);
router.delete('/:id', requireAuth, requireVerifiedTeacher, deleteConcept);

router.post(
  '/:id/video',
  requireAuth,
  requireVerifiedTeacher,
  uploadLessonVideo.fields([
    { name: 'video', maxCount: 1 },
    { name: 'caption', maxCount: 1 }
  ]),
  upsertConceptVideo
);

router.post(
  '/:id/explanation',
  requireAuth,
  requireVerifiedTeacher,
  uploadLessonNotes.single('notes'),
  upsertWrittenExplanation
);

export default router;

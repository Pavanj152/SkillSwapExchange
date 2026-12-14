import { Router } from 'express';
import {
  getPlatformStats,
  listTeacherApplications,
  reviewTeacherApplication,
  getCertificateSignedUrlAdmin,
  listAllConceptsAdmin,
  moderateConcept,
  listUsers,
  updateUserAdmin,
  createCategory,
  createSkill,
  listReportsAndLogs,
  resolveReport
} from '../controllers/adminController.js';
import { requireAuth, requireRole } from '../middleware/authMiddleware.js';

const router = Router();

router.use(requireAuth, requireRole('admin'));

router.get('/stats', getPlatformStats);
router.get('/applications', listTeacherApplications);
router.put('/applications/:id', reviewTeacherApplication);
router.get('/certificates/:id/signed-url', getCertificateSignedUrlAdmin);

router.get('/concepts', listAllConceptsAdmin);
router.put('/concepts/:id/moderate', moderateConcept);

router.get('/users', listUsers);
router.put('/users/:id', updateUserAdmin);

router.post('/categories', createCategory);
router.post('/skills', createSkill);

router.get('/logs', listReportsAndLogs);
router.put('/reports/:id', resolveReport);

export default router;

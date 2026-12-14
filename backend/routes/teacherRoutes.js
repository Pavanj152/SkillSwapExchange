import { Router } from 'express';
import {
  applyAsTeacher,
  getApplicationStatus,
  getOwnCertificateSignedUrl,
  getTeacherAnalytics
} from '../controllers/teacherController.js';
import { requireAuth, requireVerifiedTeacher } from '../middleware/authMiddleware.js';
import { uploadTeacherCert } from '../middleware/uploadMiddleware.js';

const router = Router();

router.post('/apply', requireAuth, uploadTeacherCert.single('certificate'), applyAsTeacher);
router.get('/application-status', requireAuth, getApplicationStatus);
router.get('/certificates/:id/signed-url', requireAuth, getOwnCertificateSignedUrl);
router.get('/analytics', requireAuth, requireVerifiedTeacher, getTeacherAnalytics);

export default router;

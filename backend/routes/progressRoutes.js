import { Router } from 'express';
import {
  syncConceptProgress,
  getStudentDashboard,
  addBookmark,
  removeBookmark,
  claimSkillCertificate,
  downloadCertificatePdf,
  verifyCertificateCode
} from '../controllers/progressController.js';
import { requireAuth } from '../middleware/authMiddleware.js';

const router = Router();

router.get('/dashboard', requireAuth, getStudentDashboard);
router.get('/certificates/verify/:code', verifyCertificateCode);
router.get('/certificates/:id/download', requireAuth, downloadCertificatePdf);
router.post('/certificates/claim/:skillId', requireAuth, claimSkillCertificate);
router.post('/bookmarks/:conceptId', requireAuth, addBookmark);
router.delete('/bookmarks/:conceptId', requireAuth, removeBookmark);
router.put('/:conceptId', requireAuth, syncConceptProgress);

export default router;

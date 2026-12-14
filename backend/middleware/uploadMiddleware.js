import multer from 'multer';
import { AppError } from './errorMiddleware.js';

const memoryStorage = multer.memoryStorage();

function createUploader({ allowedMimes, maxBytes, label }) {
  return multer({
    storage: memoryStorage,
    limits: { fileSize: maxBytes },
    fileFilter: (_req, file, cb) => {
      if (allowedMimes.includes(file.mimetype)) {
        return cb(null, true);
      }
      // Some browsers report .vtt as application/octet-stream or text/plain
      if (allowedMimes.includes('text/vtt') && file.originalname.toLowerCase().endsWith('.vtt')) {
        return cb(null, true);
      }
      cb(new AppError(`Invalid file type for ${label}: ${file.mimetype}`, 400));
    }
  });
}

export const uploadAvatar = createUploader({
  allowedMimes: ['image/jpeg', 'image/png', 'image/webp'],
  maxBytes: 2 * 1024 * 1024,
  label: 'avatar'
});

export const uploadTeacherCert = createUploader({
  allowedMimes: ['application/pdf', 'image/png', 'image/jpeg'],
  maxBytes: 10 * 1024 * 1024,
  label: 'teacher certificate'
});

export const uploadLessonVideo = createUploader({
  allowedMimes: ['video/mp4', 'video/webm', 'text/vtt'],
  maxBytes: 250 * 1024 * 1024,
  label: 'lesson video/captions'
});

export const uploadLessonNotes = createUploader({
  allowedMimes: ['application/pdf', 'image/png', 'image/jpeg'],
  maxBytes: 15 * 1024 * 1024,
  label: 'lesson notes/diagrams'
});

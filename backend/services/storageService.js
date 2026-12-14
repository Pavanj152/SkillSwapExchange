import crypto from 'crypto';
import path from 'path';
import { supabase } from '../config/supabase.js';
import { AppError } from '../middleware/errorMiddleware.js';

export async function uploadToBucket({ bucket, folder = '', file, isPublic = true }) {
  if (!file) throw new AppError('No file provided for upload.', 400);

  const ext = path.extname(file.originalname) || '';
  const safeName = `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${ext}`;
  const storagePath = folder ? `${folder}/${safeName}` : safeName;

  const { error } = await supabase.storage
    .from(bucket)
    .upload(storagePath, file.buffer, {
      contentType: file.mimetype || 'application/octet-stream',
      upsert: false
    });

  if (error) {
    throw new AppError(`Storage upload failed (${bucket}): ${error.message}`, 500);
  }

  let publicUrl = null;
  if (isPublic) {
    const { data } = supabase.storage.from(bucket).getPublicUrl(storagePath);
    publicUrl = data?.publicUrl || null;
  }

  return { storagePath, publicUrl, mimeType: file.mimetype, sizeBytes: file.size };
}

export async function createSignedUrl(bucket, storagePath, expiresInSeconds = 300) {
  const { data, error } = await supabase.storage
    .from(bucket)
    .createSignedUrl(storagePath, expiresInSeconds);

  if (error || !data?.signedUrl) {
    throw new AppError(`Could not generate signed URL: ${error?.message || 'Unknown error'}`, 500);
  }
  return data.signedUrl;
}

export async function deleteFromBucket(bucket, storagePath) {
  if (!storagePath) return;
  await supabase.storage.from(bucket).remove([storagePath]);
}

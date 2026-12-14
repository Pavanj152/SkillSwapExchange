import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';

dotenv.config();

const supabaseUrl = process.env.SUPABASE_URL || 'https://placeholder.supabase.co';
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-key';

export const supabase = createClient(supabaseUrl, supabaseServiceKey, {
  auth: { persistSession: false }
});

export const BUCKETS = {
  AVATARS: 'avatars',
  LESSON_VIDEOS: 'lesson-videos',
  LESSON_NOTES: 'lesson-notes',
  TEACHER_CERTIFICATES: 'teacher-certificates'
};

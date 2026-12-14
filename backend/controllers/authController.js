import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { query } from '../config/db.js';
import { BUCKETS } from '../config/supabase.js';
import { sendMail } from '../config/mailer.js';
import { uploadToBucket } from '../services/storageService.js';
import { setAuthCookie, signAuthToken } from '../middleware/authMiddleware.js';
import { AppError } from '../middleware/errorMiddleware.js';

const FRONTEND_URL = process.env.FRONTEND_URL || 'http://127.0.0.1:5500';

export async function register(req, res, next) {
  try {
    const {
      full_name,
      email,
      password,
      college_name,
      department,
      year_of_study,
      bio
    } = req.body;

    if (!full_name || !email || !password) {
      throw new AppError('Full name, email, and password are required.', 400);
    }
    if (password.length < 6) {
      throw new AppError('Password must be at least 6 characters long.', 400);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await query('SELECT id FROM users WHERE email = $1', [normalizedEmail]);
    if (existing.rows.length > 0) {
      throw new AppError('An account with this email already exists.', 409);
    }

    let profilePictureUrl = null;
    if (req.file) {
      try {
        const uploaded = await uploadToBucket({
          bucket: BUCKETS.AVATARS,
          folder: 'profiles',
          file: req.file,
          isPublic: true
        });
        profilePictureUrl = uploaded.publicUrl;
      } catch (uploadErr) {
        console.warn('Avatar upload skipped/failed:', uploadErr.message);
      }
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const verifyToken = crypto.randomBytes(32).toString('hex');
    const verifyExpires = new Date(Date.now() + 24 * 60 * 60 * 1000);
    const parsedYear = year_of_study ? Number(year_of_study) : null;

    const { rows } = await query(
      `INSERT INTO users (
        full_name, email, password_hash, role, is_verified_teacher, is_email_verified,
        email_verify_token, email_verify_expires, college_name, department, year_of_study,
        profile_picture_url, bio, streak_count, last_active_date
      ) VALUES (
        $1, $2, $3, 'student', FALSE, FALSE,
        $4, $5, $6, $7, $8,
        $9, $10, 1, CURRENT_DATE
      )
      RETURNING id, full_name, email, role, is_verified_teacher, is_email_verified,
                college_name, department, year_of_study, profile_picture_url, bio, streak_count, created_at`,
      [
        full_name.trim(),
        normalizedEmail,
        passwordHash,
        verifyToken,
        verifyExpires,
        college_name || null,
        department || null,
        parsedYear,
        profilePictureUrl,
        bio || null
      ]
    );

    const user = rows[0];
    const verifyLink = `${FRONTEND_URL}/auth.html?verifyToken=${verifyToken}`;
    await sendMail({
      to: user.email,
      subject: 'Verify your SkillSwap account',
      text: `Welcome to SkillSwap! Verify your email here: ${verifyLink}`,
      html: `<p>Welcome to <strong>SkillSwap</strong>, ${user.full_name}!</p><p><a href="${verifyLink}">Click here to verify your email</a></p>`
    });

    const token = signAuthToken(user);
    setAuthCookie(res, token);

    res.status(201).json({
      message: 'Registration successful! Please check your email to verify your account.',
      user
    });
  } catch (err) {
    next(err);
  }
}

export async function login(req, res, next) {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      throw new AppError('Email and password are required.', 400);
    }

    const { rows } = await query(
      `SELECT id, full_name, email, password_hash, role, is_verified_teacher, is_email_verified,
              college_name, department, year_of_study, profile_picture_url, bio,
              streak_count, last_active_date, account_status
       FROM users WHERE email = $1`,
      [email.trim().toLowerCase()]
    );

    const user = rows[0];
    if (!user) {
      throw new AppError('Invalid email or password.', 401);
    }
    if (user.account_status !== 'active') {
      throw new AppError(`Your account is ${user.account_status}. Contact an administrator.`, 403);
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      throw new AppError('Invalid email or password.', 401);
    }

    // Update daily streak if needed
    const { rows: updatedRows } = await query(
      `UPDATE users
       SET streak_count = CASE
             WHEN last_active_date = CURRENT_DATE THEN streak_count
             WHEN last_active_date = CURRENT_DATE - INTERVAL '1 day' THEN streak_count + 1
             ELSE 1
           END,
           last_active_date = CURRENT_DATE,
           updated_at = NOW()
       WHERE id = $1
       RETURNING id, full_name, email, role, is_verified_teacher, is_email_verified,
                 college_name, department, year_of_study, profile_picture_url, bio, streak_count`,
      [user.id]
    );

    const safeUser = updatedRows[0];
    const token = signAuthToken(safeUser);
    setAuthCookie(res, token);

    res.json({ message: 'Logged in successfully.', user: safeUser });
  } catch (err) {
    next(err);
  }
}

export function logout(_req, res) {
  res.clearCookie('skillswap_token', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax'
  });
  res.json({ message: 'Logged out successfully.' });
}

export async function verifyEmail(req, res, next) {
  try {
    const { token } = req.params;
    const { rows } = await query(
      `UPDATE users
       SET is_email_verified = TRUE,
           email_verify_token = NULL,
           email_verify_expires = NULL,
           updated_at = NOW()
       WHERE email_verify_token = $1 AND email_verify_expires > NOW()
       RETURNING id, email, is_email_verified`,
      [token]
    );

    if (!rows[0]) {
      throw new AppError('Verification link is invalid or has expired.', 400);
    }

    res.json({ message: 'Email verified successfully!', user: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;
    if (!email) throw new AppError('Email is required.', 400);

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetExpires = new Date(Date.now() + 60 * 60 * 1000);

    const { rows } = await query(
      `UPDATE users
       SET reset_password_token = $1, reset_password_expires = $2, updated_at = NOW()
       WHERE email = $3
       RETURNING id, full_name, email`,
      [resetToken, resetExpires, email.trim().toLowerCase()]
    );

    if (rows[0]) {
      const resetLink = `${FRONTEND_URL}/auth.html?resetToken=${resetToken}`;
      await sendMail({
        to: rows[0].email,
        subject: 'SkillSwap Password Reset',
        text: `Reset your password using this link (valid for 1 hour): ${resetLink}`,
        html: `<p>Hi ${rows[0].full_name},</p><p><a href="${resetLink}">Click here to reset your SkillSwap password</a></p>`
      });
    }

    res.json({ message: 'If an account with that email exists, a password reset link has been sent.' });
  } catch (err) {
    next(err);
  }
}

export async function resetPassword(req, res, next) {
  try {
    const { token } = req.params;
    const { password } = req.body;
    if (!password || password.length < 6) {
      throw new AppError('New password must be at least 6 characters.', 400);
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const { rows } = await query(
      `UPDATE users
       SET password_hash = $1, reset_password_token = NULL, reset_password_expires = NULL, updated_at = NOW()
       WHERE reset_password_token = $2 AND reset_password_expires > NOW()
       RETURNING id, email`,
      [passwordHash, token]
    );

    if (!rows[0]) {
      throw new AppError('Password reset token is invalid or has expired.', 400);
    }

    res.json({ message: 'Password updated successfully. You can now log in.' });
  } catch (err) {
    next(err);
  }
}

export async function getMe(req, res, next) {
  try {
    const interestsRes = await query(
      `SELECT s.id, s.name, s.slug
       FROM user_skill_interests usi
       JOIN skills s ON s.id = usi.skill_id
       WHERE usi.user_id = $1`,
      [req.user.id]
    );
    res.json({
      user: { ...req.user, interests: interestsRes.rows }
    });
  } catch (err) {
    next(err);
  }
}

export async function updateMe(req, res, next) {
  try {
    const { full_name, college_name, department, year_of_study, bio, skill_ids } = req.body;
    const parsedYear = year_of_study ? Number(year_of_study) : null;

    const { rows } = await query(
      `UPDATE users
       SET full_name = COALESCE($1, full_name),
           college_name = COALESCE($2, college_name),
           department = COALESCE($3, department),
           year_of_study = $4,
           bio = COALESCE($5, bio),
           updated_at = NOW()
       WHERE id = $6
       RETURNING id, full_name, email, role, is_verified_teacher, is_email_verified,
                 college_name, department, year_of_study, profile_picture_url, bio, streak_count`,
      [full_name?.trim() || null, college_name ?? null, department ?? null, parsedYear, bio ?? null, req.user.id]
    );

    if (Array.isArray(skill_ids)) {
      await query('DELETE FROM user_skill_interests WHERE user_id = $1', [req.user.id]);
      for (const skillId of skill_ids) {
        await query(
          'INSERT INTO user_skill_interests (user_id, skill_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
          [req.user.id, skillId]
        );
      }
    }

    res.json({ message: 'Profile updated.', user: rows[0] });
  } catch (err) {
    next(err);
  }
}

export async function updateAvatar(req, res, next) {
  try {
    if (!req.file) throw new AppError('Please choose an image file.', 400);

    const uploaded = await uploadToBucket({
      bucket: BUCKETS.AVATARS,
      folder: req.user.id,
      file: req.file,
      isPublic: true
    });

    const { rows } = await query(
      `UPDATE users SET profile_picture_url = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING id, profile_picture_url`,
      [uploaded.publicUrl, req.user.id]
    );

    res.json({ message: 'Avatar updated.', user: rows[0] });
  } catch (err) {
    next(err);
  }
}

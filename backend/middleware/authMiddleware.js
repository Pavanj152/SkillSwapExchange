import jwt from 'jsonwebtoken';
import { query } from '../config/db.js';

const JWT_SECRET = process.env.JWT_SECRET || 'dev_fallback_secret_change_in_prod';

export function signAuthToken(user) {
  return jwt.sign(
    { id: user.id, role: user.role, is_verified_teacher: user.is_verified_teacher },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

export function setAuthCookie(res, token) {
  res.cookie('skillswap_token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: process.env.NODE_ENV === 'production' ? 'none' : 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

async function resolveUserFromRequest(req) {
  const token = req.cookies?.skillswap_token;
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    const { rows } = await query(
      `SELECT id, full_name, email, role, is_verified_teacher, is_email_verified,
              college_name, department, year_of_study, profile_picture_url, bio,
              streak_count, last_active_date, account_status, created_at
       FROM users WHERE id = $1`,
      [decoded.id]
    );
    if (!rows[0] || rows[0].account_status !== 'active') return null;
    return rows[0];
  } catch {
    return null;
  }
}

export async function requireAuth(req, res, next) {
  const user = await resolveUserFromRequest(req);
  if (!user) {
    return res.status(401).json({ message: 'Authentication required. Please log in.' });
  }
  req.user = user;
  next();
}

export async function optionalAuth(req, _res, next) {
  req.user = await resolveUserFromRequest(req);
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ message: 'Authentication required.' });
    }
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: `Access denied. Required role: ${roles.join(' or ')}.` });
    }
    next();
  };
}

export function requireVerifiedTeacher(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ message: 'Authentication required.' });
  }
  if (req.user.role === 'admin' || (req.user.role === 'teacher' && req.user.is_verified_teacher)) {
    return next();
  }
  return res.status(403).json({
    message: 'Verified teacher access required. Apply for teacher verification from your dashboard.'
  });
}

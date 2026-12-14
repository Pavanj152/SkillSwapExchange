export class AppError extends Error {
  constructor(message, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export function notFoundHandler(req, res) {
  res.status(404).json({ message: `Route not found: ${req.method} ${req.originalUrl}` });
}

export function errorHandler(err, req, res, _next) {
  if (err.code === 'LIMIT_FILE_SIZE') {
    return res.status(400).json({ message: 'Uploaded file exceeds maximum allowed size.' });
  }
  if (err.code === '23505') {
    return res.status(409).json({ message: 'A record with that unique value already exists.' });
  }
  if (err.code === '23503') {
    return res.status(400).json({ message: 'Referenced record does not exist.' });
  }

  const statusCode = err.statusCode || 500;
  if (statusCode >= 500) {
    console.error('[ERROR]', err);
  }
  res.status(statusCode).json({
    message: err.message || 'Internal server error'
  });
}

const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const multer = require('multer');
const authRoutes = require('./routes/authRoutes');
const albumRoutes = require('./routes/albumRoutes');
const aiRoutes = require('./routes/ai.routes');
const { LOCAL_UPLOADS_DIR } = require('./services/cloudinaryService');

function createApp() {
  const app = express();

  const allowedOrigins = (process.env.FRONTEND_URL || 'http://localhost:4200')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
    })
  );

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin || allowedOrigins.includes(origin) || process.env.NODE_ENV !== 'production') {
          return callback(null, true);
        }
        return callback(new Error(`Origin ${origin} not allowed by CORS`));
      },
      credentials: true,
    })
  );

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  fs.mkdirSync(LOCAL_UPLOADS_DIR, { recursive: true });
  app.use('/uploads', express.static(LOCAL_UPLOADS_DIR));

  app.get('/', (_req, res) => {
    res.json({
      success: true,
      service: 'qralbum-backend',
      status: 'running',
      health: '/api/health',
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      success: true,
      service: 'qralbum-backend',
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/albums', albumRoutes);
  app.use('/api/ai', aiRoutes);

  // 404 handler
  app.use((_req, res) => {
    res.status(404).json({ success: false, message: 'API route not found.' });
  });

  // Centralized error handler (consistent JSON shape prevents frontend data.forEach errors)
  app.use((err, _req, res, _next) => {
    if (err instanceof multer.MulterError) {
      return res.status(400).json({
        success: false,
        message: `Upload error: ${err.message}`,
      });
    }

    const status = err.statusCode || 500;
    if (status >= 500) {
      console.error('Server error:', err);
    }

    return res.status(status).json({
      success: false,
      message: err.message || 'Internal server error.',
      ...(err.retryable !== undefined ? { retryable: err.retryable } : {}),
      ...(err.code ? { code: err.code } : {}),
    });
  });

  return app;
}

module.exports = { createApp };

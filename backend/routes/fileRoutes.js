const express = require('express');
const path = require('path');
const fs = require('fs');
const multer = require('multer');
const { authenticate } = require('../middleware/auth');
const { asyncHandler } = require('../lib/asyncHandler');
const { AppError } = require('../lib/errors');
const { saveUpload } = require('../services/fileStorageService');
const { env } = require('../lib/env');

const router = express.Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 10 * 1024 * 1024
  }
});

router.post(
  '/upload',
  authenticate,
  upload.single('file'),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      throw new AppError('File is required', 422);
    }

    const saved = await saveUpload(req.file, req.body.folder || 'general');
    res.status(201).json(saved);
  })
);

// Authenticated file download — replaces public static serving
router.get(
  '/download/:filepath',
  authenticate,
  asyncHandler(async (req, res) => {
    const objectKey = req.params.filepath;
    if (!objectKey) throw new AppError('File path is required', 400);

    // Prevent path traversal
    const safePath = path.normalize(objectKey).replace(/^(\.\.(\/|\\|$))+/, '');
    const absolutePath = path.join(env.FILE_STORAGE_ROOT, safePath);
    const resolvedPath = path.resolve(absolutePath);

    if (!resolvedPath.startsWith(path.resolve(env.FILE_STORAGE_ROOT))) {
      throw new AppError('Access denied', 403);
    }

    if (!fs.existsSync(resolvedPath)) {
      throw new AppError('File not found', 404);
    }

    res.sendFile(resolvedPath);
  })
);

module.exports = router;

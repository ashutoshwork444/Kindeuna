const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const { env } = require('../lib/env');

function sanitizeFilename(filename) {
  return filename.replace(/[^a-zA-Z0-9._-]/g, '-');
}

async function ensureStoragePath(folder = '') {
  const targetFolder = path.join(env.FILE_STORAGE_ROOT, folder);
  await fs.mkdir(targetFolder, { recursive: true });
  return targetFolder;
}

async function saveUpload(file, folder = 'general') {
  const targetFolder = await ensureStoragePath(folder);
  const objectKey = path.posix.join(
    folder,
    `${Date.now()}-${crypto.randomUUID()}-${sanitizeFilename(file.originalname)}`
  );
  const absolutePath = path.join(env.FILE_STORAGE_ROOT, objectKey);

  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, file.buffer);

  return {
    objectKey,
    absolutePath,
    fileName: file.originalname,
    mimeType: file.mimetype,
    sizeBytes: file.size,
    publicUrl: `/storage/${objectKey}`
  };
}

module.exports = { saveUpload };

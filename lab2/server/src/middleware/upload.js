import crypto from 'node:crypto';
import path from 'node:path';
import multer from 'multer';
import { config } from '../config.js';
import { HttpError } from '../errors.js';

const storage = multer.diskStorage({
  destination: (req, file, callback) => callback(null, config.uploadDir),
  filename: (req, file, callback) => {
    const extension = path.extname(file.originalname).toLowerCase();
    callback(null, `${crypto.randomUUID()}${extension}`);
  },
});

const fileFilter = (req, file, callback) => {
  if (config.allowedMimeTypes.includes(file.mimetype)) {
    return callback(null, true);
  }
  callback(
    new HttpError(415, 'Неподдерживаемый формат файла', [
      {
        field: 'image',
        message: 'Разрешены только изображения JPEG, PNG и WebP',
      },
    ]),
  );
};

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: config.maxFileSize },
});

/**
 * POST/PUT принимают либо JSON, либо multipart/form-data с полем image.
 */
export const parseBody = (req, res, next) => {
  if (req.is('multipart/form-data')) {
    return upload.single('image')(req, res, next);
  }
  next();
};

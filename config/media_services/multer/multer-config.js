
const multer = require('multer');
const { MAX_MEDIA_UPLOAD_BYTES } = require('../media_upload_limits');
const storage = multer.memoryStorage(); // Stores file in memory as a buffer
const upload = multer({
  storage,
  limits: { fileSize: MAX_MEDIA_UPLOAD_BYTES },
});

const withUploadErrorsHandled = (middleware) => (req, res, next) => {
  middleware(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === "LIMIT_FILE_SIZE";
      return res.status(tooLarge ? 413 : 400).json({
        title: tooLarge ? "Media Too Large" : "Invalid Media Upload",
        message: tooLarge
          ? "Each media file must be no larger than 500 MB"
          : "The media upload could not be processed",
      });
    }
    return next(error);
  });
};

module.exports = {
  single: (fieldName) => withUploadErrorsHandled(upload.single(fieldName)),
  fields: (fields) => withUploadErrorsHandled(upload.fields(fields)),
};
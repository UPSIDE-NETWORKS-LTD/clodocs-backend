const multer = require("multer");
const {
  MAX_CHAT_MEDIA_BYTES,
  allowedMimeTypes,
} = require("./chat_media");

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_CHAT_MEDIA_BYTES, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      return callback(new Error("Choose a JPEG, PNG, or WebP image or an audio recording."));
    }
    return callback(null, true);
  },
});

const uploadChatMedia = (req, res, next) => {
  upload.single("file")(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError) {
      const tooLarge = error.code === "LIMIT_FILE_SIZE";
      return res.status(tooLarge ? 413 : 400).json({
        title: tooLarge ? "Media Too Large" : "Invalid Media Upload",
        message: tooLarge
          ? "Chat images and voice messages must be no larger than 15 MB."
          : "Upload a single chat media file.",
      });
    }
    return res.status(400).json({
      title: "Unsupported Media",
      message: error.message,
    });
  });
};

module.exports = uploadChatMedia;

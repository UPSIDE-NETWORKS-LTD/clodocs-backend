const router = require("express").Router();
const chatAccessTokenValidator = require("../../middleware/chat_access_token_validator");
const chatController = require("./appointment_chat_controller");
const chatMediaController = require("./appointment_chat_media_controller");
const uploadChatMedia = require("./chat_media_upload");

router.post(
  "/appointments/:appointmentID/media",
  chatAccessTokenValidator,
  uploadChatMedia,
  chatMediaController.uploadMedia
);

router.get(
  "/appointments/:appointmentID/room",
  chatAccessTokenValidator,
  chatController.getRoom
);
router.get(
  "/appointments/:appointmentID/messages",
  chatAccessTokenValidator,
  chatController.getMessages
);

module.exports = router;

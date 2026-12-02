const router = require("express").Router();
const chatAccessTokenValidator = require("../../middleware/chat_access_token_validator");
const chatController = require("./appointment_chat_controller");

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

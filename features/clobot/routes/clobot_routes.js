const express = require("express");
const router = express.Router();
const PateintAccessTokenValidator = require("../../../middleware/patient_access_token_validator");
const messageController = require("../controller/clobot_controller");

router.post(
  "/new-conversation",
  PateintAccessTokenValidator,
  messageController.createConversation
);
router.post(
  "/messages",
  PateintAccessTokenValidator,
  messageController.postMessage
);
router.get(
  "/conversations/:conversationId",
  PateintAccessTokenValidator,
  messageController.getConversation
);
router.get(
  "/all-conversations",
  PateintAccessTokenValidator,
  messageController.getUserConversations
);

router.delete(
  "/delete-conversation",
  PateintAccessTokenValidator,
  messageController.deleteConversation
);

module.exports = router;

const { Conversation, Message } = require("../model/clobot_message_model");
const { v4 } = require("uuid");
const Patient = require("../../patients/model/patient_model");

const createConversation = async (req, res) => {
  try {
    const { title = "New Conversation" } = req.body;

    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });

    if (!patient) {
      res.status(400).json({
        title: "LOgin Required",
        message: "You are expected to login before accessing this route",
      });
    } else {
      const conversation = new Conversation({
        conversationId: v4(),
        userId: patient.clodocsID,
        title,
      });

      const saveConversation = await conversation.save();

      if (!saveConversation) {
        res.status(400).json({
          success: false,
          title: "Unable To Save Conversation",
          message: "Sorry, but we are unable to save this conversation",
        });
      } else {
        res.status(201).json({
          success: true,
          conversationId: conversation.conversationId,
          title: conversation.title,
          createdAt: conversation.createdAt,
        });
      }
    }
  } catch (error) {
    res.status(500).json({ error: "Internal server error" });
  }
};

const postMessage = async (req, res) => {
  try {
    const { conversationId, content, role = "user", metadata = {} } = req.body;

    // Validate request body
    if (!req.patient?.clodocsID) {
      return res.status(401).json({
        success: false,
        error: {
          title: "Authentication Required",
          message: "Valid patient authentication is required",
        },
      });
    }

    // Validate content
    if (
      !content ||
      typeof content !== "string" ||
      content.trim().length === 0
    ) {
      return res.status(400).json({
        success: false,
        error: "Message content is required and must be a non-empty string",
      });
    }

    // Validate role
    const validRoles = ["user", "assistant", "system"];
    if (!validRoles.includes(role)) {
      return res.status(400).json({
        success: false,
        error: `Invalid role. Must be one of: ${validRoles.join(", ")}`,
      });
    }

    // Validate metadata is an object
    if (metadata && (typeof metadata !== "object" || Array.isArray(metadata))) {
      return res.status(400).json({
        success: false,
        error: "Metadata must be an object",
      });
    }

    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });
    if (!patient) {
      return res.status(404).json({
        success: false,
        error: {
          title: "Patient Not Found",
          message: "The authenticated patient record was not found",
        },
      });
    }

    const userId = patient.clodocsID;
    let conversation;

    // Handle new conversation case
    if (!conversationId) {
      const title =
        content.length > 30 ? `${content.substring(0, 30)}...` : content;

      conversation = new Conversation({
        conversationId: v4(),
        userId,
        title,
        createdAt: new Date(),
        updatedAt: new Date(),
      });

      await conversation.save();
    }
    // Handle existing conversation case
    else {
      conversation = await Conversation.findOne({
        conversationId,
        userId,
      });

      if (!conversation) {
        return res.status(404).json({
          success: false,
          error: {
            title: "Conversation Not Found",
            message:
              "The requested conversation was not found or doesn't belong to this user",
          },
        });
      }

      // Update conversation timestamp
      conversation.updatedAt = new Date();
      await conversation.save();
    }

    // Create and save the message
    const message = new Message({
      messageId: v4(),
      conversationId: conversation.conversationId,
      userId,
      role,
      content: content.trim(),
      metadata,
      tokens: Math.ceil(content.length / 4), // Simple token estimation
      createdAt: new Date(),
    });

    await message.save();

    // Prepare response data
    const responseData = {
      success: true,
      data: {
        message: {
          messageId: message.messageId,
          conversationId: message.conversationId,
          role: message.role,
          content: message.content,
          createdAt: message.createdAt,
          tokens: message.tokens,
          metadata: message.metadata,
        },
        conversation: {
          conversationId: conversation.conversationId,
          title: conversation.title,
          createdAt: conversation.createdAt,
          updatedAt: conversation.updatedAt,
        },
      },
    };

    return res.status(201).json(responseData);
  } catch (error) {
    console.error("Error posting message:", error);

    // Handle specific errors
    if (error.name === "ValidationError") {
      return res.status(400).json({
        success: false,
        error: {
          title: "Validation Error",
          message: error.message,
          details: error.errors,
        },
      });
    }

    if (error.name === "MongoError" && error.code === 11000) {
      return res.status(409).json({
        success: false,
        error: {
          title: "Duplicate Entry",
          message: "A message or conversation with this ID already exists",
        },
      });
    }

    // Generic server error
    return res.status(500).json({
      success: false,
      error: {
        title: "Server Error",
        message: "An unexpected error occurred while processing your message",
        ...(process.env.NODE_ENV === "development" && { stack: error.stack }),
      },
    });
  }
};

const getConversation = async (req, res) => {
  try {
    const { conversationId } = req.params;
    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message: "You are expected to login before proceeding",
      });
    } else {
      if (!conversationId) {
        res.status(404).json({
          title: "Conversation ID Required",
          message:
            "Please be sure to provide your conversation ID to be able to access the conversation",
        });
      } else {
        // Verify conversation exists and belongs to user
        const conversation = await Conversation.findOne({
          conversationId,
          userId: patient.clodocsID,
        });

        if (!conversation) {
          res.status(404).json({
            title: "Conversation Not Found",
            message: "The conversation you are looking for was not found",
          });
        } else {
          // Get all messages for this conversation, sorted by creation time
          const messages = await Message.find({ conversationId })
            .sort({ createdAt: 1 })
            .select("-__v -_id -updatedAt");

          res.status(200).json({
            success: true,
            conversation: {
              conversationId: conversation.conversationId,
              title: conversation.title,
              createdAt: conversation.createdAt,
              updatedAt: conversation.updatedAt,
            },
            data: messages,
          });
        }
      }
    }
  } catch (error) {
    console.error("Error getting conversation:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

// Get all conversations for a user
const getUserConversations = async (req, res) => {
  try {
    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });

    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message: "You are expected to login before proceeding",
      });
    } else {
      const conversations = await Conversation.find({
        userId: patient.clodocsID,
      })
        .sort({ updatedAt: -1 })
        .select("conversationId title createdAt updatedAt");

      res.status(200).json({
        success: true,
        data: conversations,
      });
    }
  } catch (error) {
    console.error("Error getting user conversations:", error);
    res.status(500).json({ error: "Internal server error" });
  }
};

const deleteConversation = async (req, res) => {
  try {
    const { conversationId } = req.body;
    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message: "You are expected to login before accessing this route",
      });
    } else {
      const conversation = await Conversation.findOne({
        conversationId: conversationId,
      });

      if (!conversation) {
        res.status(404).json({
          title: "Conversation Not Found",
          message: "The conversation you are trying to delete was not founs",
        });
      } else {
        const deleteUserConversation = await Conversation.findOneAndDelete({
          conversationId: conversation.conversationId,
          userId: patient.clodocsID,
        });
        if (!deleteUserConversation) {
          res.status(400).json({
            title: "Delete Failed",
            message:
              "Sorry, but we were unable to delete this conversation please try again later.",
          });
        } else {
          res.status(200).json({
            title: "Conversation Deleted Successfully",
            message: "You ave successfully deleted this conversation",
          });
        }
      }
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

module.exports = {
  getUserConversations,
  createConversation,
  postMessage,
  getConversation,
  deleteConversation,
};

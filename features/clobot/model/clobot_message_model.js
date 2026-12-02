const mongoose = require("mongoose");

const conversationSchema = new mongoose.Schema({
  conversationId: {
    type: String,
    required: true,
  },
  title: {
    type: String,
    default: "New Conversation",
  },
  userId: {
    type: String,
    required: true,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

const messageSchema = new mongoose.Schema(
  {
    messageId: {
      type: String,
      required: true,
    },
    conversationId: {
      type: String,
    },
    userId: {
      type: String,
      required: true,
      index: true,
    },
    role: {
      type: String,
      required: true,
      enum: ["user", "assistant", "system"],
    },
    content: {
      type: String,
      required: true,
    },
    tokens: {
      type: Number,
      default: 0,
    },
    isStreaming: {
      type: Boolean,
      default: false,
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Indexes for better performance
messageSchema.index({ conversationId: 1, createdAt: 1 });
messageSchema.index({ userId: 1, createdAt: 1 });

// Virtual to populate conversation details if needed
messageSchema.virtual("conversation", {
  ref: "Conversation",
  localField: "conversationId",
  foreignField: "conversationId",
  justOne: true,
});

const Conversation = mongoose.model("Conversation", conversationSchema);
const Message = mongoose.model("Message", messageSchema);

module.exports = { Conversation, Message };

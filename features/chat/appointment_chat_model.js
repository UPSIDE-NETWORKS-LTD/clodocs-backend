const mongoose = require("mongoose");

const appointmentChatRoomSchema = new mongoose.Schema(
  {
    roomID: {
      type: String,
      required: true,
      unique: true,
    },
    appointmentID: {
      type: String,
      required: true,
      unique: true,
    },
    patientID: {
      type: String,
      required: true,
    },
    doctorID: {
      type: String,
      required: true,
    },
    startsAt: {
      type: Date,
      required: true,
    },
    endsAt: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ["scheduled", "open", "awaiting_extension", "closed"],
      default: "scheduled",
    },
    extensionOptionsMinutes: {
      type: [Number],
      default: [],
    },
  },
  { timestamps: true }
);

const appointmentChatMessageSchema = new mongoose.Schema(
  {
    messageID: {
      type: String,
      required: true,
      unique: true,
    },
    roomID: {
      type: String,
      required: true,
      index: true,
    },
    appointmentID: {
      type: String,
      required: true,
      index: true,
    },
    clientMessageID: {
      type: String,
      maxlength: 100,
    },
    senderID: {
      type: String,
      required: true,
    },
    senderRole: {
      type: String,
      enum: ["patient", "doctor"],
      required: true,
    },
    senderName: {
      type: String,
    },
    content: {
      type: String,
      default: "",
      maxlength: 4000,
    },
    messageType: {
      type: String,
      enum: ["text", "image", "voice"],
      default: "text",
    },
    mediaURL: {
      type: String,
      maxlength: 2048,
    },
    mediaPublicID: {
      type: String,
      maxlength: 255,
    },
    mediaMimeType: {
      type: String,
      maxlength: 100,
    },
    durationMs: {
      type: Number,
      min: 0,
      max: 300000,
    },
    replyTo: {
      messageID: { type: String, maxlength: 100 },
      senderName: { type: String, maxlength: 120 },
      content: { type: String, maxlength: 300 },
      messageType: { type: String, enum: ["text", "image", "voice"] },
      mediaURL: { type: String, maxlength: 2048 },
    },
  },
  { timestamps: true }
);

appointmentChatMessageSchema.index({ roomID: 1, createdAt: 1, _id: 1 });
appointmentChatMessageSchema.index(
  { appointmentID: 1, senderID: 1, clientMessageID: 1 },
  {
    unique: true,
    partialFilterExpression: { clientMessageID: { $type: "string" } },
  }
);

module.exports = {
  AppointmentChatMessage: mongoose.model(
    "appointment_chat_messages",
    appointmentChatMessageSchema
  ),
  AppointmentChatRoom: mongoose.model(
    "appointment_chat_rooms",
    appointmentChatRoomSchema
  ),
};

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
      enum: ["scheduled", "open", "closed"],
      default: "scheduled",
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
      required: true,
      maxlength: 4000,
    },
  },
  { timestamps: true }
);

appointmentChatMessageSchema.index({ roomID: 1, createdAt: 1, _id: 1 });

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

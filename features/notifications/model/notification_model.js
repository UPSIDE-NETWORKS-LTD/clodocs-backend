const mongoose = require("mongoose");

const notificationModel = new mongoose.Schema(
  {
    notificationID: {
      type: String,
      required: true,
    },
    //only if there is an appointment
    appointmentID: {
      type: String,
    },
    recipient: {
      type: String,
      required: true,
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: [
        "appointmentNotifications",
        "accountNotifications",
        "emailNotifications",
        "newBookNotification",
      ],
      required: true,
    },
    image: {
      type: String,
    },
    isRead: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("notifications", notificationModel);

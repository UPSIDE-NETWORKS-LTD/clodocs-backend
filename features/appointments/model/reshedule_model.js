const mongoose = require("mongoose");

const rescheduleModel = new mongoose.Schema(
  {
    requestID: {
      type: String,
    },
    appointmentID: {
      type: String,
    },
    requestedTime: {
      type: String,
    },
    requestedDate: {
      type: String,
    },
    reason: {
      type: String,
    },
    requester: {
      type: String,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    reviewedBy: {
      type: String,
    },
    reviewedAt: {
      type: Date,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("rescheduls", rescheduleModel);

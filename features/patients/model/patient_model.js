const mongoose = require("mongoose");

const pateintModel = new mongoose.Schema(
  {
    clodocsID: {
      type: String,
    },
    patientID: {
      type: String,
      unique: true,
    },
    firstName: {
      type: String,
    },
    lastName: {
      type: String,
    },
    otherNames: {
      type: String,
    },
    phoneNumber: {
      type: String,
    },
    email: {
      type: String,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
    },
    password: {
      type: String,
    },
    profileImage: {
      type: String,
    },
    dob: {
      type: String,
    },
    gender: {
      type: String,
    },
    nationality: {
      type: String,
    },
    state: {
      type: String,
    },
    city: {
      type: String,
    },
    country: {
      type: String,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    isEmailValid: {
      type: Boolean,
      default: false,
    },
    notificationSettings: {
      appointmentNotifications: {
        type: Boolean,
        default: true,
      },
      accountNotifications: {
        type: Boolean,
        default: true,
      },
      emailNotifications: {
        type: Boolean,
        default: false,
      },
      newBookNotification: {
        type: Boolean,
        default: false,
      },
    },
    supportedLanguage: {
      type: String,
    },
    isDailyVitalsTaken: {
      type: Boolean,
    },
    isVendor: {
      type: Boolean,
      default: false,
    },

    //for OTPs
    otpCode: { type: String },
    otpExpires: { type: Date },
  },
  { timestamps: true }
);
module.exports = mongoose.model("patients", pateintModel);

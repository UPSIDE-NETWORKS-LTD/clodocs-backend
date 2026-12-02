const mongoose = require("mongoose");

const pateintsReview = new mongoose.Schema(
  {
    clodocsID: {
      type: String,
    },
    message: {
      type: String,
    },
    star: {
      type: String,
    },
    viewedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const appointmentAvailability = new mongoose.Schema(
  {
    day: {
      type: String,
    },
    open: {
      type: Date,
    },
    close: {
      type: Date,
    },
    slots: {
      type: [Date],
    },
    slotDurationMinutes: {
      type: Number,
      enum: [15, 30, 45, 60],
    },
  },
  { timestamps: false, _id: false }
);

const docotrsProfileView = new mongoose.Schema(
  {
    clodocsID: {
      type: String,
    },
    viewedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const doctorModel = new mongoose.Schema(
  {
    clodocsID: {
      type: String,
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
    title: {
      type: [String],
    },
    email: {
      type: String,
    },
    googleId: {
      type: String,
      unique: true,
      sparse: true,
    },
    gender: {
      type: String,
    },
    dob: {
      type: String,
    },
    phoneNumber: {
      type: String,
    },
    password: {
      type: String,
    },
    profileImage: {
      type: String,
    },
    nationality: {
      type: String,
    },
    country: {
      type: String,
    },
    state: {
      type: String,
    },
    city: {
      type: String,
    },
    professionalCategory: {
      type: String,
    },
    yearsOfExperience: {
      type: String,
    },
    experties: {
      type: String,
    },
    conditionsTreadted: {
      type: [String],
    },
    bioGraphy: {
      type: String,
    },
    licenseInsurer: {
      type: String,
    },
    practiceLicenseNumber: {
      type: String,
    },
    anyOtherDocuments: {
      type: [String],
    },
    univercityAttended: {
      type: [String],
    },
    cirtificateObtainedAndYear: {
      type: [String],
    },
    certificateUpload: {
      type: [String],
    },
    ownsAPrivateClinic: {
      type: Boolean,
      default: false,
    },
    privateClinicOrHospital: {
      type: [String],
    },
    hospitalAddress: {
      type: [String],
    },
    daysAndTimeOfConsultation: {
      type: [appointmentAvailability],
    },
    isOnLeave: {
      type: Boolean,
      default: false,
    },
    leaveDurationStart: {
      type: String,
    },
    leaveDurationEnd: {
      type: String,
    },
    accessPoint: {
      type: String,
    },
    serviceFee: {
      type: String,
    },
    availableBalance: {
      type: String,
    },
    isApproved: {
      type: Boolean,
      default: false,
    },
    isEmailVerified: {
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
        default: true,
      },
    },
    reviews: [pateintsReview],
    profileView: [docotrsProfileView],
    //for OTPs
    otpCode: { type: String },
    otpExpires: { type: Date },
    isVendor: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("doctors", doctorModel);

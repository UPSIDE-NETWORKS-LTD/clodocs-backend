const mongoose = require("mongoose");

const appointmentSchema = new mongoose.Schema({
  clodocsID: {
    type: String,
  },
  appointmentID: {
    type: String,
    unique: true,
  },
  slotReservationKey: {
    type: String,
    unique: true,
    sparse: true,
    select: false,
  },
  paymentReference: {
    type: String,
  },
  paymentAmount: {
    type: Number,
  },
  durationMinutes: {
    type: Number,
    default: 60,
    min: 1,
  },
  patient: {
    clodocsID: {
      type: String,
    },
    patientID: {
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
    profileImage: {
      type: String,
    },
    email: {
      type: String,
    },
    age: {
      type: String,
    },
    gender: {
      type: String,
    },
    phoneNumber: {
      type: String,
    },
    location: {
      type: String,
    },
  },
  illnessDescription: {
    type: String,
  },
  pasExperience: {
    type: String,
  },
  medicalUploads: {
    type: [String],
  },
  isMe: {
    type: Boolean,
    default: true,
  },
  isPhysical: {
    type: Boolean,
    default: false,
  },
  doctor: {
    clodocsID: {
      type: String,
    },
    title: {
      type: [String],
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
    profileImage: {
      type: String,
    },
    nationality: {
      type: String,
    },
    professionalCategory: {
      type: String,
    },
    experties: {
      type: String,
    },
    serviceFee: {
      type: String,
    },
    email: {
      type: String,
    },
  },
  date: Date,
  status: {
    type: String,
    default: "upcoming",
    enum: ["upcoming", "completed", "cancelled", "missed", "pending_payment"],
  },
});

module.exports = mongoose.model("appointments", appointmentSchema);

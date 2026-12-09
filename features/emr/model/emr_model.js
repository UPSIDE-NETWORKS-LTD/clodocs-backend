const mongoose = require("mongoose");

const medicalHistoryModel = new mongoose.Schema(
  {
    condition: {
      type: String, // Condition diagnosed (e.g., Diabetes, Asthma)
    },
    diagnosisDate: {
      type: Date, // When the condition was diagnosed
    },
    treatment: {
      type: String, // Treatment prescribed (e.g., Medication, Surgery)
    },
    status: {
      type: String,
      enum: ["Ongoing", "Resolved", "Chronic"],
      default: "Ongoing",
    },
    medications: [
      {
        name: {
          type: String,
        },
        dosage: {
          type: String,
        },
        prescribedDate: {
          type: Date,
        },
        endDate: {
          type: Date,
        },
      },
    ],
    notes: {
      type: String,
    },
    reportImages: {
      type: [String],
      default: [],
    },
    recordedBy: {
      role: {
        type: String,
        enum: ["patient", "doctor"],
      },
      id: {
        type: String,
      },
    },
    appointmentID: {
      type: String,
    },
  },
  { timestamps: true }
);

const doctorAccessModel = new mongoose.Schema(
  {
    requestID: {
      type: String,
      required: true,
    },
    doctorID: {
      type: String,
      required: true,
    },
    doctorName: {
      type: String,
    },
    appointmentID: {
      type: String,
    },
    status: {
      type: String,
      enum: ["requested", "granted", "denied", "revoked"],
      default: "requested",
    },
    requestedAt: {
      type: Date,
      default: Date.now,
    },
    respondedAt: {
      type: Date,
    },
  },
  { _id: false }
);

const auditEntryModel = new mongoose.Schema(
  {
    actorID: {
      type: String,
      required: true,
    },
    actorRole: {
      type: String,
      enum: ["patient", "doctor"],
      required: true,
    },
    action: {
      type: String,
      required: true,
    },
    appointmentID: {
      type: String,
    },
    at: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const medicalRecordSchema = new mongoose.Schema(
  {
    clodocsID: {
      type: String,
    },
    emrID: {
      type: String,
      unique: true,
    },
    patientID: {
      type: String,
      unique: true,
    },
    patientInfo: {
      firstName: {
        type: String,
      },
      lastName: {
        type: String,
      },
      otherNames: {
        type: String,
      },
      dob: {
        type: Date,
      },
      gender: {
        type: String,
      },
      passPort: {
        type: String,
      },
    },
    contactInfo: {
      phoneNumber: {
        type: String,
      },
      email: {
        type: String,
      },
      address: {
        type: String,
      },
    },
    medicalHistory: [medicalHistoryModel],
    allergies: [
      {
        substance: {
          type: String, // Allergic substance (e.g., Penicillin, Peanuts)
        },
        reaction: {
          type: String, // Reaction to the substance (e.g., Rash, Swelling)
        },
        severity: {
          type: String,
          enum: ["Mild", "Moderate", "Severe"],
          default: "Moderate",
        },
      },
    ],
    appointments: [
      {
        appointmentID: {
          type: String,
        },
        date: {
          type: Date,
        },
        doctor: {
          type: String,
        },
        notes: {
          type: String, // Any notes related to the appointment
        },
        status: {
          type: String,
          enum: ["Scheduled", "Completed", "Cancelled"],
          default: "Scheduled",
        },
      },
    ],
    emergencyContact: {
      name: {
        type: String,
      },
      relationship: {
        type: String,
      },
      phoneNumber: {
        type: String,
      },
    },
    insuranceDetails: {
      provider: {
        type: String,
      },
      policyNumber: {
        type: String,
      },
      coverage: {
        type: String, // Type of coverage (e.g., Full, Partial)
      },
    },
    doctorAccess: {
      type: [doctorAccessModel],
      default: [],
    },
    auditTrail: {
      type: [auditEntryModel],
      default: [],
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("emrs", medicalRecordSchema);

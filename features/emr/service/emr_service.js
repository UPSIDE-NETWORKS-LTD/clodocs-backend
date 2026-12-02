const { v4 } = require("uuid");
const EMR = require("../model/emr_model");

const createPatientEmr = (patient) => {
  const parsedDob = patient.dob ? new Date(patient.dob) : null;
  const dob =
    parsedDob && !Number.isNaN(parsedDob.getTime()) ? parsedDob : undefined;

  return {
    clodocsID: v4(),
    emrID: `EMR-${v4()}`,
    patientID: patient.patientID,
    patientInfo: {
      firstName: patient.firstName,
      lastName: patient.lastName,
      otherNames: patient.otherNames,
      dob,
      gender: patient.gender,
    },
    contactInfo: {
      phoneNumber: patient.phoneNumber,
      email: patient.email,
      address: [patient.city, patient.state, patient.country]
        .filter(Boolean)
        .join(", "),
    },
    medicalHistory: [],
    allergies: [],
    appointments: [],
    emergencyContact: {},
    insuranceDetails: {},
    doctorAccess: [],
    auditTrail: [],
  };
};

const ensurePatientEmr = async (patient) => {
  try {
    return await EMR.findOneAndUpdate(
      { patientID: patient.patientID },
      { $setOnInsert: createPatientEmr(patient) },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    return EMR.findOne({ patientID: patient.patientID });
  }
};

const appendAuditEntry = async (emrID, entry) =>
  EMR.updateOne(
    { emrID },
    { $push: { auditTrail: { $each: [entry], $slice: -500 } } }
  );

module.exports = { appendAuditEntry, ensurePatientEmr };

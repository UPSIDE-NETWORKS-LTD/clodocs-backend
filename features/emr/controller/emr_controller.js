const { v4 } = require("uuid");
const Patient = require("../../patients/model/patient_model");
const Doctor = require("../../doctors/model/doctors_model");
const Appointment = require("../../appointments/model/appointment_model");
const NotificationController = require("../../notifications/controller/notification_controller");
const EMR = require("../model/emr_model");
const {
  appendAuditEntry,
  ensurePatientEmr,
} = require("../service/emr_service");
const {
  hasMedicalHistoryContent,
  isValidReportImages,
} = require("../report_images");

const PATIENT_INFO_FIELDS = [
  "firstName",
  "lastName",
  "otherNames",
  "dob",
  "gender",
  "passPort",
];
const CONTACT_INFO_FIELDS = ["phoneNumber", "email", "address"];
const EMERGENCY_CONTACT_FIELDS = ["name", "relationship", "phoneNumber"];
const INSURANCE_FIELDS = ["provider", "policyNumber", "coverage"];

const hasObjectBody = (req) =>
  req.body && typeof req.body === "object" && !Array.isArray(req.body);

const sendError = (res, error) => {
  const status =
    error.statusCode ||
    (error.name === "ValidationError" || error.name === "CastError"
      ? 400
      : error.code === 11000
        ? 409
        : 500);
  return res.status(status).json({
    title: status === 500 ? "Server Error" : "Invalid Request",
    message:
      status === 500 ? "Unable to process the EMR request." : error.message,
  });
};

const appendAllowedFields = (updates, source, prefix, allowedFields) => {
  if (source === undefined) return;
  if (!source || typeof source !== "object" || Array.isArray(source)) {
    const error = new Error(`${prefix} must be an object.`);
    error.statusCode = 400;
    throw error;
  }
  for (const field of allowedFields) {
    if (Object.prototype.hasOwnProperty.call(source, field)) {
      updates[`${prefix}.${field}`] = source[field];
    }
  }
};

const pushAuditEntry = (emr, entry) => {
  emr.auditTrail.push(entry);
  if (emr.auditTrail.length > 500) {
    emr.auditTrail.splice(0, emr.auditTrail.length - 500);
  }
};

const notifyAppointmentChatOfEmrAccess = (req, access) => {
  if (!access.appointmentID) return;
  const io = req.app.get("io");
  if (!io) return;
  const request = typeof access.toObject === "function"
    ? access.toObject()
    : access;
  const payload = {
    appointmentID: access.appointmentID,
    request,
  };
  io.to(`appointment:${access.appointmentID}`).emit(
    "appointment:record_access",
    payload
  );
  io.to(`appointment:waiting:${access.appointmentID}`).emit(
    "appointment:record_access",
    payload
  );
};

const getPatientForRequest = (req) =>
  Patient.findOne({ clodocsID: req.patient.clodocsID });

const getPatientEmr = async (req, res) => {
  try {
    const patient = await getPatientForRequest(req);
    if (!patient) {
      return res.status(404).json({
        title: "Patient Not Found",
        message: "The authenticated patient could not be found.",
      });
    }
    const emr = await ensurePatientEmr(patient);
    await appendAuditEntry(emr.emrID, {
      actorID: patient.clodocsID,
      actorRole: "patient",
      action: "patient_view",
    });
    return res.status(200).json({
      title: "Success",
      emr,
      accessGranted: true,
      canEdit: true,
      accessSource: "patient_grant",
    });
  } catch (error) {
    return sendError(res, error);
  }
};

const updatePatientEmr = async (req, res) => {
  try {
    if (!hasObjectBody(req)) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "The request body must be an object.",
      });
    }
    const patient = await getPatientForRequest(req);
    if (!patient) {
      return res.status(404).json({
        title: "Patient Not Found",
        message: "The authenticated patient could not be found.",
      });
    }
    const emr = await ensurePatientEmr(patient);
    const updates = {};
    appendAllowedFields(
      updates,
      req.body.patientInfo,
      "patientInfo",
      PATIENT_INFO_FIELDS
    );
    appendAllowedFields(
      updates,
      req.body.contactInfo,
      "contactInfo",
      CONTACT_INFO_FIELDS
    );
    appendAllowedFields(
      updates,
      req.body.emergencyContact,
      "emergencyContact",
      EMERGENCY_CONTACT_FIELDS
    );
    appendAllowedFields(
      updates,
      req.body.insuranceDetails,
      "insuranceDetails",
      INSURANCE_FIELDS
    );
    if (req.body.allergies !== undefined) {
      if (
        !Array.isArray(req.body.allergies) ||
        req.body.allergies.length > 100 ||
        req.body.allergies.some(
          (allergy) =>
            !allergy ||
            typeof allergy !== "object" ||
            Array.isArray(allergy) ||
            typeof allergy.substance !== "string" ||
            !allergy.substance.trim() ||
            (allergy.reaction !== undefined &&
              typeof allergy.reaction !== "string") ||
            !["Mild", "Moderate", "Severe"].includes(
              allergy.severity || "Moderate"
            )
        )
      ) {
        return res.status(400).json({
          title: "Invalid Input",
          message:
            "allergies must contain valid entries with a substance and valid severity.",
        });
      }
      updates.allergies = req.body.allergies.map((allergy) => ({
        substance: allergy.substance,
        reaction: allergy.reaction,
        severity: allergy.severity,
      }));
    }
    if (Object.keys(updates).length === 0) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "Provide at least one supported EMR field to update.",
      });
    }

    const updatedEmr = await EMR.findOneAndUpdate(
      { patientID: patient.patientID },
      {
        $set: updates,
        $push: {
          auditTrail: {
            $each: [
              {
                actorID: patient.clodocsID,
                actorRole: "patient",
                action: "patient_update",
              },
            ],
            $slice: -500,
          },
        },
      },
      { new: true, runValidators: true }
    );
    return res.status(200).json({
      title: "Success",
      message: "Your EMR information has been updated.",
      emr: updatedEmr,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

const addPatientMedicalHistory = async (req, res) => {
  try {
    if (!hasObjectBody(req)) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "The request body must be an object.",
      });
    }
    const patient = await getPatientForRequest(req);
    if (!patient) {
      return res.status(404).json({
        title: "Patient Not Found",
        message: "The authenticated patient could not be found.",
      });
    }
    const { records, appointmentID } = req.body;
    const medicalHistory = Array.isArray(records) ? records : [req.body];
    if (
      medicalHistory.length === 0 ||
      medicalHistory.length > 20 ||
      medicalHistory.some(
        (record) =>
          !record ||
          typeof record !== "object" ||
          !hasMedicalHistoryContent(record) ||
          !isValidReportImages(record.reportImages)
      )
    ) {
      return res.status(400).json({
        title: "Invalid Input",
        message:
          "Provide 1 to 20 medical history records with a condition, notes, or treatment.",
      });
    }

    if (appointmentID) {
      const appointment = await Appointment.findOne({
        appointmentID,
        "patient.clodocsID": patient.clodocsID,
      });
      if (!appointment) {
        return res.status(404).json({
          title: "Appointment Not Found",
          message: "The appointment does not belong to this patient.",
        });
      }
    }
    const emr = await ensurePatientEmr(patient);
    const newRecords = medicalHistory.map((record) => ({
      condition: record.condition,
      diagnosisDate: record.diagnosisDate,
      treatment: record.treatment,
      status: record.status || "Ongoing",
      medications: record.medications,
      notes: record.notes,
      reportImages: record.reportImages,
      appointmentID,
      recordedBy: { role: "patient", id: patient.clodocsID },
    }));
    const updatedEmr = await EMR.findOneAndUpdate(
      { emrID: emr.emrID },
      {
        $push: {
          medicalHistory: { $each: newRecords },
          auditTrail: {
            $each: [
              {
                actorID: patient.clodocsID,
                actorRole: "patient",
                action: "patient_add_medical_history",
                appointmentID,
              },
            ],
            $slice: -500,
          },
        },
      },
      { new: true, runValidators: true }
    );
    return res.status(201).json({
      title: "Success",
      message: "Medical history has been added to your EMR.",
      medicalHistory: updatedEmr.medicalHistory,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

const requestPatientEmrAccess = async (req, res) => {
  try {
    if (!hasObjectBody(req)) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "The request body must be an object.",
      });
    }
    const doctor = await Doctor.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctor Not Found",
        message: "The authenticated doctor could not be found.",
      });
    }
    if (!doctor.isApproved) {
      return res.status(403).json({
        title: "Doctor Approval Required",
        message: "Only approved doctors may request access to patient EMRs.",
      });
    }
    const { patientID, patientClodocsID, appointmentID } = req.body;
    if (!patientID && !patientClodocsID) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "patientID or patientClodocsID is required.",
      });
    }
    const patient = await Patient.findOne({
      $or: [
        ...(patientID ? [{ patientID }] : []),
        ...(patientClodocsID ? [{ clodocsID: patientClodocsID }] : []),
      ],
    });
    if (!patient) {
      return res.status(404).json({
        title: "Patient Not Found",
        message: "Provide a valid patientID or patientClodocsID.",
      });
    }

    const appointment = await Appointment.findOne({
      ...(appointmentID ? { appointmentID } : {}),
      "patient.clodocsID": patient.clodocsID,
      "doctor.clodocsID": doctor.clodocsID,
      status: { $in: ["upcoming", "completed", "missed"] },
    });
    if (!appointment) {
      return res.status(403).json({
        title: "Clinical Relationship Required",
        message:
          "You can request EMR access only for a patient with an appointment with you.",
      });
    }

    const emr = await ensurePatientEmr(patient);
    const existing = emr.doctorAccess.find(
      (access) =>
        access.doctorID === doctor.clodocsID &&
        ["requested", "granted"].includes(access.status)
    );
    if (existing) {
      return res.status(409).json({
        title: existing.status === "granted" ? "Access Already Granted" : "Request Pending",
        message:
          existing.status === "granted"
            ? "You already have access to this patient's EMR."
            : "Your EMR access request is awaiting the patient's decision.",
      });
    }

    const accessRequest = {
      requestID: v4(),
      doctorID: doctor.clodocsID,
      doctorName: `${doctor.firstName || ""} ${doctor.lastName || ""}`.trim(),
      appointmentID: appointment.appointmentID,
      status: "requested",
      requestedAt: new Date(),
    };
    emr.doctorAccess.push(accessRequest);
    pushAuditEntry(emr, {
      actorID: doctor.clodocsID,
      actorRole: "doctor",
      action: "doctor_requested_access",
      appointmentID: appointment.appointmentID,
    });
    await emr.save();
    notifyAppointmentChatOfEmrAccess(req, accessRequest);
    await NotificationController.addPatientNotification({
      clodocsID: patient.clodocsID,
      title: "Doctor Requested EMR Access",
      message: `${accessRequest.doctorName} requested access to your medical record.`,
      type: "appointmentNotifications",
      image: doctor.profileImage,
    });
    return res.status(201).json({
      title: "Access Requested",
      request: accessRequest,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

const getPatientEmrAccessRequests = async (req, res) => {
  try {
    const patient = await getPatientForRequest(req);
    if (!patient) {
      return res.status(404).json({
        title: "Patient Not Found",
        message: "The authenticated patient could not be found.",
      });
    }
    const emr = await ensurePatientEmr(patient);
    return res.status(200).json({
      title: "Success",
      requests: emr.doctorAccess,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

const respondToEmrAccessRequest = async (req, res) => {
  try {
    if (!hasObjectBody(req)) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "The request body must be an object.",
      });
    }
    const patient = await getPatientForRequest(req);
    if (!patient) {
      return res.status(404).json({
        title: "Patient Not Found",
        message: "The authenticated patient could not be found.",
      });
    }
    const { action } = req.body;
    if (!["grant", "deny", "revoke"].includes(action)) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "action must be grant, deny, or revoke.",
      });
    }
    const emr = await EMR.findOne({ patientID: patient.patientID });
    const access = emr && emr.doctorAccess.find(
      (item) => item.requestID === req.params.requestID
    );
    if (!access) {
      return res.status(404).json({
        title: "Access Request Not Found",
        message: "The EMR access request could not be found.",
      });
    }
    if (
      (action === "grant" || action === "deny") &&
      access.status !== "requested"
    ) {
      return res.status(409).json({
        title: "Request Already Handled",
        message: "Only pending access requests can be granted or denied.",
      });
    }
    if (action === "revoke" && access.status !== "granted") {
      return res.status(409).json({
        title: "Access Not Granted",
        message: "Only granted EMR access can be revoked.",
      });
    }

    access.status =
      action === "grant" ? "granted" : action === "deny" ? "denied" : "revoked";
    access.respondedAt = new Date();
    pushAuditEntry(emr, {
      actorID: patient.clodocsID,
      actorRole: "patient",
      action: `patient_${action}_doctor_access`,
      appointmentID: access.appointmentID,
    });
    await emr.save();
    notifyAppointmentChatOfEmrAccess(req, access);
    const doctor = await Doctor.findOne({ clodocsID: access.doctorID });
    if (doctor) {
      await NotificationController.addDoctorNotification({
        clodocsID: doctor.clodocsID,
        title: `EMR Access ${action === "grant" ? "Granted" : action === "deny" ? "Denied" : "Revoked"}`,
        message: `The patient ${action === "grant" ? "granted" : action === "deny" ? "denied" : "revoked"} your EMR access request.`,
        type: "appointmentNotifications",
        image: patient.profileImage,
      });
    }
    return res.status(200).json({
      title: "Success",
      request: access,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

const getDoctorPatientEmr = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    const patient = await Patient.findOne({
      $or: [
        { patientID: req.params.patientID },
        { clodocsID: req.params.patientID },
      ],
    });
    if (!doctor || !patient) {
      return res.status(404).json({
        title: "Record Not Found",
        message: "The doctor or patient record could not be found.",
      });
    }
    if (!doctor.isApproved) {
      return res.status(403).json({
        title: "Doctor Approval Required",
        message: "Only approved doctors may view patient EMRs.",
      });
    }
    const emr = await EMR.findOne({ patientID: patient.patientID });
    const hasAccess =
      emr &&
      emr.doctorAccess.some(
        (access) =>
          access.doctorID === doctor.clodocsID && access.status === "granted"
      );
    if (!hasAccess) {
      return res.status(403).json({
        title: "Access Not Granted",
        message: "The patient must grant you access to view this EMR.",
      });
    }
    await appendAuditEntry(emr.emrID, {
      actorID: doctor.clodocsID,
      actorRole: "doctor",
      action: "doctor_view",
    });
    return res.status(200).json({ title: "Success", emr });
  } catch (error) {
    return sendError(res, error);
  }
};

const addDoctorMedicalHistory = async (req, res) => {
  try {
    if (!hasObjectBody(req)) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "The request body must be an object.",
      });
    }
    const doctor = await Doctor.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    const patient = await Patient.findOne({
      $or: [
        { patientID: req.params.patientID },
        { clodocsID: req.params.patientID },
      ],
    });
    if (!doctor || !patient) {
      return res.status(404).json({
        title: "Record Not Found",
        message: "The doctor or patient record could not be found.",
      });
    }
    if (!doctor.isApproved) {
      return res.status(403).json({
        title: "Doctor Approval Required",
        message: "Only approved doctors may update patient EMRs.",
      });
    }
    const emr = await EMR.findOne({ patientID: patient.patientID });
    const hasAccess =
      emr &&
      emr.doctorAccess.some(
        (access) =>
          access.doctorID === doctor.clodocsID && access.status === "granted"
      );
    if (!hasAccess) {
      return res.status(403).json({
        title: "Access Not Granted",
        message: "The patient must grant you access before you can update this EMR.",
      });
    }

    const records = Array.isArray(req.body.records)
      ? req.body.records
      : [req.body.record || req.body];
    if (
      records.length === 0 ||
      records.length > 20 ||
      records.some(
        (record) =>
          !record ||
          typeof record !== "object" ||
          !hasMedicalHistoryContent(record) ||
          !isValidReportImages(record.reportImages)
      )
    ) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "Provide 1 to 20 valid medical history records.",
      });
    }

    const { appointmentID } = req.body;
    if (appointmentID) {
      const appointment = await Appointment.findOne({
        appointmentID,
        "patient.clodocsID": patient.clodocsID,
        "doctor.clodocsID": doctor.clodocsID,
      });
      if (!appointment) {
        return res.status(404).json({
          title: "Appointment Not Found",
          message: "The appointment does not belong to this doctor and patient.",
        });
      }
    }
    const newRecords = records.map((record) => ({
      condition: record.condition,
      diagnosisDate: record.diagnosisDate,
      treatment: record.treatment,
      status: record.status || "Ongoing",
      medications: record.medications,
      notes: record.notes,
      reportImages: record.reportImages,
      appointmentID,
      recordedBy: { role: "doctor", id: doctor.clodocsID },
    }));
    const updatedEmr = await EMR.findOneAndUpdate(
      { emrID: emr.emrID },
      {
        $push: {
          medicalHistory: { $each: newRecords },
          auditTrail: {
            $each: [
              {
                actorID: doctor.clodocsID,
                actorRole: "doctor",
                action: "doctor_add_medical_history",
                appointmentID,
              },
            ],
            $slice: -500,
          },
        },
      },
      { new: true, runValidators: true }
    );
    return res.status(201).json({
      title: "Success",
      message: "The patient's medical record has been updated.",
      medicalHistory: updatedEmr.medicalHistory,
    });
  } catch (error) {
    return sendError(res, error);
  }
};

module.exports = {
  addDoctorMedicalHistory,
  addPatientMedicalHistory,
  getDoctorPatientEmr,
  getPatientEmr,
  getPatientEmrAccessRequests,
  requestPatientEmrAccess,
  respondToEmrAccessRequest,
  updatePatientEmr,
};

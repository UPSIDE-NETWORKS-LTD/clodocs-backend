const RescheduleRequest = require("../model/reshedule_model");
const Patient = require("../../patients/model/patient_model");
const Doctor = require("../../doctors/model/doctors_model");
const Appointment = require("../model/appointment_model");
const {
  getChatWindow,
  updateChatRoomSchedule,
} = require("../../chat/appointment_chat_service");
const NotificationController = require("../../notifications/controller/notification_controller");
const {
  findAppointmentConflict,
  getAppointmentDurationMinutes,
  getAppointmentReservationKey,
  isAppointmentWithinAvailability,
  parseRequestedAppointmentDate,
} = require("../model/appointment_availability");
const { v4 } = require("uuid");

const requestReschedule = async (req, res) => {
  try {
    const {
      reason,
      requestedTime,
      requestedDate,
      appointmentID,
      appointmentId,
    } = req.body;
    const requestedAppointmentID = appointmentID || appointmentId;
    if (!requestedAppointmentID) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "appointmentID is required.",
      });
    }
    const patient = await Patient.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      return res.status(404).json({
        title: "Patient Not Found",
        message: "You must be logged in to request a reschedule.",
      });
    }

    const appointment = await Appointment.findOne({
      appointmentID: requestedAppointmentID,
      "patient.clodocsID": patient.clodocsID,
      status: "upcoming",
    });
    if (!appointment) {
      return res.status(404).json({
        title: "Appointment Not Found",
        message: "The appointment does not exist or cannot be rescheduled.",
      });
    }

    const doctor = await Doctor.findOne({
      clodocsID: appointment.doctor.clodocsID,
    });
    const targetDate = parseRequestedAppointmentDate(
      requestedDate,
      requestedTime
    );
    if (
      !doctor ||
      !targetDate ||
      targetDate.getTime() <= Date.now() ||
      doctor.isOnLeave ||
      !isAppointmentWithinAvailability(
        targetDate,
        doctor.daysAndTimeOfConsultation
      )
    ) {
      return res.status(400).json({
        title: "Appointment Unavailable",
        message: "The requested time is outside the doctor's available slots.",
      });
    }

    const durationMinutes = getAppointmentDurationMinutes(
      targetDate,
      doctor.daysAndTimeOfConsultation
    );
    const conflict = await findAppointmentConflict(Appointment, {
      doctorID: doctor.clodocsID,
      appointmentDate: targetDate,
      durationMinutes,
      excludeAppointmentID: appointment.appointmentID,
    });
    if (conflict) {
      return res.status(409).json({
        title: "Appointment Unavailable",
        message: "The requested appointment slot has already been booked.",
      });
    }
    const patientConflict = await findAppointmentConflict(Appointment, {
      patientID: appointment.patient.clodocsID,
      appointmentDate: targetDate,
      durationMinutes,
      excludeAppointmentID: appointment.appointmentID,
    });
    if (patientConflict) {
      return res.status(409).json({
        title: "Appointment Unavailable",
        message: "You already have an appointment at the requested time.",
      });
    }

    const newRequest = await RescheduleRequest.create({
      requestID: v4(),
      appointmentID: appointment.appointmentID,
      requestedDate: targetDate.toISOString(),
      requestedTime,
      reason,
      requester: patient.patientID,
      status: "pending",
    });
    return res.status(201).json({
      title: "Request Sent",
      message: "Your reschedule request has been sent to the doctor.",
      data: newRequest,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: error.message,
    });
  }
};

const getAllPatientRescheduledAppointments = async (req, res) => {
  try {
    const patient = await Patient.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      return res.status(404).json({
        title: "Patient Not Found",
        message: "You must be logged in to view reschedule requests.",
      });
    }

    const rescheduleRequests = await RescheduleRequest.find({
      requester: patient.patientID,
    });
    return res.status(200).json({
      title: "Success",
      data: rescheduleRequests,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: error.message,
    });
  }
};

const getDoctorRescheduleRequests = async (req, res) => {
  try {
    const doctor = await Doctor.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctor Not Found",
        message: "You must be logged in as a doctor.",
      });
    }
    const appointments = await Appointment.find({
      "doctor.clodocsID": doctor.clodocsID,
    }).select("appointmentID");
    const appointmentIDs = appointments.map(
      (appointment) => appointment.appointmentID
    );
    const requests = await RescheduleRequest.find({
      appointmentID: { $in: appointmentIDs },
      $or: [{ status: "pending" }, { status: { $exists: false } }],
    });
    return res.status(200).json({
      title: "Success",
      data: requests,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: error.message,
    });
  }
};

const respondToRescheduleRequest = async (req, res) => {
  try {
    const { requestID, action } = req.body;
    if (!requestID || !["approve", "reject"].includes(action)) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "requestID and action (approve or reject) are required.",
      });
    }

    const doctor = await Doctor.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctor Not Found",
        message: "You must be logged in as a doctor.",
      });
    }
    const request = await RescheduleRequest.findOne({
      requestID,
      $or: [{ status: "pending" }, { status: { $exists: false } }],
    });
    if (!request) {
      return res.status(404).json({
        title: "Request Not Found",
        message: "The reschedule request does not exist or was already handled.",
      });
    }
    const appointment = await Appointment.findOne({
      appointmentID: request.appointmentID,
      "doctor.clodocsID": doctor.clodocsID,
      status: "upcoming",
    });
    if (!appointment) {
      return res.status(404).json({
        title: "Appointment Not Found",
        message: "The appointment does not exist or cannot be rescheduled.",
      });
    }

    if (action === "approve") {
      const targetDate = parseRequestedAppointmentDate(
        request.requestedDate,
        request.requestedTime
      );
      if (
        !targetDate ||
        targetDate.getTime() <= Date.now() ||
        doctor.isOnLeave ||
        !isAppointmentWithinAvailability(
          targetDate,
          doctor.daysAndTimeOfConsultation
        )
      ) {
        return res.status(400).json({
          title: "Appointment Unavailable",
          message: "The requested time is no longer within your availability.",
        });
      }

      const durationMinutes = getAppointmentDurationMinutes(
        targetDate,
        doctor.daysAndTimeOfConsultation
      );
      const conflict = await findAppointmentConflict(Appointment, {
        doctorID: doctor.clodocsID,
        appointmentDate: targetDate,
        durationMinutes,
        excludeAppointmentID: appointment.appointmentID,
      });
      if (conflict) {
        return res.status(409).json({
          title: "Appointment Unavailable",
          message: "The requested appointment slot has already been booked.",
        });
      }
      const patientConflict = await findAppointmentConflict(Appointment, {
        patientID: appointment.patient.clodocsID,
        appointmentDate: targetDate,
        durationMinutes,
        excludeAppointmentID: appointment.appointmentID,
      });
      if (patientConflict) {
        return res.status(409).json({
          title: "Appointment Unavailable",
          message: "The patient already has an appointment at the requested time.",
        });
      }
      appointment.date = targetDate;
      appointment.slotReservationKey = getAppointmentReservationKey(
        doctor.clodocsID,
        targetDate
      );
      appointment.durationMinutes = durationMinutes;
      await appointment.save();
      await updateChatRoomSchedule(appointment);
      const io = req.app.get("io");
      if (io) {
        const { startsAt, endsAt } = getChatWindow(appointment);
        const payload = {
          appointmentID: appointment.appointmentID,
          startsAt,
          endsAt,
        };
        io.to(`appointment:${appointment.appointmentID}`).emit(
          "appointment:chat_rescheduled",
          payload
        );
        io.to(`appointment:waiting:${appointment.appointmentID}`).emit(
          "appointment:chat_rescheduled",
          payload
        );
      }
    }

    request.status = action === "approve" ? "approved" : "rejected";
    request.reviewedBy = doctor.clodocsID;
    request.reviewedAt = new Date();
    await request.save();
    await NotificationController.addPatientNotification({
      clodocsID: appointment.patient.clodocsID,
      title:
        action === "approve"
          ? "Reschedule Request Approved"
          : "Reschedule Request Declined",
      message:
        action === "approve"
          ? "Your appointment has been rescheduled."
          : "Your reschedule request was declined.",
      type: "appointmentNotifications",
      image: doctor.profileImage,
    });
    return res.status(200).json({
      title: action === "approve" ? "Request Approved" : "Request Rejected",
      data: request,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        title: "Appointment Unavailable",
        message: "The requested appointment slot has already been booked.",
      });
    }
    return res.status(500).json({
      title: "Server Error",
      message: error.message,
    });
  }
};

module.exports = {
  requestReschedule,
  getAllPatientRescheduledAppointments,
  getDoctorRescheduleRequests,
  respondToRescheduleRequest,
};

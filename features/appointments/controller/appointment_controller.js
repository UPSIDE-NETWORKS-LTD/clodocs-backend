const PatientModel = require("../../patients/model/patient_model");
const DoctorModel = require("../../doctors/model/doctors_model");
const AppointmentModel = require("../model/appointment_model");
const PatientNotificationController = require("../../notifications/controller/notification_controller");
const PatientNotificationModel = require("../../notifications/model/notification_model");
const Mailer = require("../../../config/mailer_config");
const Wallet = require("../../payment/model/wallet_model");
const paymentController = require("../../payment/controller/payment_controller");
const TransactionModel = require("../../payment/transaction/model/transaction_model");

const APPOINTMENT_SERVICE_FEE_NAIRA = 100;

const ensureCompanyWallet = async () => {
  let companyWallet = await Wallet.findOne({
    patientID: "CLODOCS_COMPANY",
  });
  if (!companyWallet) {
    companyWallet = await Wallet.create({
      patientID: "CLODOCS_COMPANY",
      clodocsID: "CLODOCS_COMPANY",
      accountType: "company",
      balance: 0,
      currency: "NGN",
    });
  }
  return companyWallet;
};
const {
  findAppointmentConflict,
  getDoctorAppointmentSlots,
  generateAppointmentSlots,
  getAppointmentDurationMinutes,
  getDoctorAppointmentExtensionOptions,
  getAppointmentReservationKey,
  isAppointmentWithinAvailability,
  parseRequestedAppointmentDate,
} = require("../model/appointment_availability");
const {
  closeAppointmentChatRoom,
  extendAppointmentChatRoom,
  getChatWindow,
  updateChatRoomSchedule,
} = require("../../chat/appointment_chat_service");

const { v4 } = require("uuid");
const cron = require("node-cron");

function generateAppointmentID() {
  return `APT-${v4()}`;
}

const closeAndBroadcastAppointmentChatRoom = async (
  appointmentID,
  io,
  endsAt
) => {
  await closeAppointmentChatRoom(appointmentID);
  if (!io) return;

  const roomName = `appointment:${appointmentID}`;
  const waitingRoomName = `appointment:waiting:${appointmentID}`;
  const payload = { appointmentID, endsAt };
  io.to(roomName).emit("appointment:chat_closed", payload);
  io.to(waitingRoomName).emit("appointment:chat_closed", payload);
  await io.in(roomName).socketsLeave(roomName);
  await io.in(waitingRoomName).socketsLeave(waitingRoomName);
};

const bookAppointment = async (req, res) => {
  try {
    const {
      illnessDescription,
      pasExperience,
      isMe,
      doctorId,
      date,
      fullName,
      age,
      gender,
      phoneNumber,
      medicalUploads,
      isPhysical,
      email,
      location,
      charges,
      paymentMethod = "DEMO",
    } = req.body;
    const isBookingForSelf = isMe !== false;

    const appointmentDate = new Date(date);
    if (
      Number.isNaN(appointmentDate.getTime()) ||
      appointmentDate.getTime() <= Date.now()
    ) {
      return res.status(400).json({
        message: "A valid future appointment date is required.",
      });
    }

    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    const doctor = await DoctorModel.findOne({ clodocsID: doctorId });
    if (!patient || !doctor) {
      return res.status(404).json({ message: "Patient or Doctor not found" });
    }
    if (!doctor.isApproved) {
      return res.status(403).json({
        title: "Doctor Unavailable",
        message: "Appointments can only be booked with approved doctors.",
      });
    }
    if (
      !isBookingForSelf &&
      (!fullName || !age || !gender || !phoneNumber || !email || !location)
    ) {
      return res
        .status(400)
        .json({ message: "All third-party details must be provided." });
    }
    if (
      doctor.isOnLeave ||
      !isAppointmentWithinAvailability(
        appointmentDate,
        doctor.daysAndTimeOfConsultation
      )
    ) {
      return res.status(400).json({
        title: "Appointment Unavailable",
        message: "The selected time is outside the doctor's available slots.",
      });
    }
    if (
      paymentMethod !== "DEMO" &&
      (!Number.isFinite(Number(charges)) || Number(charges) <= 0)
    ) {
      return res.status(400).json({
        title: "Invalid Charges",
        message: "A valid appointment charge is required.",
      });
    }
    if (!["DEMO", "BALANCE", "CARD"].includes(paymentMethod)) {
      return res.status(400).json({
        title: "Invalid Payment Method",
        message: "paymentMethod must be DEMO, BALANCE, or CARD.",
      });
    }
    const appointmentFee = Number(charges);
    const totalAppointmentAmount =
      paymentMethod === "DEMO"
        ? 0
        : appointmentFee + APPOINTMENT_SERVICE_FEE_NAIRA;
    const amountInKobo = Math.round(totalAppointmentAmount * 100);

    const durationMinutes = getAppointmentDurationMinutes(
      appointmentDate,
      doctor.daysAndTimeOfConsultation
    );
    const conflictingAppointment = await findAppointmentConflict(
      AppointmentModel,
      {
        doctorID: doctor.clodocsID,
        appointmentDate,
        durationMinutes,
      }
    );
    if (conflictingAppointment) {
      return res.status(409).json({
        title: "Appointment Unavailable",
        message: "This appointment slot has already been booked.",
      });
    }

    const patientConflict = await findAppointmentConflict(AppointmentModel, {
      patientID: patient.clodocsID,
      appointmentDate,
      durationMinutes,
    });
    if (patientConflict) {
      return res.status(409).json({
        title: "Appointment Failed",
        message: "You already have an appointment at this time.",
      });
    }

    const appointmentID = generateAppointmentID();
    let patientWallet = null;

    if (paymentMethod === "BALANCE") {
      patientWallet = await Wallet.findOne({
        patientID: patient.patientID,
      });
      if (!patientWallet) {
        return res.status(404).json({ message: "Wallet not found for this patient" });
      }
      if (patientWallet.balance < totalAppointmentAmount) {
        return res.status(400).json({
          title: "Insufficient Funds",
          message: "Your wallet balance is too low for this transaction.",
        });
      }
    }

    const newAppointment = new AppointmentModel({
      clodocsID: v4(),
      appointmentID,
      patient: {
        clodocsID: patient.clodocsID,
        patientID: patient.patientID,
        firstName: isBookingForSelf ? patient.firstName : fullName,
        lastName: isBookingForSelf ? patient.lastName : "",
        otherNames: isBookingForSelf ? patient.otherNames : "",
        profileImage: isBookingForSelf ? patient.profileImage : "",
        email: isBookingForSelf ? patient.email : email,
        age: isBookingForSelf ? patient.dob : age,
        gender: isBookingForSelf ? patient.gender : gender,
        phoneNumber: isBookingForSelf ? patient.phoneNumber : phoneNumber,
        location: isBookingForSelf ? "" : location,
      },
      doctor: {
        clodocsID: doctor.clodocsID,
        title: doctor.title,
        firstName: doctor.firstName,
        lastName: doctor.lastName,
        otherNames: doctor.otherNames,
        profileImage: doctor.profileImage,
        nationality: doctor.nationality,
        professionalCategory: doctor.professionalCategory,
        experties: doctor.experties,
        serviceFee: doctor.serviceFee,
        email: doctor.email,
      },
      date: appointmentDate,
      slotReservationKey: getAppointmentReservationKey(
        doctor.clodocsID,
        appointmentDate
      ),
      durationMinutes,
      illnessDescription,
      pasExperience,
      medicalUploads,
      status: paymentMethod === "DEMO" ? "upcoming" : "pending_payment",
      paymentAmount:
        paymentMethod === "CARD" ? amountInKobo : undefined,
      isMe: isBookingForSelf,
      isPhysical,
    });
    await newAppointment.save();

    let transactionData = null;
    let responseTitle = "Appointment Booked";
    let responseMessage = "Your appointment has been booked.";

    if (paymentMethod === "DEMO") {
      responseTitle = "Demo Booking Successful";
      responseMessage =
        "Your appointment is confirmed. No payment has been collected.";
      await PatientNotificationController.addPatientNotification({
        clodocsID: patient.clodocsID,
        title: "Appointment Scheduled Successfully",
        message: `You have scheduled an appointment with ${doctor.title} ${doctor.firstName}`,
        type: "appointmentNotifications",
        image: doctor.profileImage,
      });
      await PatientNotificationController.addDoctorNotification({
        clodocsID: doctor.clodocsID,
        title: "New Appointment",
        message: `${patient.firstName} has booked an appointment with you.`,
        type: "appointmentNotifications",
        image: patient.profileImage,
      });
    } else if (paymentMethod === "BALANCE") {
      try {
        await patientWallet.withdraw(totalAppointmentAmount);
        const companyWallet = await ensureCompanyWallet();
        companyWallet.balance += APPOINTMENT_SERVICE_FEE_NAIRA;
        await companyWallet.save();
        await TransactionModel.create({
          walletID: patientWallet._id,
          type: "debit",
          amount: totalAppointmentAmount,
          reference: `appointment-${appointmentID}-wallet`,
          description: `Appointment payment (includes ₦${APPOINTMENT_SERVICE_FEE_NAIRA} service fee)`,
          paymentMethod: "other",
          metadata: { appointmentID, serviceFee: APPOINTMENT_SERVICE_FEE_NAIRA },
        });
        await TransactionModel.create({
          walletID: companyWallet._id,
          type: "credit",
          amount: APPOINTMENT_SERVICE_FEE_NAIRA,
          reference: `appointment-${appointmentID}-service-fee`,
          description: "Clodocs appointment service fee",
          paymentMethod: "wallet",
          metadata: { appointmentID },
        });
        const doctorWallet = await Wallet.findOne({
          clodocsID: doctor.clodocsID,
        });
        if (doctorWallet) {
          doctorWallet.balance += appointmentFee;
          await doctorWallet.save();
          await TransactionModel.create({
            walletID: doctorWallet._id,
            type: "credit",
            amount: appointmentFee,
            reference: `appointment-${appointmentID}-doctor-wallet`,
            description: "Appointment consultation payment",
            paymentMethod: "wallet",
            metadata: { appointmentID, doctorClodocsID: doctor.clodocsID },
          });
        }
      } catch (error) {
        newAppointment.status = "cancelled";
        newAppointment.slotReservationKey = undefined;
        await newAppointment.save();
        if (error.message === "Insufficient funds") {
          return res.status(400).json({
            title: "Insufficient Funds",
            message: "Your wallet balance is too low for this transaction.",
          });
        }
        throw error;
      }
      newAppointment.status = "upcoming";
      await newAppointment.save();
      await PatientNotificationController.addPatientNotification({
        clodocsID: patient.clodocsID,
        title: "Appointment Scheduled Successfully",
        message: `You have scheduled an appointment with ${doctor.title} ${doctor.firstName}`,
        type: "appointmentNotifications",
        image: doctor.profileImage,
      });
      await PatientNotificationController.addDoctorNotification({
        clodocsID: doctor.clodocsID,
        title: "New Appointment",
        message: `${patient.firstName} has booked an appointment with you.`,
        type: "appointmentNotifications",
        image: patient.profileImage,
      });
    } else {
      let paymentResult;
      try {
        paymentResult = await paymentController.chargeCardService(
          patient.email,
          amountInKobo,
          {
            appointmentID,
            clodocsID: patient.clodocsID,
            purpose: "appointment_payment",
            serviceFee: APPOINTMENT_SERVICE_FEE_NAIRA,
          }
        );
      } catch (error) {
        newAppointment.status = "cancelled";
        newAppointment.slotReservationKey = undefined;
        await newAppointment.save();
        throw error;
      }
      if (!paymentResult.success) {
        newAppointment.status = "cancelled";
        newAppointment.slotReservationKey = undefined;
        await newAppointment.save();
        return res.status(paymentResult.status || 502).json({
          title: "Payment Initialization Failed",
          message: paymentResult.error || paymentResult.message,
        });
      }
      if (
        !paymentResult.data ||
        !paymentResult.data.data ||
        !paymentResult.data.data.reference
      ) {
        newAppointment.status = "cancelled";
        newAppointment.slotReservationKey = undefined;
        await newAppointment.save();
        return res.status(502).json({
          title: "Payment Initialization Failed",
          message: "The payment provider did not return a payment reference.",
        });
      }
      newAppointment.paymentReference = paymentResult.data.data.reference;
      await newAppointment.save();
      transactionData = paymentResult.data;
      responseTitle = "Payment Initiated";
      responseMessage = "Please complete payment to confirm appointment.";
    }

    return res.status(201).json({
      title: responseTitle,
      message: responseMessage,
      paymentData: transactionData,
      appointmentId: newAppointment.appointmentID,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        title: "Appointment Unavailable",
        message: "This appointment slot has already been booked.",
      });
    }
    return res.status(500).json({ message: error.message });
  }
};

// Background task to update appointment status
cron.schedule("0 6,18 * * *", async () => {
  try {
    const now = new Date();
    const appointmentsToCheck = await AppointmentModel.find({
      date: { $lt: now },
      status: "upcoming",
    }).select("appointmentID date durationMinutes");
    const missedAppointmentIDs = appointmentsToCheck
      .filter(
        (appointment) =>
          appointment.date.getTime() +
            (Number(appointment.durationMinutes) || 60) * 60 * 1000 <=
          now.getTime()
      )
      .map((appointment) => appointment.appointmentID);
    if (missedAppointmentIDs.length > 0) {
      await AppointmentModel.updateMany(
        { appointmentID: { $in: missedAppointmentIDs }, status: "upcoming" },
        { $set: { status: "missed" }, $unset: { slotReservationKey: 1 } }
      );
    }
  } catch (error) {
    console.error("Error updating missed appointments:", error.message);
  }
});

const cancelAppointment = async (req, res) => {
  try {
    const appointmentId = req.body.appointmentId || req.body.appointmentID;
    if (!appointmentId) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "appointmentId is required.",
      });
    }
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctor Not Found",
        message: "The authenticated doctor could not be found.",
      });
    }
    const appointment = await AppointmentModel.findOne({
      $or: [{ appointmentID: appointmentId }, { clodocsID: appointmentId }],
      "doctor.clodocsID": doctor.clodocsID,
      status: { $in: ["upcoming", "pending_payment"] },
    });

    if (!appointment) {
      return res.status(404).json({
        title: "Cancellation Failed",
        message: "Appointment not found or already completed/canceled.",
      });
    } else {
      appointment.status = "cancelled";
      appointment.slotReservationKey = undefined;
      const updateStatus = await appointment.save();
      if (updateStatus) {
        await closeAndBroadcastAppointmentChatRoom(
          appointment.appointmentID,
          req.app.get("io")
        );
        return res.status(200).json({
          title: "Appointment Canceled",
          message: "Your appointment has been successfully canceled.",
        });
      } else {
        return res.status(500).json({
          title: "Unable To Cancel Appointment",
          message:
            "Sorry, we were unable to cancel this appointment, please try again later or contact our customer care to help get the issue fixed. Thnak You.",
        });
      }
    }
  } catch (error) {
    res
      .status(500)
      .json({ title: "Server Error", message: `Server Error: ${error}` });
  }
};

const PatientCancelAppointment = async (req, res) => {
  try {
    const appointmentId = req.body.appointmentId || req.body.appointmentID;
    if (!appointmentId) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "appointmentId is required.",
      });
    }
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      return res.status(404).json({
        title: "Patient Not Found",
        message: "The authenticated patient could not be found.",
      });
    }
    const appointment = await AppointmentModel.findOne({
      $or: [{ appointmentID: appointmentId }, { clodocsID: appointmentId }],
      "patient.clodocsID": patient.clodocsID,
      status: { $in: ["upcoming", "pending_payment"] },
    });

    if (!appointment) {
      return res.status(404).json({
        title: "Cancellation Failed",
        message: "Appointment not found or already completed/cancelled.",
      });
    } else {
      appointment.status = "cancelled";
      appointment.slotReservationKey = undefined;
      const updateStatus = await appointment.save();
      if (updateStatus) {
        await closeAndBroadcastAppointmentChatRoom(
          appointment.appointmentID,
          req.app.get("io")
        );
        return res.status(200).json({
          title: "Appointment Cancelled",
          message: "Your appointment has been successfully cancelled.",
        });
      } else {
        return res.status(500).json({
          title: "Unable To Cancel Appointment",
          message:
            "Sorry, we were unable to cancel this appointment, please try again later or contact our customer care to help get the issue fixed. Thnak You.",
        });
      }
    }
  } catch (error) {
    res
      .status(500)
      .json({ title: "Server Error", message: `Server Error: ${error}` });
  }
};

const completeAppointment = async (req, res) => {
  try {
    const appointmentId = req.body.appointmentID || req.body.appointmentId;
    if (!appointmentId) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "appointmentID is required.",
      });
    }

    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctor Not Found",
        message: "The authenticated doctor could not be found.",
      });
    }

    const appointment = await AppointmentModel.findOne({
      $or: [{ appointmentID: appointmentId }, { clodocsID: appointmentId }],
      "doctor.clodocsID": doctor.clodocsID,
      status: { $in: ["upcoming", "missed"] },
    });
    if (!appointment) {
      return res.status(404).json({
        title: "Appointment Not Found",
        message: "The appointment does not exist or is already finalized.",
      });
    }

    const startsAt = new Date(appointment.date).getTime();
    if (!Number.isFinite(startsAt) || startsAt > Date.now()) {
      return res.status(400).json({
        title: "Appointment Not Started",
        message: "An appointment can only be completed after its scheduled start.",
      });
    }

    appointment.status = "completed";
    appointment.slotReservationKey = undefined;
    await appointment.save();

    const endsAt = new Date(
      startsAt + (Number(appointment.durationMinutes) || 60) * 60 * 1000
    );
    await closeAndBroadcastAppointmentChatRoom(
      appointment.appointmentID,
      req.app.get("io"),
      endsAt
    );
    await PatientNotificationController.addPatientNotification({
      clodocsID: appointment.patient.clodocsID,
      title: "Appointment Completed",
      message: `Your appointment with Dr. ${doctor.firstName} has been marked as completed.`,
      type: "appointmentNotifications",
      image: doctor.profileImage,
    });
    return res.status(200).json({
      title: "Appointment Completed",
      message: "The appointment has been marked as completed.",
      appointment,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Unable to complete the appointment: ${error.message}`,
    });
  }
};

const extendAppointment = async (req, res) => {
  try {
    const appointmentId = req.body.appointmentID || req.body.appointmentId;
    const extensionMinutes = Number(req.body.extensionMinutes);
    if (
      !appointmentId ||
      !Number.isInteger(extensionMinutes) ||
      extensionMinutes <= 0 ||
      extensionMinutes % 15 !== 0
    ) {
      return res.status(400).json({
        title: "Invalid Input",
        message:
          "appointmentID and an extensionMinutes value in 15-minute increments are required.",
      });
    }

    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctor Not Found",
        message: "The authenticated doctor could not be found.",
      });
    }
    const appointment = await AppointmentModel.findOne({
      appointmentID: appointmentId,
      "doctor.clodocsID": doctor.clodocsID,
      status: "upcoming",
    });
    if (!appointment) {
      return res.status(404).json({
        title: "Appointment Not Found",
        message: "The appointment does not exist or is no longer active.",
      });
    }

    const extensionOptions = await getDoctorAppointmentExtensionOptions({
      AppointmentModel,
      doctor,
      appointment,
    });
    if (!extensionOptions.includes(extensionMinutes)) {
      return res.status(409).json({
        title: "Extension Unavailable",
        message:
          "That extension is no longer available. The doctor’s schedule or bookings have changed.",
        extensionOptions,
      });
    }

    const previousDuration = Number(appointment.durationMinutes) || 60;
    const updatedAppointment = await AppointmentModel.findOneAndUpdate(
      {
        appointmentID: appointment.appointmentID,
        "doctor.clodocsID": doctor.clodocsID,
        status: "upcoming",
        durationMinutes: appointment.durationMinutes,
      },
      { $set: { durationMinutes: previousDuration + extensionMinutes } },
      { new: true, runValidators: true }
    );
    if (!updatedAppointment) {
      return res.status(409).json({
        title: "Appointment Updated",
        message:
          "The appointment changed while the extension was being confirmed. Please review the updated appointment.",
      });
    }

    const roomUpdate = await extendAppointmentChatRoom(updatedAppointment);
    if (roomUpdate.modifiedCount !== 1) {
      await AppointmentModel.updateOne(
        {
          appointmentID: updatedAppointment.appointmentID,
          status: "upcoming",
          durationMinutes: previousDuration + extensionMinutes,
        },
        { $set: { durationMinutes: previousDuration } }
      );
      return res.status(409).json({
        title: "Chat Extension Expired",
        message:
          "The appointment chat is no longer waiting for an extension decision.",
      });
    }

    const { startsAt, endsAt } = getChatWindow(updatedAppointment);
    const io = req.app.get("io");
    if (io) {
      io.to(`appointment:${updatedAppointment.appointmentID}`).emit(
        "appointment:chat_extended",
        {
          appointmentID: updatedAppointment.appointmentID,
          extensionMinutes,
          startsAt,
          endsAt,
        }
      );
    }
    await PatientNotificationController.addPatientNotification({
      clodocsID: updatedAppointment.patient.clodocsID,
      title: "Appointment Extended",
      message: `Your doctor extended the appointment by ${extensionMinutes} minutes.`,
      type: "appointmentNotifications",
      image: doctor.profileImage,
    });
    return res.status(200).json({
      title: "Appointment Extended",
      message: `The appointment has been extended by ${extensionMinutes} minutes.`,
      appointment: updatedAppointment,
      startsAt,
      endsAt,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        title: "Extension Unavailable",
        message: "The extension conflicts with another appointment.",
      });
    }
    return res.status(500).json({
      title: "Server Error",
      message: `Unable to extend the appointment: ${error.message}`,
    });
  }
};

//get all patient upcoming appointment
const patientUpcomingAppointments = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message:
          "Please you are required to login before you can access this feature",
      });
    } else {
      const appointments = await AppointmentModel.find({
        "patient.clodocsID": patient.clodocsID,
        status: { $in: ["upcoming", "pending_payment"] },
      });
      res.status(200).json({
        title: "Success",
        appointments: appointments,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//get all patient cancelled appointment
const patientCancelledAppointments = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message:
          "Please you are required to login before you can access this feature",
      });
    } else {
      const appointments = await AppointmentModel.find({
        "patient.clodocsID": patient.clodocsID,
        status: "cancelled",
      });
      res.status(200).json({
        title: "Success",
        appointments: appointments,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//get all patient completed appointment
const patientCompletedAppointments = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message:
          "Please you are required to login before you can access this feature",
      });
    } else {
      const appointments = await AppointmentModel.find({
        "patient.clodocsID": patient.clodocsID,
        status: "completed",
      });
      res.status(200).json({
        title: "Success",
        appointments: appointments,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//get all patient missed appointment
const patientMissedAppointments = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message:
          "Please you are required to login before you can access this feature",
      });
    } else {
      const appointments = await AppointmentModel.find({
        "patient.clodocsID": patient.clodocsID,
        status: "missed",
      });
      res.status(200).json({
        title: "Success",
        appointments: appointments,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//get all doctors appointment
const allDoctorsUpcomingAppointment = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });

    if (!doctor) {
      res.status(400).json({
        title: "Login Required",
        message:
          "Please login to access this feature. NOTE: only doctors can access this feature",
      });
    } else {
      const appointments = await AppointmentModel.find({
        "doctor.clodocsID": doctor.clodocsID,
        status: { $in: ["upcoming", "pending_payment"] },
      });

      res.status(200).json({
        title: "Success",
        appointments: appointments,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//get all doctors appointment
const allDoctorsCancelledAppointment = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });

    if (!doctor) {
      res.status(400).json({
        title: "Login Required",
        message:
          "Please login to access this feature. NOTE: only doctors can access this feature",
      });
    } else {
      const appointments = await AppointmentModel.find({
        "doctor.clodocsID": doctor.clodocsID,
        status: "cancelled",
      });

      res.status(200).json({
        title: "Success",
        appointments: appointments,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const allDoctorsMissedAppointment = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(400).json({
        title: "Login Required",
        message:
          "Please login to access this feature. NOTE: only doctors can access this feature",
      });
    }

    const appointments = await AppointmentModel.find({
      "doctor.clodocsID": doctor.clodocsID,
      status: "missed",
    });
    return res.status(200).json({
      title: "Success",
      appointments,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

//get all doctors appointment
const allDoctorsCompletedAppointment = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });

    if (!doctor) {
      res.status(400).json({
        title: "Login Required",
        message:
          "Please login to access this feature. NOTE: only doctors can access this feature",
      });
    } else {
      const appointments = await AppointmentModel.find({
        "doctor.clodocsID": doctor.clodocsID,
        status: "completed",
      });

      res.status(200).json({
        title: "Success",
        appointments: appointments,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

// Utility function to fetch patients with appointments within the next 24 hours
// async function getPatientsWithAppointmentsWithin24Hours() {
//   const now = new Date();
//   // const next24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);
//   const next10Seconds = new Date(now.getTime() + 10 * 1000); // 10 seconds from now

//   const appointments = await AppointmentModel.find({
//     date: { $gte: now, $lte: next10Seconds },
//     status: "upcoming",
//   });

//   return appointments.map((appointment) => ({
//     clodocsID: appointment.patient.clodocsID,
//     pFirstName: appointment.patient.firstName,
//     pLastName: appointment.patient.lastName,
//     pOtherNames: appointment.patient.otherNames,
//     email: appointment.patient.email,
//     doctorName: `${appointment.doctor.title.join(" ")} ${
//       appointment.doctor.firstName
//     } ${appointment.doctor.lastName}, ${appointment.doctor.otherNames}`,
//     profileImage: appointment.doctor.profileImage,
//     appointmentTime: appointment.date.toLocaleTimeString(),
//     appointmentID: appointment.appointmentID,
//   }));
// }

async function getPatientsWithAppointmentsWithin24Hours() {
  const now = new Date();
  const next24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  const appointments = await AppointmentModel.find({
    date: { $gte: now, $lte: next24Hours },
    status: "upcoming",
  }).populate("patient doctor"); // Ensure patient and doctor details are populated

  appointments.forEach((appointment) => {
    const appointmentTime = appointment.date.getTime();
    const currentTime = now.getTime();

    // Schedule notifications for each event
    scheduleNotification(
      appointment,
      appointmentTime - currentTime - 24 * 60 * 60 * 1000, // 24 hours before
      "24 hours before appointment"
    );

    scheduleNotification(
      appointment,
      appointmentTime - currentTime - 30 * 60 * 1000, // 30 minutes before
      "30 minutes before appointment"
    );

    scheduleNotification(
      appointment,
      appointmentTime - currentTime - 10 * 1000, // 10 seconds before
      "10 seconds before appointment"
    );

    scheduleNotification(
      appointment,
      appointmentTime - currentTime, // At exact appointment time
      "At the exact appointment time"
    );
  });

  return appointments.map((appointment) => ({
    clodocsID: appointment.patient.clodocsID,
    pFirstName: appointment.patient.firstName,
    pLastName: appointment.patient.lastName,
    pOtherNames: appointment.patient.otherNames,
    email: appointment.patient.email,
    doctorName: `${appointment.doctor.title.join(" ")} ${
      appointment.doctor.firstName
    } ${appointment.doctor.lastName}, ${appointment.doctor.otherNames}`,
    profileImage: appointment.doctor.profileImage,
    appointmentTime: appointment.date.toLocaleTimeString(),
    appointmentID: appointment.appointmentID,
  }));
}

function scheduleNotification(appointment, delay, message) {
  const patientEmail = appointment.patient.email; // Ensure the patient's email is populated

  if (!patientEmail) {
    // console.log(
    //   `Unable to send notification for appointment ${appointment.appointmentID} as patient email is missing.`
    // );
    return;
  }

  if (delay <= 0) {
    // console.log(
    //   `Notification for appointment ${appointment.appointmentID} missed: ${message}`
    // );
    return;
  }

  const emailBody = `
    Dear ${appointment.patient.firstName},
    
    This is a friendly reminder for your upcoming appointment:
    - **Appointment ID**: ${appointment.appointmentID}
    - **Doctor**: ${appointment.doctor.firstName} ${appointment.doctor.lastName}
    - **Time**: ${appointment.date.toLocaleString()}
    
    Please ensure you're prepared. You can track this appointment with the ID provided.

    Regards,  
    The Clodocs Team
  `;

  setTimeout(() => {
    // console.log(
    //   `Notification for appointment ${appointment.appointmentID}: ${message}`
    // );
    // Send actual notification (e.g., via email)
    Mailer.sendEmail(
      patientEmail,
      "Appointment Reminder - Clodocs",
      emailBody
    ).catch((error) =>
      console.error("Unable to send appointment reminder email:", error.message)
    );
  }, delay);
}

const sendAppointmentReminders = async () => {
  try {
    const getGreeting = () => {
      const currentHour = new Date().getHours();

      if (currentHour >= 0 && currentHour < 12) {
        return "Good Morning";
      } else if (currentHour >= 12 && currentHour < 18) {
        return "Good Afternoon";
      } else {
        return "Good Evening";
      }
    };

    const greeting = getGreeting();

    // console.log("Sending appointment reminders...");

    const patientsWithAppointments =
      await getPatientsWithAppointmentsWithin24Hours();

    if (patientsWithAppointments.length === 0) {
      // console.log("No patients with upcoming appointments found.");
      return;
    }
    console.log(
      "Patients with upcoming appointments:",
      patientsWithAppointments
    );
    await Promise.all(
      patientsWithAppointments.map(async (patient) => {
        // console.log(`Sending notification to patient: ${patient.clodocsID}`);
        const reminderSent = await checkIfReminderSent(
          patient.clodocsID,
          patient.appointmentID
        );

        // console.log(`Your appointment data is:  ${reminderSent}`);
        const emailBody = `
    ${greeting}, ${patient.pFirstName.trim()} ${patient.pLastName.trim()} ${patient.pOtherNames.trim()}.
    You have an appointment scheduled with ${patient.doctorName} tomorrow at ${
          patient.appointmentTime
        }. Here is your appointment ID: ${patient.appointmentID}.
    You can keep track of this appointment through the ID.
  `;

        if (reminderSent) {
          // console.log(`Reminder already sent to patient: ${patient.clodocsID}`);
        } else {
          // Send the reminder
          await PatientNotificationController.addPatientNotification({
            clodocsID: patient.clodocsID,
            title: "Upcoming Appointment Reminder",
            message: `You have an appointment scheduled with ${patient.doctorName} tomorrow at ${patient.appointmentTime}., here is your apointment ID ${patient.appointmentID}, you can keep track of this appointment throught the ID`,
            type: "appointmentNotifications",
            image: patient.profileImage,
          });

          await Mailer.sendEmail(
            patient.email,
            "Queen From Clodocs (Appointment Reminder)",
            emailBody
          );
        }

        // console.log(`Notification sent to patient: ${patient.clodocsID}`);
      })
    );

    // console.log("Appointment reminders sent successfully.");
  } catch (error) {
    // console.error("Error sending appointment reminders:", error.message);
  }
};

// Helper function to check if a reminder has already been sent
const checkIfReminderSent = async (clodocsID, appointmentID) => {
  try {
    console.log("Checking reminder for:", {
      clodocsID,
      appointmentID: appointmentID,
    });

    const existingNotification = await PatientNotificationModel.findOne({
      recipient: clodocsID,
      type: "appointmentNotifications",
      message: {
        $regex: `.*${appointmentID}*`,
      },
    });

    // console.log(
    //   "Existing notification status:",
    //   existingNotification ? "Found" : "Not Found"
    // );

    return !!existingNotification;
  } catch (error) {
    console.error("Error checking reminder status:", error.message);
    return false;
  }
};

const trackAppointment = async (req, res) => {
  try {
    const { appointmentID } = req.body;
    if (!appointmentID) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "appointmentID is required.",
      });
    }
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });

    if (!patient) {
      res.status(404).json({
        title: "Patient Required",
        message: "Patient is required",
      });
    } else {
      const appointment = await AppointmentModel.findOne({
        appointmentID: appointmentID,
        "patient.clodocsID": patient.clodocsID,
      });

      if (!appointment) {
        res.status(404).json({
          title: "Not Found",
          message: "The appointment you are looking for does not exist",
        });
      } else {
        return res.status(200).json({
          title: "Success",
          data: appointment,
        });
      }
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

cron.schedule("0 6,18 * * *", sendAppointmentReminders);

const getDoctorAppointmentSlotsForPatient = async (req, res) => {
  try {
    const doctorID = String(req.params.doctorID || "").trim();
    const from = req.query.from
      ? new Date(String(req.query.from))
      : new Date();
    const days = req.query.days == null ? 22 : Number(req.query.days);
    if (
      !doctorID ||
      Number.isNaN(from.getTime()) ||
      !Number.isInteger(days) ||
      days < 1 ||
      days > 60
    ) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "A valid doctorID, from date, and days (1-60) are required.",
      });
    }

    const doctor = await DoctorModel.findOne({
      clodocsID: doctorID,
      isApproved: true,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctor Not Found",
        message: "The doctor is unavailable for appointments.",
      });
    }

    const until = new Date(from.getTime() + days * 24 * 60 * 60 * 1000);
    const reservations = doctor.isOnLeave
      ? []
      : await AppointmentModel.find({
          "doctor.clodocsID": doctor.clodocsID,
          status: { $in: ["upcoming", "pending_payment"] },
          date: {
            $gte: new Date(from.getTime() - 60 * 60 * 1000),
            $lt: until,
          },
        }).select("date durationMinutes");
    const slots = doctor.isOnLeave
      ? []
      : getDoctorAppointmentSlots(
          doctor.daysAndTimeOfConsultation,
          reservations,
          { from, days, now: new Date() }
        );

    return res.status(200).json({
      title: "Success",
      slots: slots.map((slot) => ({
        date: slot.date,
        durationMinutes: slot.durationMinutes,
        taken: slot.taken,
      })),
    });
  } catch (error) {
    console.error("Unable to load appointment slots:", error);
    return res.status(500).json({
      title: "Server Error",
      message: "Unable to load appointment slots.",
    });
  }
};

const setDoctorsAvailability = async (req, res) => {
  try {
    const { daysAndTimeOfConsultation, serviceFee } = req.body;

    if (
      !Array.isArray(daysAndTimeOfConsultation) ||
      daysAndTimeOfConsultation.length === 0
    ) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "daysAndTimeOfConsultation must be a non-empty array",
      });
    }

    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });

    if (!doctor) {
      return res.status(401).json({
        title: "Login Required",
        message: "You are expected to login before proceeding",
      });
    }

    const weekdayNames = [
      "sunday",
      "monday",
      "tuesday",
      "wednesday",
      "thursday",
      "friday",
      "saturday",
    ];
    const processedAvailability = daysAndTimeOfConsultation.map((entry) => {
      if (!entry || typeof entry !== "object") {
        throw Object.assign(new Error("Each availability entry must be an object"), {
          status: 400,
        });
      }
      const { day, open, close, slotDuration } = entry;
      const normalizedDay = String(day || "").trim().toLowerCase();

      if (
        !weekdayNames.some(
          (weekday) =>
            normalizedDay === weekday || normalizedDay === weekday.slice(0, 3)
        ) &&
        !/^[0-6]$/.test(normalizedDay)
      ) {
        throw Object.assign(
          new Error("day must be a weekday name, abbreviation, or number from 0 to 6"),
          { status: 400 }
        );
      }
      if (!open || !close || slotDuration == null) {
        throw Object.assign(
          new Error(
            "Each entry must include day, open (ISO), close (ISO), and slotDuration (15|30|45|60)"
          ),
          { status: 400 }
        );
      }

      const duration = Number(slotDuration);
      if (![15, 30, 45, 60].includes(duration)) {
        throw Object.assign(
          new Error("slotDuration must be 15, 30, 45, or 60 minutes"),
          { status: 400 }
        );
      }
      const openDate = new Date(open);
      const closeDate = new Date(close);
      if (
        Number.isNaN(openDate.getTime()) ||
        Number.isNaN(closeDate.getTime()) ||
        closeDate.getTime() <= openDate.getTime()
      ) {
        throw Object.assign(
          new Error("Each availability entry must have valid open and close times"),
          { status: 400 }
        );
      }

      const slots = generateAppointmentSlots(openDate, closeDate, duration);
      if (slots.length === 0) {
        throw Object.assign(
          new Error("The availability period is shorter than one appointment slot"),
          { status: 400 }
        );
      }

      return {
        day,
        open: openDate,
        close: closeDate,
        slots,
        slotDurationMinutes: duration,
      };
    });

    const updateData = {
      daysAndTimeOfConsultation: processedAvailability,
    };

    if (serviceFee !== undefined && serviceFee !== null) {
      updateData.serviceFee = serviceFee;
    }

    const updatedDoctor = await DoctorModel.findOneAndUpdate(
      { clodocsID: doctor.clodocsID },
      updateData,
      { new: true }
    );

    return res.status(200).json({
      title: "Success",
      message: "Availability and slots updated successfully",
      data: updatedDoctor.daysAndTimeOfConsultation,
    });
  } catch (e) {
    console.error(e);
    return res.status(e.status || 500).json({
      title: e.status ? "Invalid Input" : "Server Error",
      message: `Server Error: ${e.message || e}`,
    });
  }
};

const rescheduleAppointmentByDoctor = async (req, res) => {
  try {
    const appointmentId = req.body.appointmentID || req.body.appointmentId;
    const appointmentDate = parseRequestedAppointmentDate(
      req.body.date,
      req.body.time
    );
    if (
      !appointmentId ||
      !appointmentDate ||
      appointmentDate.getTime() <= Date.now()
    ) {
      return res.status(400).json({
        title: "Invalid Input",
        message: "appointmentID and a future date are required.",
      });
    }

    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctor Not Found",
        message: "The authenticated doctor could not be found.",
      });
    }
    const appointment = await AppointmentModel.findOne({
      $or: [{ appointmentID: appointmentId }, { clodocsID: appointmentId }],
      "doctor.clodocsID": doctor.clodocsID,
      status: "upcoming",
    });
    if (!appointment) {
      return res.status(404).json({
        title: "Appointment Not Found",
        message: "The appointment does not exist or cannot be rescheduled.",
      });
    }
    if (
      doctor.isOnLeave ||
      !isAppointmentWithinAvailability(
        appointmentDate,
        doctor.daysAndTimeOfConsultation
      )
    ) {
      return res.status(400).json({
        title: "Appointment Unavailable",
        message: "The selected time is outside the doctor's available slots.",
      });
    }

    const durationMinutes = getAppointmentDurationMinutes(
      appointmentDate,
      doctor.daysAndTimeOfConsultation
    );
    const conflict = await findAppointmentConflict(AppointmentModel, {
      doctorID: doctor.clodocsID,
      appointmentDate,
      durationMinutes,
      excludeAppointmentID: appointment.appointmentID,
    });
    if (conflict) {
      return res.status(409).json({
        title: "Appointment Unavailable",
        message: "This appointment slot has already been booked.",
      });
    }
    const patientConflict = await findAppointmentConflict(AppointmentModel, {
      patientID: appointment.patient.clodocsID,
      appointmentDate,
      durationMinutes,
      excludeAppointmentID: appointment.appointmentID,
    });
    if (patientConflict) {
      return res.status(409).json({
        title: "Appointment Unavailable",
        message: "The patient already has an appointment at this time.",
      });
    }
    appointment.date = appointmentDate;
    appointment.slotReservationKey = getAppointmentReservationKey(
      doctor.clodocsID,
      appointmentDate
    );
    appointment.durationMinutes = durationMinutes;
    await appointment.save();
    await updateChatRoomSchedule(appointment);
    const { startsAt, endsAt } = getChatWindow(appointment);
    const io = req.app.get("io");
    if (io) {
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
    await PatientNotificationController.addPatientNotification({
      clodocsID: appointment.patient.clodocsID,
      title: "Appointment Rescheduled",
      message: `Your appointment with ${doctor.firstName} has been rescheduled.`,
      type: "appointmentNotifications",
      image: doctor.profileImage,
    });
    return res.status(200).json({
      title: "Appointment Rescheduled",
      appointment,
    });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({
        title: "Appointment Unavailable",
        message: "This appointment slot has already been booked.",
      });
    }
    return res
      .status(500)
      .json({ title: "Server Error", message: error.message });
  }
};

const getDoctorAvailability = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });

    if (!doctor) {
      res.status(401).json({
        title: "Login Required",
        message: "You need to login before proceeding",
      });
    } else {
      res.status(200).json({
        title: "Success",
        data: doctor.daysAndTimeOfConsultation,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

module.exports = {
  bookAppointment,
  cancelAppointment,
  completeAppointment,
  extendAppointment,
  patientUpcomingAppointments,
  patientCancelledAppointments,
  patientCompletedAppointments,
  allDoctorsUpcomingAppointment,
  allDoctorsCancelledAppointment,
  allDoctorsMissedAppointment,
  allDoctorsCompletedAppointment,
  PatientCancelAppointment,
  trackAppointment,
  patientMissedAppointments,
  setDoctorsAvailability,
  getDoctorAppointmentSlotsForPatient,
  getDoctorAvailability,
  rescheduleAppointmentByDoctor,
};

const { v4 } = require("uuid");
const Appointment = require("../appointments/model/appointment_model");
const {
  AppointmentChatRoom,
} = require("./appointment_chat_model");

const findParticipantAppointment = (appointmentID, identity) => {
  const query = { appointmentID };
  if (identity.role === "patient") {
    query["patient.clodocsID"] = identity.clodocsID;
  } else {
    query["doctor.clodocsID"] = identity.clodocsID;
  }
  return Appointment.findOne(query);
};

const getChatWindow = (appointment) => {
  const startsAt = new Date(appointment.date);
  const durationMinutes = Number(appointment.durationMinutes) || 60;
  return {
    startsAt,
    endsAt: new Date(startsAt.getTime() + durationMinutes * 60 * 1000),
  };
};

const isChatOpen = (appointment, now = new Date()) => {
  if (!appointment || appointment.status !== "upcoming") return false;
  const { startsAt, endsAt } = getChatWindow(appointment);
  return (
    !Number.isNaN(startsAt.getTime()) &&
    now.getTime() >= startsAt.getTime() &&
    now.getTime() < endsAt.getTime()
  );
};

const ensureChatRoom = async (appointment) => {
  const { startsAt, endsAt } = getChatWindow(appointment);
  try {
    return await AppointmentChatRoom.findOneAndUpdate(
      { appointmentID: appointment.appointmentID },
      {
        $setOnInsert: {
          roomID: v4(),
          appointmentID: appointment.appointmentID,
          patientID: appointment.patient.clodocsID,
          doctorID: appointment.doctor.clodocsID,
          startsAt,
          endsAt,
          status: "scheduled",
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error.code === 11000) {
      return AppointmentChatRoom.findOne({
        appointmentID: appointment.appointmentID,
      });
    }
    throw error;
  }
};

const updateChatRoomSchedule = async (appointment) => {
  const { startsAt, endsAt } = getChatWindow(appointment);
  return AppointmentChatRoom.updateOne(
    { appointmentID: appointment.appointmentID },
    {
      $set: {
        startsAt,
        endsAt,
        status: "scheduled",
        extensionOptionsMinutes: [],
      },
    }
  );
};

const extendAppointmentChatRoom = async (appointment) => {
  const { startsAt, endsAt } = getChatWindow(appointment);
  return AppointmentChatRoom.updateOne(
    { appointmentID: appointment.appointmentID, status: "awaiting_extension" },
    {
      $set: {
        startsAt,
        endsAt,
        status: "open",
        extensionOptionsMinutes: [],
      },
    }
  );
};

const closeAppointmentChatRoom = async (appointmentID) =>
  AppointmentChatRoom.updateOne(
    { appointmentID },
    { $set: { status: "closed" } }
  );

module.exports = {
  closeAppointmentChatRoom,
  ensureChatRoom,
  extendAppointmentChatRoom,
  findParticipantAppointment,
  getChatWindow,
  isChatOpen,
  updateChatRoomSchedule,
};

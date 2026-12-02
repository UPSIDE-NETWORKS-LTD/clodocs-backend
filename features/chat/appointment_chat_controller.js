const {
  AppointmentChatMessage,
  AppointmentChatRoom,
} = require("./appointment_chat_model");
const {
  ensureChatRoom,
  findParticipantAppointment,
  getChatWindow,
  isChatOpen,
} = require("./appointment_chat_service");

const getRoom = async (req, res) => {
  try {
    const appointment = await findParticipantAppointment(
      req.params.appointmentID,
      req.chatUser
    );
    if (!appointment) {
      return res.status(404).json({
        title: "Appointment Not Found",
        message: "This appointment is not available to your account.",
      });
    }

    const { startsAt, endsAt } = getChatWindow(appointment);
    if (!isChatOpen(appointment)) {
      const room = await AppointmentChatRoom.findOne({
        appointmentID: appointment.appointmentID,
      });
      if (room && new Date() >= endsAt && room.status !== "closed") {
        room.status = "closed";
        await room.save();
      }
      return res.status(200).json({
        title: "Chat Unavailable",
        available: false,
        startsAt,
        endsAt,
      });
    }

    const room = await ensureChatRoom(appointment);
    room.status = "open";
    await room.save();
    return res.status(200).json({
      title: "Chat Available",
      available: true,
      room: {
        roomID: room.roomID,
        appointmentID: room.appointmentID,
        startsAt: room.startsAt,
        endsAt: room.endsAt,
      },
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: error.message,
    });
  }
};

const getMessages = async (req, res) => {
  try {
    const appointment = await findParticipantAppointment(
      req.params.appointmentID,
      req.chatUser
    );
    if (!appointment) {
      return res.status(404).json({
        title: "Appointment Not Found",
        message: "This appointment is not available to your account.",
      });
    }
    const room = await AppointmentChatRoom.findOne({
      appointmentID: appointment.appointmentID,
    });
    if (!room) {
      return res.status(200).json({ title: "Success", data: [] });
    }

    const after = req.query.after ? new Date(req.query.after) : null;
    if (after && Number.isNaN(after.getTime())) {
      return res.status(400).json({
        title: "Invalid Cursor",
        message: "after must be a valid date-time.",
      });
    }
    const parsedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isInteger(parsedLimit)
      ? Math.min(Math.max(parsedLimit, 1), 100)
      : 50;
    const query = { roomID: room.roomID };
    if (after) query.createdAt = { $gt: after };

    const messages = await AppointmentChatMessage.find(query)
      .sort({ createdAt: 1, _id: 1 })
      .limit(limit + 1)
      .select("-__v");
    const hasMore = messages.length > limit;
    if (hasMore) messages.pop();
    return res.status(200).json({
      title: "Success",
      data: messages,
      hasMore,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: error.message,
    });
  }
};

module.exports = { getMessages, getRoom };

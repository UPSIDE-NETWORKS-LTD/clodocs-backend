const { v4 } = require("uuid");
const Patient = require("../patients/model/patient_model");
const Doctor = require("../doctors/model/doctors_model");
const {
  AppointmentChatMessage,
} = require("./appointment_chat_model");
const {
  closeAppointmentChatRoom,
  ensureChatRoom,
  findParticipantAppointment,
  getChatWindow,
  isChatOpen,
} = require("./appointment_chat_service");
const { getChatIdentity } = require("./chat_identity");

const fail = (socket, acknowledge, code, message) => {
  const result = { success: false, error: { code, message } };
  if (typeof acknowledge === "function") acknowledge(result);
  socket.emit("appointment:error", result.error);
};

const initializeAppointmentChat = (io) => {
  io.use(async (socket, next) => {
    try {
      const authorization = socket.handshake.headers.authorization || "";
      const token =
        (socket.handshake.auth && socket.handshake.auth.token) ||
        (authorization.startsWith("Bearer ") && authorization.slice(7));
      const identity = getChatIdentity(token);
      if (!identity) {
        return next(new Error("A valid patient or doctor access token is required."));
      }

      const Account = identity.role === "patient" ? Patient : Doctor;
      const account = await Account.findOne({
        clodocsID: identity.clodocsID,
      }).select("_id clodocsID firstName lastName isApproved");
      if (!account) {
        return next(new Error("The authenticated account no longer exists."));
      }
      if (identity.role === "doctor" && !account.isApproved) {
        return next(new Error("Only approved doctors may join appointment chats."));
      }
      identity.firstName = account.firstName || "";
      identity.lastName = account.lastName || "";
      socket.data.chatUser = identity;
      return next();
    } catch (error) {
      return next(new Error("Unable to authenticate this chat connection."));
    }
  });

  io.on("connection", (socket) => {
    socket.data.joinedAppointments = new Set();
    socket.data.chatStartTimers = new Map();
    socket.data.chatEndTimers = new Map();
    const user = socket.data.chatUser;

    const closeChatWindow = async (appointmentID, endsAt) => {
      await closeAppointmentChatRoom(appointmentID);
      const roomName = `appointment:${appointmentID}`;
      io.to(roomName).emit("appointment:chat_closed", {
        appointmentID,
        endsAt,
      });
      await io.in(roomName).socketsLeave(roomName);
      socket.data.joinedAppointments.delete(appointmentID);
      const endTimer = socket.data.chatEndTimers.get(appointmentID);
      if (endTimer) clearTimeout(endTimer);
      socket.data.chatEndTimers.delete(appointmentID);
    };

    const scheduleChatAvailableNotice = (appointmentID, startsAt) => {
      const previousTimer = socket.data.chatStartTimers.get(appointmentID);
      if (previousTimer) clearTimeout(previousTimer);

      const timer = setTimeout(async () => {
        socket.data.chatStartTimers.delete(appointmentID);
        if (!socket.connected) return;
        try {
          const appointment = await findParticipantAppointment(
            appointmentID,
            user
          );
          if (!appointment || appointment.status !== "upcoming") return;
          const { startsAt, endsAt } = getChatWindow(appointment);
          const remaining = startsAt.getTime() - Date.now();
          if (remaining > 0) {
            scheduleChatAvailableNotice(appointmentID, startsAt);
            scheduleChatClosedNotice(appointmentID, endsAt);
            return;
          }
          if (Date.now() >= endsAt.getTime()) {
            await closeChatWindow(appointmentID, endsAt);
            return;
          }
          if (!isChatOpen(appointment)) return;

          const room = await ensureChatRoom(appointment);
          room.status = "open";
          await room.save();
          await socket.leave(`appointment:waiting:${appointmentID}`);
          const roomName = `appointment:${appointmentID}`;
          await socket.join(roomName);
          socket.data.joinedAppointments.add(appointmentID);
          scheduleChatClosedNotice(appointmentID, endsAt);
          socket.data.chatStartTimers.delete(appointmentID);
          socket.emit("appointment:chat_available", {
            roomID: room.roomID,
            appointmentID,
            startsAt,
            endsAt,
          });
        } catch (error) {
          console.error("Unable to activate appointment chat:", error.message);
          socket.emit("appointment:error", {
            code: "CHAT_ACTIVATION_FAILED",
            message: "Unable to activate the appointment chat.",
          });
        }
      }, Math.min(2147483647, Math.max(0, startsAt.getTime() - Date.now())));
      socket.data.chatStartTimers.set(appointmentID, timer);
    };

    const scheduleChatClosedNotice = (appointmentID, endsAt) => {
      const previousTimer = socket.data.chatEndTimers.get(appointmentID);
      if (previousTimer) clearTimeout(previousTimer);

      const timer = setTimeout(async () => {
        socket.data.chatEndTimers.delete(appointmentID);
        try {
          const appointment = await findParticipantAppointment(
            appointmentID,
            user
          );
          if (!appointment || appointment.status !== "upcoming") {
            await closeChatWindow(appointmentID, endsAt);
            return;
          }

          const { startsAt, endsAt: currentEndsAt } = getChatWindow(appointment);
          if (Date.now() < startsAt.getTime()) {
            scheduleChatAvailableNotice(appointmentID, startsAt);
            scheduleChatClosedNotice(appointmentID, currentEndsAt);
            return;
          }
          if (Date.now() < currentEndsAt.getTime()) {
            scheduleChatClosedNotice(appointmentID, currentEndsAt);
            return;
          }
          await closeChatWindow(appointmentID, currentEndsAt);
        } catch (error) {
          console.error("Unable to close appointment chat:", error.message);
          socket.emit("appointment:error", {
            code: "CHAT_CLOSE_FAILED",
            message: "Unable to close the appointment chat.",
          });
        }
      }, Math.min(2147483647, Math.max(0, endsAt.getTime() - Date.now())));
      socket.data.chatEndTimers.set(appointmentID, timer);
    };

    socket.on("appointment:watch", async (payload = {}, acknowledge) => {
      try {
        const appointmentID =
          typeof payload === "string" ? payload : payload.appointmentID;
        if (!appointmentID) {
          return fail(
            socket,
            acknowledge,
            "INVALID_APPOINTMENT",
            "appointmentID is required."
          );
        }
        const appointment = await findParticipantAppointment(
          appointmentID,
          user
        );
        if (!appointment || appointment.status !== "upcoming") {
          return fail(
            socket,
            acknowledge,
            "APPOINTMENT_NOT_FOUND",
            "This active appointment is not available to your account."
          );
        }
        const { startsAt, endsAt } = getChatWindow(appointment);
        if (Date.now() >= endsAt.getTime()) {
          await closeChatWindow(appointmentID, endsAt);
          return fail(
            socket,
            acknowledge,
            "CHAT_CLOSED",
            "The appointment chat window has ended."
          );
        }
        if (Date.now() < startsAt.getTime()) {
          await socket.join(`appointment:waiting:${appointmentID}`);
          scheduleChatAvailableNotice(appointmentID, startsAt);
          scheduleChatClosedNotice(appointmentID, endsAt);
          if (typeof acknowledge === "function") {
            acknowledge({ success: true, available: false, startsAt, endsAt });
          }
          return;
        }

        const room = await ensureChatRoom(appointment);
        room.status = "open";
        await room.save();
        await socket.join(`appointment:${appointmentID}`);
        socket.data.joinedAppointments.add(appointmentID);
        scheduleChatClosedNotice(appointmentID, endsAt);
        if (typeof acknowledge === "function") {
          acknowledge({
            success: true,
            available: true,
            room: {
              roomID: room.roomID,
              appointmentID,
              startsAt: room.startsAt,
              endsAt: room.endsAt,
            },
          });
        }
      } catch (error) {
        console.error("Unable to watch appointment chat:", error.message);
        fail(
          socket,
          acknowledge,
          "CHAT_WATCH_FAILED",
          "Unable to watch this appointment chat."
        );
      }
    });

    socket.on("appointment:join", async (payload = {}, acknowledge) => {
      try {
        const appointmentID =
          typeof payload === "string" ? payload : payload.appointmentID;
        if (!appointmentID) {
          return fail(
            socket,
            acknowledge,
            "INVALID_APPOINTMENT",
            "appointmentID is required."
          );
        }
        const appointment = await findParticipantAppointment(
          appointmentID,
          user
        );
        if (!appointment) {
          return fail(
            socket,
            acknowledge,
            "APPOINTMENT_NOT_FOUND",
            "This appointment is not available to your account."
          );
        }
        if (!isChatOpen(appointment)) {
          const { startsAt, endsAt } = getChatWindow(appointment);
          if (Date.now() >= endsAt.getTime()) {
            await closeChatWindow(appointmentID, endsAt);
          }
          return fail(
            socket,
            acknowledge,
            "CHAT_NOT_AVAILABLE",
            `Chat is available from ${startsAt.toISOString()} until ${endsAt.toISOString()}.`
          );
        }

        const room = await ensureChatRoom(appointment);
        const waitingRoom = `appointment:waiting:${appointmentID}`;
        await socket.leave(waitingRoom);
        const startTimer = socket.data.chatStartTimers.get(appointmentID);
        if (startTimer) clearTimeout(startTimer);
        socket.data.chatStartTimers.delete(appointmentID);
        room.status = "open";
        await room.save();
        const roomName = `appointment:${appointment.appointmentID}`;
        await socket.join(roomName);
        socket.data.joinedAppointments.add(appointment.appointmentID);
        scheduleChatClosedNotice(appointment.appointmentID, room.endsAt);
        if (typeof acknowledge === "function") {
          acknowledge({
            success: true,
            room: {
              roomID: room.roomID,
              appointmentID: room.appointmentID,
              startsAt: room.startsAt,
              endsAt: room.endsAt,
            },
          });
        }
      } catch (error) {
        console.error("Unable to join appointment chat:", error.message);
        fail(
          socket,
          acknowledge,
          "CHAT_JOIN_FAILED",
          "Unable to join the appointment chat."
        );
      }
    });

    socket.on("appointment:leave", async (payload = {}, acknowledge) => {
      const appointmentID =
        typeof payload === "string" ? payload : payload.appointmentID;
      if (appointmentID) {
        await socket.leave(`appointment:${appointmentID}`);
        socket.data.joinedAppointments.delete(appointmentID);
        await socket.leave(`appointment:waiting:${appointmentID}`);
        const timer = socket.data.chatStartTimers.get(appointmentID);
        if (timer) clearTimeout(timer);
        socket.data.chatStartTimers.delete(appointmentID);
      }
      if (typeof acknowledge === "function") {
        acknowledge({ success: true });
      }
    });

    socket.on("appointment:message", async (payload = {}, acknowledge) => {
      try {
        const { appointmentID, content } = payload;
        if (
          !appointmentID ||
          !socket.data.joinedAppointments.has(appointmentID)
        ) {
          return fail(
            socket,
            acknowledge,
            "CHAT_NOT_JOINED",
            "Join the appointment chat before sending messages."
          );
        }
        if (
          typeof content !== "string" ||
          !content.trim() ||
          content.trim().length > 4000
        ) {
          return fail(
            socket,
            acknowledge,
            "INVALID_MESSAGE",
            "Message content must be between 1 and 4000 characters."
          );
        }

        const appointment = await findParticipantAppointment(
          appointmentID,
          user
        );
        if (!isChatOpen(appointment)) {
          socket.data.joinedAppointments.delete(appointmentID);
          await socket.leave(`appointment:${appointmentID}`);
          const { endsAt } = appointment
            ? getChatWindow(appointment)
            : { endsAt: new Date() };
          if (appointment && Date.now() >= endsAt.getTime()) {
            await closeChatWindow(appointmentID, endsAt);
          }
          return fail(
            socket,
            acknowledge,
            "CHAT_CLOSED",
            "This appointment chat is no longer open."
          );
        }
        const room = await ensureChatRoom(appointment);
        const message = await AppointmentChatMessage.create({
          messageID: v4(),
          roomID: room.roomID,
          appointmentID,
          senderID: user.clodocsID,
          senderRole: user.role,
          senderName: `${user.firstName} ${user.lastName}`.trim(),
          content: content.trim(),
        });
        const outgoingMessage = {
          messageID: message.messageID,
          appointmentID,
          senderID: message.senderID,
          senderRole: message.senderRole,
          senderName: message.senderName,
          content: message.content,
          createdAt: message.createdAt,
        };
        io.to(`appointment:${appointmentID}`).emit(
          "appointment:message",
          outgoingMessage
        );
        if (typeof acknowledge === "function") {
          acknowledge({ success: true, message: outgoingMessage });
        }
      } catch (error) {
        console.error("Unable to send appointment chat message:", error.message);
        fail(
          socket,
          acknowledge,
          "MESSAGE_SEND_FAILED",
          "Unable to send this message."
        );
      }
    });

    socket.on("appointment:typing", async (payload = {}) => {
      try {
        const appointmentID = payload.appointmentID;
        if (
          !appointmentID ||
          !socket.data.joinedAppointments.has(appointmentID)
        ) {
          return;
        }
        const appointment = await findParticipantAppointment(
          appointmentID,
          user
        );
        if (!isChatOpen(appointment)) {
          socket.data.joinedAppointments.delete(appointmentID);
          await socket.leave(`appointment:${appointmentID}`);
          const { endsAt } = appointment
            ? getChatWindow(appointment)
            : { endsAt: new Date() };
          if (appointment && Date.now() >= endsAt.getTime()) {
            await closeChatWindow(appointmentID, endsAt);
          }
          return;
        }
        socket.to(`appointment:${appointmentID}`).emit("appointment:typing", {
          appointmentID,
          senderID: user.clodocsID,
          senderRole: user.role,
        });
      } catch (error) {
        console.error("Unable to send appointment typing status:", error.message);
        socket.emit("appointment:error", {
          code: "TYPING_FAILED",
          message: "Unable to send typing status.",
        });
      }
    });

    socket.on("disconnect", () => {
      for (const timer of socket.data.chatStartTimers.values()) {
        clearTimeout(timer);
      }
      socket.data.chatStartTimers.clear();
    });
  });
};

module.exports = initializeAppointmentChat;

const { v4 } = require("uuid");
const Patient = require("../patients/model/patient_model");
const Doctor = require("../doctors/model/doctors_model");
const Appointment = require("../appointments/model/appointment_model");
const {
  getDoctorAppointmentExtensionOptions,
} = require("../appointments/model/appointment_availability");
const {
  AppointmentChatRoom,
  AppointmentChatMessage,
} = require("./appointment_chat_model");
const {
  ensureChatRoom,
  findParticipantAppointment,
  getChatWindow,
  isChatOpen,
} = require("./appointment_chat_service");
const { getChatIdentity } = require("./chat_identity");

const isCloudinaryMediaUrl = (value) => {
  if (typeof value !== "string" || value.length > 2048) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname === "res.cloudinary.com";
  } catch {
    return false;
  }
};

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

    const clearAppointmentTimers = (appointmentID) => {
      for (const participantSocket of io.of("/").sockets.values()) {
        const startTimer =
          participantSocket.data.chatStartTimers?.get(appointmentID);
        if (startTimer) clearTimeout(startTimer);
        participantSocket.data.chatStartTimers?.delete(appointmentID);

        const endTimer =
          participantSocket.data.chatEndTimers?.get(appointmentID);
        if (endTimer) clearTimeout(endTimer);
        participantSocket.data.chatEndTimers?.delete(appointmentID);
      }
    };

    const sendExtensionDecision = (appointmentID, payload, eventName) => {
      const roomName = `appointment:${appointmentID}`;
      for (const participantSocket of io.of("/").sockets.values()) {
        if (!participantSocket.rooms.has(roomName)) continue;
        const participant = participantSocket.data.chatUser;
        if (!participant) continue;
        if (participant.role === "doctor") {
          participantSocket.emit(eventName, payload);
        } else if (eventName === "appointment:extension_options") {
          participantSocket.emit("appointment:extension_pending", {
            appointmentID,
          });
        }
      }
    };

    const closeChatWindow = async (appointmentID, endsAt) => {
      const closedRoom = await AppointmentChatRoom.findOneAndUpdate(
        { appointmentID, status: { $ne: "closed" } },
        { $set: { status: "closed", extensionOptionsMinutes: [] } },
        { new: true }
      );
      if (!closedRoom) return;
      const roomName = `appointment:${appointmentID}`;
      io.to(roomName).emit("appointment:chat_closed", {
        appointmentID,
        endsAt,
      });
      io.to(`appointment:waiting:${appointmentID}`).emit(
        "appointment:chat_closed",
        { appointmentID, endsAt }
      );
      await io.in(roomName).socketsLeave(roomName);
      socket.data.joinedAppointments.delete(appointmentID);
      await io.in(`appointment:waiting:${appointmentID}`).socketsLeave(
        `appointment:waiting:${appointmentID}`
      );
      for (const participantSocket of io.of("/").sockets.values()) {
        participantSocket.data.joinedAppointments?.delete(appointmentID);
      }
      clearAppointmentTimers(appointmentID);
    };

    const handleAppointmentEnd = async (appointmentID) => {
      const appointment = await Appointment.findOne({ appointmentID });
      if (!appointment || appointment.status !== "upcoming") {
        await closeChatWindow(appointmentID, new Date());
        return { ended: true, options: [] };
      }

      const { endsAt } = getChatWindow(appointment);
      if (Date.now() < endsAt.getTime()) {
        return { ended: false, endsAt, options: [] };
      }

      const doctor = await Doctor.findOne({
        clodocsID: appointment.doctor.clodocsID,
      }).select("clodocsID daysAndTimeOfConsultation");
      const options = doctor
        ? await getDoctorAppointmentExtensionOptions({
            AppointmentModel: Appointment,
            doctor,
            appointment,
          })
        : [];
      if (options.length > 0) {
        const room = await ensureChatRoom(appointment);
        if (room.status === "awaiting_extension") {
          return { ended: false, awaitingDecision: true, endsAt, options };
        }
        const awaitingRoom = await AppointmentChatRoom.findOneAndUpdate(
          {
            appointmentID,
            status: { $in: ["open", "scheduled"] },
          },
          {
            $set: {
              status: "awaiting_extension",
              extensionOptionsMinutes: options,
            },
          },
          { new: true }
        );
        if (awaitingRoom) {
          const payload = { appointmentID, extensionOptionsMinutes: options };
          sendExtensionDecision(
            appointmentID,
            payload,
            "appointment:extension_options"
          );
          clearAppointmentTimers(appointmentID);
          return { ended: false, awaitingDecision: true, endsAt, options };
        }
        const currentRoom = await AppointmentChatRoom.findOne({
          appointmentID,
        });
        if (currentRoom?.status === "awaiting_extension") {
          return {
            ended: false,
            awaitingDecision: true,
            endsAt,
            options: currentRoom.extensionOptionsMinutes || options,
          };
        }
      }

      sendExtensionDecision(
        appointmentID,
        { appointmentID, extensionOptionsMinutes: [] },
        "appointment:extension_unavailable"
      );
      await closeChatWindow(appointmentID, endsAt);
      return { ended: true, awaitingDecision: false, endsAt, options: [] };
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
            await handleAppointmentEnd(appointmentID);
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
          await handleAppointmentEnd(appointmentID);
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
          await socket.join(`appointment:${appointmentID}`);
          socket.data.joinedAppointments.add(appointmentID);
          const endState = await handleAppointmentEnd(appointmentID);
          if (endState.awaitingDecision) {
            if (user.role === "doctor") {
              socket.emit("appointment:extension_options", {
                appointmentID,
                extensionOptionsMinutes: endState.options,
              });
            } else {
              socket.emit("appointment:extension_pending", { appointmentID });
            }
            if (typeof acknowledge === "function") {
              acknowledge({
                success: true,
                available: false,
                awaitingDoctorDecision: true,
                extensionOptionsMinutes: endState.options,
                startsAt,
                endsAt,
              });
            }
            return;
          }
          if (user.role === "doctor") {
            socket.emit("appointment:extension_unavailable", {
              appointmentID,
              extensionOptionsMinutes: [],
            });
          }
          if (typeof acknowledge === "function") {
            acknowledge({
              success: true,
              available: false,
              closed: true,
              needsDoctorAction: user.role === "doctor",
              startsAt,
              endsAt,
            });
          }
          return;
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
        const { startsAt, endsAt } = getChatWindow(appointment);
        if (Date.now() >= endsAt.getTime()) {
          await socket.join(`appointment:${appointmentID}`);
          socket.data.joinedAppointments.add(appointmentID);
          const endState = await handleAppointmentEnd(appointmentID);
          if (endState.awaitingDecision) {
            if (user.role === "doctor") {
              socket.emit("appointment:extension_options", {
                appointmentID,
                extensionOptionsMinutes: endState.options,
              });
            } else {
              socket.emit("appointment:extension_pending", { appointmentID });
            }
            if (typeof acknowledge === "function") {
              acknowledge({
                success: true,
                available: false,
                awaitingDoctorDecision: true,
                extensionOptionsMinutes: endState.options,
                startsAt,
                endsAt,
              });
            }
            return;
          }
          if (user.role === "doctor") {
            socket.emit("appointment:extension_unavailable", {
              appointmentID,
              extensionOptionsMinutes: [],
            });
          }
          if (typeof acknowledge === "function") {
            acknowledge({
              success: true,
              available: false,
              closed: true,
              needsDoctorAction: user.role === "doctor",
              startsAt,
              endsAt,
            });
          }
          return;
        }
        if (!isChatOpen(appointment)) {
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
        const endTimer = socket.data.chatEndTimers.get(appointmentID);
        if (endTimer) clearTimeout(endTimer);
        socket.data.chatEndTimers.delete(appointmentID);
      }
      if (typeof acknowledge === "function") {
        acknowledge({ success: true });
      }
    });

    socket.on("appointment:message", async (payload = {}, acknowledge) => {
      try {
        const { appointmentID, content } = payload;
        const messageType = payload.messageType || "text";
        const clientMessageID =
          typeof payload.clientMessageID === "string"
            ? payload.clientMessageID.trim()
            : "";
        if (
          payload.clientMessageID !== undefined &&
          (typeof payload.clientMessageID !== "string" ||
            !clientMessageID ||
            clientMessageID.length > 100)
        ) {
          return fail(
            socket,
            acknowledge,
            "INVALID_MESSAGE",
            "clientMessageID must be a non-empty string of at most 100 characters."
          );
        }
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
        if (!["text", "image", "voice"].includes(messageType)) {
          return fail(
            socket,
            acknowledge,
            "INVALID_MESSAGE",
            "Message type must be text, image, or voice."
          );
        }
        if (
          typeof content !== "string" ||
          content.trim().length > 4000 ||
          (messageType === "text" && !content.trim())
        ) {
          return fail(
            socket,
            acknowledge,
            "INVALID_MESSAGE",
            "Text messages must contain 1 to 4000 characters."
          );
        }
        if (
          messageType !== "text" &&
          (!isCloudinaryMediaUrl(payload.mediaURL) ||
            typeof payload.mediaPublicID !== "string" ||
            !payload.mediaPublicID.trim() ||
            payload.mediaPublicID.length > 255 ||
            typeof payload.mediaMimeType !== "string" ||
            payload.mediaMimeType.length > 100)
        ) {
          return fail(
            socket,
            acknowledge,
            "INVALID_MEDIA",
            "A valid uploaded Cloudinary media file is required."
          );
        }
        if (
          (messageType === "image" &&
            !payload.mediaMimeType.startsWith("image/")) ||
          (messageType === "voice" &&
            !payload.mediaMimeType.startsWith("audio/"))
        ) {
          return fail(
            socket,
            acknowledge,
            "INVALID_MEDIA",
            "The media type does not match the message."
          );
        }
        const durationMs = Number(payload.durationMs) || 0;
        if (
          messageType === "voice" &&
          (durationMs < 0 || durationMs > 300000)
        ) {
          return fail(
            socket,
            acknowledge,
            "INVALID_MEDIA",
            "Voice messages cannot be longer than five minutes."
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
        let replyTo;
        if (payload.replyToMessageID !== undefined) {
          if (
            typeof payload.replyToMessageID !== "string" ||
            !payload.replyToMessageID.trim() ||
            payload.replyToMessageID.length > 100
          ) {
            return fail(
              socket,
              acknowledge,
              "INVALID_REPLY",
              "The reply target is invalid."
            );
          }
          const original = await AppointmentChatMessage.findOne({
            appointmentID,
            messageID: payload.replyToMessageID,
          });
          if (!original) {
            return fail(
              socket,
              acknowledge,
              "INVALID_REPLY",
              "The message you are replying to could not be found."
            );
          }
          replyTo = {
            messageID: original.messageID,
            senderName: original.senderName || "Participant",
            content: original.content || "",
            messageType: original.messageType || "text",
            ...(original.mediaURL ? { mediaURL: original.mediaURL } : {}),
          };
        }
        const messageFields = {
          messageID: v4(),
          roomID: room.roomID,
          appointmentID,
          senderID: user.clodocsID,
          senderRole: user.role,
          senderName: `${user.firstName} ${user.lastName}`.trim(),
          content: content.trim(),
          messageType,
          ...(messageType !== "text"
            ? {
                mediaURL: payload.mediaURL,
                mediaPublicID: payload.mediaPublicID,
                mediaMimeType: payload.mediaMimeType,
                ...(messageType === "voice" && durationMs > 0
                  ? { durationMs }
                  : {}),
              }
            : {}),
          ...(replyTo ? { replyTo } : {}),
          ...(clientMessageID ? { clientMessageID } : {}),
        };
        let message = clientMessageID
          ? await AppointmentChatMessage.findOne({
              appointmentID,
              senderID: user.clodocsID,
              clientMessageID,
            })
          : null;
        if (!message) {
          try {
            message = await AppointmentChatMessage.create(messageFields);
          } catch (error) {
            if (error.code !== 11000 || !clientMessageID) throw error;
            message = await AppointmentChatMessage.findOne({
              appointmentID,
              senderID: user.clodocsID,
              clientMessageID,
            });
            if (!message) throw error;
          }
        }
        const outgoingMessage = {
          messageID: message.messageID,
          appointmentID,
          clientMessageID: message.clientMessageID || clientMessageID,
          senderID: message.senderID,
          senderRole: message.senderRole,
          senderName: message.senderName,
          content: message.content,
          messageType: message.messageType || "text",
          ...(message.mediaURL ? { mediaURL: message.mediaURL } : {}),
          ...(message.mediaPublicID
            ? { mediaPublicID: message.mediaPublicID }
            : {}),
          ...(message.mediaMimeType
            ? { mediaMimeType: message.mediaMimeType }
            : {}),
          ...(message.durationMs ? { durationMs: message.durationMs } : {}),
          ...(message.replyTo ? { replyTo: message.replyTo } : {}),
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
        const isTyping = payload.isTyping !== false;
        socket.to(`appointment:${appointmentID}`).emit("appointment:typing", {
          appointmentID,
          senderID: user.clodocsID,
          senderRole: user.role,
          senderName: `${user.firstName} ${user.lastName}`.trim(),
          isTyping,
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
      for (const timer of socket.data.chatEndTimers.values()) {
        clearTimeout(timer);
      }
      socket.data.chatEndTimers.clear();
    });
  });
};

module.exports = initializeAppointmentChat;

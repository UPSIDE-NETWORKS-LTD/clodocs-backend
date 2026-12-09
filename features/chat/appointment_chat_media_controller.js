const {
  findParticipantAppointment,
  isChatOpen,
} = require("./appointment_chat_service");
const { isAllowedChatMedia } = require("./chat_media");
const {
  getAuthenticatedMediaUrl,
  uploadToCloudinary,
} = require("../../config/media_services/cloudinary/upload_to_cloudinary");

const uploadMedia = async (req, res) => {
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
    if (!isChatOpen(appointment)) {
      return res.status(409).json({
        title: "Chat Unavailable",
        message: "Media can only be uploaded while the appointment chat is open.",
      });
    }
    if (
      !req.file ||
      !isAllowedChatMedia({
        buffer: req.file.buffer,
        mimeType: req.file.mimetype,
      })
    ) {
      return res.status(400).json({
        title: "Invalid Media",
        message: "The selected file is empty, unsupported, or invalid.",
      });
    }

    let uploaded;
    try {
      uploaded = await uploadToCloudinary({
        buffer: req.file.buffer,
        user: req.chatUser,
        mimetype: req.file.mimetype,
        folder: "chat",
      });
    } catch (error) {
      console.error("Cloudinary appointment chat upload failed:", error.message);
      return res.status(502).json({
        title: "Media Upload Failed",
        message: "Unable to upload this media. Please try again.",
      });
    }
    if (!uploaded || typeof uploaded.secure_url !== "string" || !uploaded.public_id) {
      throw new Error("Cloudinary returned an incomplete upload result.");
    }
    return res.status(201).json({
      title: "Media Uploaded",
      media: {
        url: getAuthenticatedMediaUrl(
          uploaded.public_id,
          uploaded.resource_type
        ),
        publicID: uploaded.public_id,
        mimeType: req.file.mimetype,
        resourceType: uploaded.resource_type,
        bytes: uploaded.bytes,
        durationSeconds: uploaded.duration,
      },
    });
  } catch (error) {
    console.error("Unable to upload appointment chat media:", error.message);
    return res.status(500).json({
      title: "Server Error",
      message: "Unable to process this media upload.",
    });
  }
};

module.exports = { uploadMedia };

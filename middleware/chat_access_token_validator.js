const { getChatIdentity } = require("../features/chat/chat_identity");
const Patient = require("../features/patients/model/patient_model");
const Doctor = require("../features/doctors/model/doctors_model");

const chatAccessTokenValidator = async (req, res, next) => {
  const authorization = req.headers.authorization || "";
  const token =
    req.headers["x-access-token"] ||
    (authorization.startsWith("Bearer ") && authorization.slice(7));
  const identity = getChatIdentity(token);
  if (!identity) {
    return res.status(401).json({
      title: "Unauthorized",
      message: "A valid patient or doctor access token is required.",
    });
  }
  try {
    const Account = identity.role === "patient" ? Patient : Doctor;
    const account = await Account.findOne({
      clodocsID: identity.clodocsID,
    }).select("isApproved");
    if (!account) {
      return res.status(401).json({
        title: "Unauthorized",
        message: "The authenticated account no longer exists.",
      });
    }
    if (identity.role === "doctor" && !account.isApproved) {
      return res.status(403).json({
        title: "Doctor Approval Required",
        message: "Only approved doctors may access appointment chat.",
      });
    }
  } catch (error) {
    console.error("Unable to validate appointment chat account:", error.message);
    return res.status(500).json({
      title: "Server Error",
      message: "Unable to validate the chat account.",
    });
  }
  req.chatUser = identity;
  return next();
};

module.exports = chatAccessTokenValidator;

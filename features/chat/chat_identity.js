const jwt = require("jsonwebtoken");

const getChatIdentity = (token) => {
  if (!token) return null;

  try {
    const decoded = jwt.verify(token, process.env.PATIENT_ACCESS_SECRET_KEY);
    if (decoded.patient && decoded.patient.clodocsID) {
      return {
        clodocsID: decoded.patient.clodocsID,
        firstName: decoded.patient.firstName || "",
        lastName: decoded.patient.lastName || "",
        role: "patient",
      };
    }
  } catch (error) {
    // Try the doctor token secret below.
  }

  try {
    const decoded = jwt.verify(token, process.env.ACCESS_TOKEN_SECRET_KEY);
    if (decoded.doctor && decoded.doctor.clodocsID) {
      return {
        clodocsID: decoded.doctor.clodocsID,
        firstName: decoded.doctor.firstName || "",
        lastName: decoded.doctor.lastName || "",
        role: "doctor",
      };
    }
  } catch (error) {
    return null;
  }
  return null;
};

module.exports = { getChatIdentity };

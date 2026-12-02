const jwt = require("jsonwebtoken");
const { v4 } = require("uuid");
const Patient = require("../patients/model/patient_model");
const Doctor = require("../doctors/model/doctors_model");
const Wallet = require("../payment/model/wallet_model");
const { ensurePatientEmr } = require("../emr/service/emr_service");
const {
  GoogleIdentityError,
  verifyGoogleIdToken,
} = require("./google_identity");

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const publicAccount = (account) => {
  const result = account.toObject();
  delete result.password;
  delete result.googleId;
  delete result.otpCode;
  delete result.otpExpires;
  return result;
};

const ensureAccountRecords = async (account, role) => {
  const patientID =
    role === "patient" ? account.patientID : account.clodocsID;
  try {
    await Wallet.findOneAndUpdate(
      { patientID },
      {
        $setOnInsert: {
          clodocsID: account.clodocsID,
          patientID,
          balance: 0,
          currency: "NGN",
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  } catch (error) {
    if (error.code !== 11000) throw error;
    const wallet = await Wallet.findOne({ patientID });
    if (!wallet) throw error;
  }
  if (role === "patient") {
    await ensurePatientEmr(account);
  }
};

const authenticateGoogle = async (req, res, role, registerOnly) => {
  try {
    const identity = await verifyGoogleIdToken(
      req.body && (req.body.idToken || req.body.credential)
    );
    const Model = role === "patient" ? Patient : Doctor;
    const emailPattern = new RegExp(`^${escapeRegex(identity.email)}$`, "i");
    let account = await Model.findOne({
      $or: [{ googleId: identity.googleId }, { email: emailPattern }],
    });

    if (registerOnly && account) {
      return res.status(409).json({
        title: "Account Already Exists",
        message: "Sign in with Google to access this account.",
      });
    }
    if (!registerOnly && !account) {
      return res.status(404).json({
        title: "Account Not Found",
        message: "Register with Google before signing in.",
      });
    }
    if (account && account.googleId && account.googleId !== identity.googleId) {
      return res.status(409).json({
        title: "Google Account Mismatch",
        message: "This email is already linked to a different Google account.",
      });
    }

    if (!account) {
      account = new Model({
        clodocsID: v4(),
        ...(role === "patient" ? { patientID: `CLOD-P-${v4()}` } : {}),
        firstName: identity.firstName,
        lastName: identity.lastName,
        email: identity.email,
        profileImage: identity.profileImage,
        googleId: identity.googleId,
        ...(role === "patient"
          ? { isEmailValid: true }
          : { isEmailVerified: true }),
      });
      await account.save();
    } else if (!account.googleId) {
      account.googleId = identity.googleId;
      if (role === "patient") account.isEmailValid = true;
      else account.isEmailVerified = true;
      await account.save();
    }

    await ensureAccountRecords(account, role);

    const secret =
      role === "patient"
        ? process.env.PATIENT_ACCESS_SECRET_KEY
        : process.env.ACCESS_TOKEN_SECRET_KEY;
    if (!secret) {
      throw new GoogleIdentityError(
        `${role} authentication is not configured on this server.`,
        503
      );
    }

    const accountDetails =
      role === "patient"
        ? {
            clodocsID: account.clodocsID,
            firstName: account.firstName,
            lastName: account.lastName,
            email: account.email,
          }
        : {
            id: account.id,
            clodocsID: account.clodocsID,
            firstName: account.firstName,
            lastName: account.lastName,
            email: account.email,
          };
    const accessToken = jwt.sign(
      { [role]: accountDetails },
      secret,
      { expiresIn: role === "patient" ? "30d" : "2d" }
    );

    return res.status(registerOnly ? 201 : 200).json({
      title: registerOnly ? "Google Registration Successful" : "Login Successful",
      [role]: {
        accessToken,
        ...publicAccount(account),
      },
    });
  } catch (error) {
    const statusCode = error.statusCode || (error.code === 11000 ? 409 : 500);
    return res.status(statusCode).json({
      title: statusCode === 500 ? "Server Error" : "Google Authentication Failed",
      message:
        statusCode === 500
          ? "Unable to complete Google authentication."
          : error.message,
    });
  }
};

const patientGoogleLogin = (req, res) =>
  authenticateGoogle(req, res, "patient", false);
const patientGoogleRegister = (req, res) =>
  authenticateGoogle(req, res, "patient", true);
const doctorGoogleLogin = (req, res) =>
  authenticateGoogle(req, res, "doctor", false);
const doctorGoogleRegister = (req, res) =>
  authenticateGoogle(req, res, "doctor", true);

module.exports = {
  patientGoogleLogin,
  patientGoogleRegister,
  doctorGoogleLogin,
  doctorGoogleRegister,
};

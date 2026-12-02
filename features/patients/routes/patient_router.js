const router = require("express").Router();
const PatientController = require("../controller/patient_controller");
const GoogleAuthController = require("../../auth/google_auth_controller");
const patientAccessTokenValidator = require("../../../middleware/patient_access_token_validator");
const doctorAccessTokenValidator = require("../../../middleware/access_token_validator");

router.post("/register", PatientController.registerPatient);
router.post("/login", PatientController.patientLogin);
router.post("/google-register", GoogleAuthController.patientGoogleRegister);
router.post("/google-login", GoogleAuthController.patientGoogleLogin);
router.get(
  "/patients",
  doctorAccessTokenValidator,
  PatientController.getAllPatient
);
router.get(
  "/my-profile",
  patientAccessTokenValidator,
  PatientController.patientProfile
);

router.put(
  "/update-password",
  patientAccessTokenValidator,
  PatientController.updatePatientPassword
);
router.put(
  "/update-profile",
  patientAccessTokenValidator,
  PatientController.updatePatientProfile
);
router.put(
  "/reset-password",
  PatientController.verifyResetPasswordOTPAndResetPassword
);
router.put(
  "/verify-email",
  patientAccessTokenValidator,
  PatientController.emailOTPVerification
);
router.post(
  "/email-verification-otp",
  patientAccessTokenValidator,
  PatientController.sendEmailVerificationOTP
);
router.post(
  "/forgot-password-otp",
  PatientController.sendForgotPasswordVerificationOTP
);

module.exports = router;

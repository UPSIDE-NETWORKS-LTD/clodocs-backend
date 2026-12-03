const route = require("express").Router();
const DoctorController = require("../controller/doctors_controller");
const GoogleAuthController = require("../../auth/google_auth_controller");
const accessTokenValidator = require("../../../middleware/access_token_validator");
const patientAccessTokenValidator = require("../../../middleware/patient_access_token_validator");

route.post("/register", DoctorController.registerDoctor);
route.post("/login", DoctorController.doctorLogin);
route.post("/google-register", GoogleAuthController.doctorGoogleRegister);
route.post("/google-login", GoogleAuthController.doctorGoogleLogin);
route.post("/generate", DoctorController.createWalletForExistingDoctors);
route.put(
  "/update-profile",
  accessTokenValidator,
  DoctorController.updateDoctorProfile
);
route.get(
  "/doctor-profile",
  accessTokenValidator,
  DoctorController.doctorProfile
);

route.put(
  "/update-password",
  accessTokenValidator,
  DoctorController.updatePassword
);

route.get("/search-doctors", DoctorController.searchForValidDoctors);
route.get("/filter-doctors", DoctorController.filterDoctors);

route.get(
  "/available-doctors",
  patientAccessTokenValidator,
  DoctorController.getAllValidDoctor
);
route.get("/available-doctors/all", DoctorController.getAllDoctor);
route.get(
  "/doctor-by-id/:docID",
  patientAccessTokenValidator,
  DoctorController.doctorByID
);
route.delete(
  "/delete-profile",
  accessTokenValidator,
  DoctorController.deleteDoctorProfile
);

route.post(
  "/doctor-view",
  patientAccessTokenValidator,
  DoctorController.doctorProfileViewCount
);

route.post(
  "/review-doctor",
  patientAccessTokenValidator,
  DoctorController.reviewDoctor
);

route.post(
  "/forgot-password-otp",
  DoctorController.sendForgotPasswordVerificationOTP
);

route.put(
  "/reset-password",
  DoctorController.verifyResetPasswordOTPAndResetPassword
);

route.post(
  "/email-verification-otp",
  accessTokenValidator,
  DoctorController.sendEmailVerificationOTP
);

route.put(
  "/verify-email",
  accessTokenValidator,
  DoctorController.emailOTPVerification
);

module.exports = route;

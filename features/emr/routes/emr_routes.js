const route = require("express").Router();
const EMRController = require("../controller/emr_controller");
const doctorAccessTokenValidator = require("../../../middleware/access_token_validator");
const patientAccessTokenValidator = require("../../../middleware/patient_access_token_validator");

route.get("/my-emr", patientAccessTokenValidator, EMRController.getPatientEmr);
route.put("/update-emr", patientAccessTokenValidator, EMRController.updatePatientEmr);
route.post(
  "/my-emr/medical-history",
  patientAccessTokenValidator,
  EMRController.addPatientMedicalHistory
);
route.get(
  "/access-requests",
  patientAccessTokenValidator,
  EMRController.getPatientEmrAccessRequests
);
route.patch(
  "/access-requests/:requestID",
  patientAccessTokenValidator,
  EMRController.respondToEmrAccessRequest
);

route.post(
  "/doctor/access-requests",
  doctorAccessTokenValidator,
  EMRController.requestPatientEmrAccess
);
route.get(
  "/doctor/patients/:patientID",
  doctorAccessTokenValidator,
  EMRController.getDoctorPatientEmr
);
route.post(
  "/doctor/patients/:patientID/medical-history",
  doctorAccessTokenValidator,
  EMRController.addDoctorMedicalHistory
);

module.exports = route;

const router = require("express").Router();
const rescheduleController = require("../controller/reschedule_controller");
const PatientTokenValidator = require("../../../middleware/patient_access_token_validator");
const DoctorTokenValidator = require("../../../middleware/access_token_validator");

router.post(
  "/send-request",
  PatientTokenValidator,
  rescheduleController.requestReschedule
);

router.get(
  "/my-requests",
  PatientTokenValidator,
  rescheduleController.getAllPatientRescheduledAppointments
);

router.get(
  "/doctor-requests",
  DoctorTokenValidator,
  rescheduleController.getDoctorRescheduleRequests
);

router.post(
  "/doctor-respond",
  DoctorTokenValidator,
  rescheduleController.respondToRescheduleRequest
);

module.exports = router;

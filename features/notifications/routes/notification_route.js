const router = require("express").Router();
const notificationController = require("../controller/notification_controller");
const doctorAccesstokenValidator = require("../../../middleware/access_token_validator");
const patientAccesstokenValidator = require("../../../middleware/patient_access_token_validator");

router.get(
  "/patient-notifications",
  patientAccesstokenValidator,
  notificationController.getAllPatientNotification
);

router.post(
  "/mark-patient-notifications-as-read",
  patientAccesstokenValidator,
  notificationController.markPatientNotificationAsRead
);

router.get(
  "/doctor-notifications",
  doctorAccesstokenValidator,
  notificationController.getAllDcotorNotification
);

router.get(
  "/patient-notification-settings",
  patientAccesstokenValidator,
  notificationController.getPatientNotificationSettings
);

router.get(
  "/doctor-notification-settings",
  doctorAccesstokenValidator,
  notificationController.getDoctorNotificationSettings
);

router.delete(
  "/patient-delete-notification",
  patientAccesstokenValidator,
  notificationController.deletePatientNotification
);

router.delete(
  "/doctor-delete-notification",
  doctorAccesstokenValidator,
  notificationController.deleteDoctorNotification
);

router.post(
  "/patient-toggle-notification",
  patientAccesstokenValidator,
  notificationController.togglePatientNotificationSetting
);

router.post(
  "/doctor-toggle-notification",
  doctorAccesstokenValidator,
  notificationController.toggleDoctorNotificationSetting
);

module.exports = router;

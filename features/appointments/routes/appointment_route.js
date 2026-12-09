const route = require("express").Router();
const patientAccessTokenValidator = require("../../../middleware/patient_access_token_validator");
const doctorAccessTokenValidator = require("../../../middleware/access_token_validator");
const appointmentController = require("../controller/appointment_controller");

route.post(
  "/book-appointment",
  patientAccessTokenValidator,
  appointmentController.bookAppointment
);

route.post(
  "/cancel-appointment/doctor",
  doctorAccessTokenValidator,
  appointmentController.cancelAppointment
);

route.post(
  "/complete-appointment/doctor",
  doctorAccessTokenValidator,
  appointmentController.completeAppointment
);

route.post(
  "/extend-appointment/doctor",
  doctorAccessTokenValidator,
  appointmentController.extendAppointment
);

route.post(
  "/reschedule-appointment/doctor",
  doctorAccessTokenValidator,
  appointmentController.rescheduleAppointmentByDoctor
);

route.post(
  "/cancel-appointment/patient",
  patientAccessTokenValidator,
  appointmentController.PatientCancelAppointment
);

route.get(
  "/patient-appointments/upcoming",
  patientAccessTokenValidator,
  appointmentController.patientUpcomingAppointments
);

route.get(
  "/patient-appointments/cancelled",
  patientAccessTokenValidator,
  appointmentController.patientCancelledAppointments
);

route.get(
  "/patient-appointments/completed",
  patientAccessTokenValidator,
  appointmentController.patientCompletedAppointments
);

route.get(
  "/patient-appointments/missed",
  patientAccessTokenValidator,
  appointmentController.patientMissedAppointments
);

route.post(
  "/track-patient-appointments",
  patientAccessTokenValidator,
  appointmentController.trackAppointment
);

route.get(
  "/doctors/:doctorID/slots",
  patientAccessTokenValidator,
  appointmentController.getDoctorAppointmentSlotsForPatient
);

route.get(
  "/doctors-appointments/upcoming",
  doctorAccessTokenValidator,
  appointmentController.allDoctorsUpcomingAppointment
);

route.get(
  "/doctors-appointments/cancelled",
  doctorAccessTokenValidator,
  appointmentController.allDoctorsCancelledAppointment
);

route.get(
  "/doctors-appointments/missed",
  doctorAccessTokenValidator,
  appointmentController.allDoctorsMissedAppointment
);

route.get(
  "/doctors-appointments/completed",
  doctorAccessTokenValidator,
  appointmentController.allDoctorsCompletedAppointment
);

route.post(
  "/update-availability/doctor",
  doctorAccessTokenValidator,
  appointmentController.setDoctorsAvailability
);

route.get(
  "/get-availability/doctor",
  doctorAccessTokenValidator,
  appointmentController.getDoctorAvailability
);
module.exports = route;

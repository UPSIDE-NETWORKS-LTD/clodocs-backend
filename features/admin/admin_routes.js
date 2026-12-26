const router = require("express").Router();
const controller = require("./admin_controller");
const adminAuth = require("./admin_middleware");

router.post("/login", controller.login);
router.use(adminAuth);
router.get("/dashboard", controller.dashboard);
router.get("/patients", controller.getPatients);
router.patch("/patients/:id", controller.updatePatient);
router.delete("/patients/:id", controller.deletePatient);
router.get("/doctors", controller.getDoctors);
router.patch("/doctors/:id", controller.updateDoctor);
router.delete("/doctors/:id", controller.deleteDoctor);
router.get("/appointments", controller.getAppointments);
router.post("/appointments/:id/cancel", controller.cancelAppointment);
router.post("/appointments/:id/reschedule", controller.rescheduleAppointment);
router.get("/transactions", controller.getTransactions);

module.exports = router;

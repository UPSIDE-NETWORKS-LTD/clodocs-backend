const router = require("express").Router();
const AmbulanceController = require("../controller/ambulance_controller");
const PatientAccessTokenValidator = require("../../../middleware/patient_access_token_validator");

router.get(
  "/available-ambulance",
  PatientAccessTokenValidator,
  AmbulanceController.availableAmbulance
);

router.post("/register-ambulance", AmbulanceController.registerAmbulance);

router.get("/deactivate-ambulance", AmbulanceController.deactivateAmbulance);

router.delete("/delete-ambulance", AmbulanceController.deleteAmbulanceService);

module.exports = router;

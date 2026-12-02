const router = require("express").Router();
const PaymentController = require("../controller/payment_controller");
const patientAccessTokenValidator = require("../../../middleware/patient_access_token_validator");
const DoctorAccessTokenValidator = require("../../../middleware/access_token_validator");

router.post("/charge-card", PaymentController.chargeCard);
router.get(
  "/my-wallet",
  patientAccessTokenValidator,
  PaymentController.getPatientWallet
);

router.get(
  "/doctor-wallet",
  DoctorAccessTokenValidator,
  PaymentController.getDoctorWallet
);

module.exports = router;

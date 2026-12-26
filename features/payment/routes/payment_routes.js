const router = require("express").Router();
const PaymentController = require("../controller/payment_controller");
const patientAccessTokenValidator = require("../../../middleware/patient_access_token_validator");
const DoctorAccessTokenValidator = require("../../../middleware/access_token_validator");

router.get("/paystack-public-config", PaymentController.getPaystackPublicConfig);
router.post(
  "/charge-card",
  patientAccessTokenValidator,
  PaymentController.chargeCard
);
router.post(
  "/doctor-charge-card",
  DoctorAccessTokenValidator,
  PaymentController.chargeCard
);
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

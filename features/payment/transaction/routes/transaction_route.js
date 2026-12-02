const router = require("express").Router();
const TransactionController = require("../controller/transaction_controller");
const AccessTokenValidator = require("../../../../middleware/patient_access_token_validator");

router.get(
  "/my-transactions",
  AccessTokenValidator,
  TransactionController.getPatientTransactions
);

module.exports = router;

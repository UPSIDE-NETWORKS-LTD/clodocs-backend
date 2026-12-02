const router = require("express").Router();
const patientAuthValidator = require("../../../../middleware/patient_access_token_validator");
const doctorAuthValidator = require("../../../../middleware/access_token_validator");
const PharmacyController = require("../controller/phamarcy_controller");

// Apply for a new store (protected by both patient and doctor auth)
router.post("/store-application", PharmacyController.applyForStore);

router.get("/stores/:storeId", PharmacyController.getStoreById);

router.get("/stores/search", PharmacyController.searchStores);

router.get("/stores", PharmacyController.getAllStores);

router.get("/stores/vendor/:vendorId", PharmacyController.getStoresByVendor);

module.exports = router;

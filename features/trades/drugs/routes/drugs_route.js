const router = require("express").Router();
const DrugsController = require("../controller/drugs_controller");

// Drug routes
router.post("/create-drugs", DrugsController.createDrug);
router.get("/single-drug/:drugId", DrugsController.getDrugById);
router.get("/drugs", DrugsController.getAllDrugs);
router.delete("/delete-drug/:drugId", DrugsController.deleteDrug);
router.put("/update-drug/:drugId", DrugsController.updateDrug);
router.get("/search-drugs/search", DrugsController.searchDrugs);
router.get("/drugs/store/:storeId", DrugsController.getDrugsByStore);

module.exports = router;

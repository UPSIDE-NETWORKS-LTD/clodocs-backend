const testController = require("../controller/clobot_api_key_controller");

const ClobotAPIKeyRoute = require("express").Router();

ClobotAPIKeyRoute.post("/create-api-key", testController.postAPIKeys);

ClobotAPIKeyRoute.get("/get-api-key", testController.getAPIKeys);

module.exports = ClobotAPIKeyRoute;

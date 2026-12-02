const express = require("express");
const { processPaystackWebhook } = require("../hooks/pay_stack_web_hook");

const router = express.Router();

router.post("/paystack/webhook", processPaystackWebhook);

module.exports = router;

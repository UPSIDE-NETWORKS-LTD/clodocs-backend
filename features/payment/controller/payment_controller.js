const axios = require("axios");
const Patient = require("../../patients/model/patient_model");
const DoctorModel = require("../../doctors/model/doctors_model");
const WalletModel = require("../model/wallet_model");
const { getPaystackConfig } = require("../../../config/paystack_config");

const url = "https://api.paystack.co/transaction/initialize";

const chargeCardService = async (email, amount, metadata) => {
  const url = "https://api.paystack.co/transaction/initialize";

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${getPaystackConfig().secretKey}`,
  };

  const data = {
    email: email,
    amount: amount,
    metadata,
  };

  try {
    const response = await axios.post(url, data, { headers });

    // ✅ Success Case: Return an object with success: true
    return {
      success: true,
      data: response.data,
      message: "Payment Initialized Successfully",
    };
  } catch (error) {
    // ❌ Error Handling: Return an object with success: false
    // We map the specific Axios errors to a clean return object

    let errorMessage = "An error occurred";
    let errorDetails = null;
    let statusCode = 500;

    if (error.response) {
      // Server responded with a status code outside 2xx
      errorMessage = "Payment Provider Error";
      errorDetails = error.response.data;
      statusCode = error.response.status;
    } else if (error.request) {
      // Request made but no response
      errorMessage = "No response from Payment Provider";
      statusCode = 503; // Service Unavailable
    } else {
      // Setup error
      errorMessage = error.message;
    }

    return {
      success: false,
      status: statusCode,
      message: errorMessage,
      error: errorDetails,
    };
  }
};

const chargeCard = async (req, res) => {
  try {
    const accountType = req.patient ? "patient" : req.doctor ? "doctor" : null;
    const clodocsID = req.patient?.clodocsID || req.doctor?.clodocsID;
    const amount = Number(req.body.amount);
    if (!accountType || !clodocsID) {
      return res.status(401).json({ message: "Authentication required" });
    }
    if (!Number.isFinite(amount) || amount <= 0) {
      return res.status(400).json({ message: "A valid positive amount is required" });
    }
    const account =
      accountType === "patient"
        ? await Patient.findOne({ clodocsID })
        : await DoctorModel.findOne({ clodocsID });
    if (!account?.email) {
      return res.status(404).json({ message: "Account email not found" });
    }
    const secret = getPaystackConfig().secretKey;
    if (!secret) {
      return res.status(500).json({ message: "Paystack secret key is not configured" });
    }
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${secret}`,
    };
    const data = {
      email: account.email,
      amount: Math.round(amount * 100),
      metadata: { accountType, clodocsID, purpose: "wallet_top_up" },
    };
    if (req.body.callback_url) data.callback_url = req.body.callback_url;
    const response = await axios.post(url, data, { headers });
    res.status(200).json({
      message: "Checkout initialized",
      data: response.data,
    });
  } catch (error) {
    if (error.response) {
      res.status(error.response.status).json({
        message: "Payment initialization failed",
        error: error.response.data,
      });
    } else if (error.request) {
      res.status(503).json({ message: "No response from Paystack" });
    } else {
      res.status(500).json({ message: "An error occurred", error: error.message });
    }
  }
};

const getPatientWallet = async (req, res) => {
  try {
    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message:
          "Please you are expected to login before performing this action",
      });
    } else {
      const userWallet = await WalletModel.findOne({
        patientID: patient.patientID,
      });
      res.status(200).json({
        title: "Success",
        data: userWallet,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};
const getDoctorWallet = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      res.status(400).json({
        title: "Login Required",
        message:
          "Please you are expected to login before performing this action",
      });
    } else {
      const userWallet = await WalletModel.findOne({
        patientID: doctor.clodocsID,
      });
      res.status(200).json({
        title: "Success",
        data: userWallet,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const getPaystackPublicConfig = (_req, res) => {
  try {
    const { publicKey } = getPaystackConfig();
    return res.status(200).json({
      title: "Success",
      data: { publicKey },
    });
  } catch (error) {
    return res.status(500).json({
      title: "Paystack Configuration Error",
      message: error.message,
    });
  }
};

module.exports = {
  chargeCard,
  getPatientWallet,
  getDoctorWallet,
  chargeCardService,
  getPaystackPublicConfig,
};

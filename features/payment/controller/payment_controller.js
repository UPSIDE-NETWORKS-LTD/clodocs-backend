const axios = require("axios");
const Patient = require("../../patients/model/patient_model");
const DoctorModel = require("../../doctors/model/doctors_model");
const WalletModel = require("../model/wallet_model");

const url = "https://api.paystack.co/transaction/initialize";

const chargeCardService = async (email, amount, metadata) => {
  const url = "https://api.paystack.co/transaction/initialize";

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${process.env.PAY_STACK_SECRET}`,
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
    const { email, amount } = req.body;
    const headers = {
      "Content-Type": "application/json",
      Authorization: `Bearer ${process.env.PAY_STACK_SECRET}`,
    };

    const data = {
      email: email,
      amount: amount,
    };

    // Use Axios to make the request
    const response = await axios.post(url, data, { headers });

    console.log("Response:", response.data);
    res.status(200).json({
      message: "Payment Successful",
      data: response.data,
    });
  } catch (error) {
    // Handle errors
    if (error.response) {
      // The request was made and the server responded with a status code
      // that falls out of the range of 2xx
      console.log("Payment Failed:", error.response.data);
      res.status(error.response.status).json({
        message: "Payment Failed",
        error: error.response.data,
      });
    } else if (error.request) {
      // The request was made but no response was received
      console.log("No Response:", error.request);
      res.status(500).json({
        message: "No Response from Paystack",
      });
    } else {
      // Something happened in setting up the request that triggered an error
      console.log("Error:", error.message);
      res.status(500).json({
        message: "An error occurred",
        error: error.message,
      });
    }
  }
};

async function createDedicatedVirtualAccount(params, secretKey) {
  try {
    const url = "https://api.paystack.co/dedicated_account";

    const headers = {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    };

    console.log("Virtual Account Params:", params);

    const body = {
      customer: params.customer,
      preferred_bank: params.preferred_bank,
      first_name: params.first_name,
      last_name: params.last_name,
      phone: params.phone,
      email: params.email,
    };

    // Add optional parameters if provided
    if (params.subaccount) body.subaccount = params.subaccount;
    if (params.split_code) body.split_code = params.split_code;

    const response = await axios.post(url, body, { headers });

    return response.data;
  } catch (error) {
    // Handle Axios errors
    if (error.response) {
      // The request was made and the server responded with a status code
      // that falls out of the range of 2xx
      throw new Error(
        `Paystack API error: ${
          error.response.data.message || error.response.statusText
        }`,
      );
    } else if (error.request) {
      // The request was made but no response was received
      throw new Error("No response received from Paystack API");
    } else {
      // Something happened in setting up the request that triggered an Error
      throw new Error(`Error setting up API request: ${error.message}`);
    }
  }
}

// Create Paystack customer
async function createPaystackCustomer(customerData, secretKey) {
  try {
    const url = `${PAYSTACK_BASE_URL}/customer`;
    const headers = {
      Authorization: `Bearer ${secretKey}`,
      "Content-Type": "application/json",
    };

    const response = await axios.post(url, customerData, { headers });
    return response.data.data;
  } catch (error) {
    if (error.response) {
      throw new Error(
        `Paystack API error: ${error.response.data.message || error.message}`,
      );
    }
    throw new Error(`Paystack customer creation failed: ${error.message}`);
  }
}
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
module.exports = {
  chargeCard,
  createDedicatedVirtualAccount,
  getPatientWallet,
  getDoctorWallet,
  chargeCardService,
};

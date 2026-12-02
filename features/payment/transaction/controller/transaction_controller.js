const Patient = require("../../../patients/model/patient_model");
const WalletModel = require("../../model/wallet_model");
const Transaction = require("../model/transaction_model");

const getPatientTransactions = async (req, res) => {
  try {
    // 1. Find patient by clodocsID
    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });

    if (!patient) {
      return res.status(404).json({
        title: "Not Found",
        message: "Patient not found.",
      });
    }

    // 2. Find wallet by patientID (custom ID 'CLOD-P1926')
    const userWallet = await WalletModel.findOne({
      patientID: patient.patientID,
    });

    if (!userWallet) {
      return res.status(404).json({
        title: "Not Found",
        message: "Wallet not found for this patient.",
      });
    }

    // 3. OPTION 1: Get transactions from wallet's transactions array (preferred)
    const transactions = await Transaction.find({
      _id: { $in: userWallet.transactions },
    });

    // OR OPTION 2: Get transactions by wallet's _id (ObjectId)
    // const transactions = await Transaction.find({
    //   walletID: userWallet._id
    // });

    res.status(200).json({
      title: "Success",
      data: transactions,
    });
  } catch (e) {
    console.error("Transaction Error:", e);
    res.status(500).json({
      title: "Server Error",
      message: e.message,
    });
  }
};

module.exports = {
  getPatientTransactions,
};

const crypto = require("crypto");
const WalletModel = require("../../payment/model/wallet_model");
const TransactionModel = require("../transaction/model/transaction_model");
const AppointmentModel = require("../../appointments/model/appointment_model");
const DoctorModel = require("../../doctors/model/doctors_model");
const NotificationController = require("../../notifications/controller/notification_controller");

const processPaystackWebhook = async (req, res) => {
  try {
    // Validate Paystack signature
    const secret = process.env.PAYSTACK_SECRET_KEY;
    const hash = crypto
      .createHmac("sha512", secret)
      .update(JSON.stringify(req.body))
      .digest("hex");

    if (hash !== req.headers["x-paystack-signature"]) {
      console.error("Invalid webhook signature");
      return res.sendStatus(400);
    }

    const event = req.body;
    console.log("Received Paystack webhook event:", event.event);

    // Immediately acknowledge receipt
    res.sendStatus(200);

    // Process the event asynchronously
    try {
      switch (event.event) {
        case "transfer.success":
          await handleTransferSuccess(event.data);
          break;

        case "transfer.failed":
          await handleTransferFailed(event.data);
          break;

        case "charge.success":
          await handlePaymentSuccess(event.data);
          break;

        case "charge.failed":
          await handleAppointmentPaymentFailure(event.data);
          break;

        case "dedicatedaccount.assign.success":
          await handleDedicatedAccountUpdate(event.data);
          break;

        default:
          console.log("Unhandled event type:", event.event);
      }
    } catch (processError) {
      console.error("Error processing webhook:", processError);
    }
  } catch (error) {
    console.error("Webhook error:", error);
    res.sendStatus(500);
  }
};

// Helper function to create transaction
const createTransaction = async (
  wallet,
  data,
  type,
  description,
  paymentMethod
) => {
  const transaction = new TransactionModel({
    walletID: wallet._id,
    type,
    amount: data.amount / 100, // Convert from kobo to Naira
    reference: data.reference,
    description,
    paymentMethod,
    metadata: { paystackData: data },
  });

  await transaction.save();
  return transaction;
};

const handleTransferSuccess = async (data) => {
  try {
    const wallet = await WalletModel.findOne({
      "bankDetails.accountNumber": data.recipient.details.account_number,
    });

    if (!wallet) {
      console.error(
        "Wallet not found for account:",
        data.recipient.details.account_number
      );
      return;
    }

    const transaction = await createTransaction(
      wallet,
      data,
      "credit",
      "Bank transfer received",
      "bank_transfer"
    );

    await WalletModel.findByIdAndUpdate(wallet._id, {
      $inc: { balance: data.amount / 100 },
      $push: { transactions: transaction._id },
      lastTransactionDate: new Date(),
    });

    console.log(`Transfer success processed for wallet ${wallet._id}`);
  } catch (error) {
    console.error("Error processing transfer success:", error);
  }
};

const handlePaymentSuccess = async (data) => {
  try {
    const appointmentID = data.metadata && data.metadata.appointmentID;
    if (appointmentID) {
      const appointment = await AppointmentModel.findOne({
        appointmentID,
        paymentReference: data.reference,
        status: "pending_payment",
      });
      if (!appointment) {
        console.error(
          "[Appointment Payment] No pending appointment matches the payment reference"
        );
        return;
      }
      if (Number(data.amount) !== Number(appointment.paymentAmount)) {
        console.error(
          `[Appointment Payment] Amount mismatch for appointment ${appointmentID}`
        );
        return;
      }

      appointment.status = "upcoming";
      await appointment.save();
      const doctor = await DoctorModel.findOne({
        clodocsID: appointment.doctor.clodocsID,
      });
      if (doctor) {
        await NotificationController.addDoctorNotification({
          clodocsID: doctor.clodocsID,
          title: "New Appointment",
          message: `${appointment.patient.firstName} has booked an appointment with you.`,
          type: "appointmentNotifications",
          image: appointment.patient.profileImage,
        });
      }
      await NotificationController.addPatientNotification({
        clodocsID: appointment.patient.clodocsID,
        title: "Appointment Scheduled Successfully",
        message: "Your appointment payment was successful and is confirmed.",
        type: "appointmentNotifications",
        image: appointment.doctor.profileImage,
      });
      return;
    }

    console.log("[Payment] Starting processing...");
    console.log("[Payment] Reference:", data.reference);
    console.log("[Payment] Amount:", data.amount);

    // 1. EXTRACT ACCOUNT NUMBER - From multiple possible locations
    const accountNumber =
      data.metadata?.receiver_account_number ||
      data.authorization?.receiver_bank_account_number ||
      data.metadata?.custom_fields?.find(
        (f) => f.variable_name === "receiver_account_number"
      )?.value;

    if (!accountNumber) {
      console.error("[Payment Error] No account number found in webhook data");
      return;
    }

    console.log("[Payment] Account number extracted:", accountNumber);

    // 2. FIND WALLET - With exact match and trimming
    const wallet = await WalletModel.findOne({
      "bankDetails.accountNumber": accountNumber.trim(),
    });

    if (!wallet) {
      console.error(
        "[Payment Error] Wallet not found for account:",
        accountNumber
      );
      const allWallets = await WalletModel.find(
        {},
        "bankDetails.accountNumber patientID"
      );
      console.log("Existing wallets:", allWallets);
      return;
    }

    console.log(
      `[Payment] Found wallet ${wallet._id} for patient ${wallet.patientID}`
    );
    console.log(`[Payment] Current balance: ₦${wallet.balance}`);

    // 3. CALCULATE AMOUNT
    const amountInNaira = data.amount / 100; // Convert from kobo to Naira
    console.log(`[Payment] Amount to add: ₦${amountInNaira}`);

    // 4. CREATE TRANSACTION RECORD
    const transaction = new TransactionModel({
      walletID: wallet._id,
      type: "credit",
      amount: amountInNaira,
      reference: data.reference,
      description: `Payment from ${data.customer?.first_name || "customer"}`,
      paymentMethod: "bank_transfer",
      status: "completed",
      metadata: { paystackData: data },
    });

    await transaction.save();
    console.log(`[Payment] Transaction recorded: ${transaction._id}`);

    // 5. UPDATE WALLET BALANCE - Using atomic operation
    const updateResult = await WalletModel.findByIdAndUpdate(
      wallet._id,
      {
        $inc: { balance: amountInNaira }, // This WILL increase the balance
        $push: { transactions: transaction._id },
        lastTransactionDate: new Date(),
      },
      { new: true } // Return the updated document
    );

    // 6. VERIFY THE UPDATE
    if (!updateResult) {
      throw new Error("Wallet balance update failed");
    }

    console.log(`[Payment Success] Balance updated successfully!`);
    console.log(`[Payment] Previous balance: ₦${wallet.balance}`);
    console.log(`[Payment] New balance: ₦${updateResult.balance}`);
    console.log(`[Payment] Amount added: ₦${amountInNaira}`);
    console.log(`[Payment] Transaction reference: ${data.reference}`);

    // 7. DIRECT DATABASE VERIFICATION
    const verifiedWallet = await WalletModel.findById(wallet._id);
    console.log(`[Verification] Database balance: ₦${verifiedWallet.balance}`);
  } catch (error) {
    console.error("[Payment Error] Critical processing error:", error);
  }
};

const handleAppointmentPaymentFailure = async (data) => {
  const appointmentID = data.metadata && data.metadata.appointmentID;
  if (!appointmentID) return;

  const appointment = await AppointmentModel.findOne({
    appointmentID,
    paymentReference: data.reference,
    status: "pending_payment",
  });
  if (!appointment) return;

  appointment.status = "cancelled";
  appointment.slotReservationKey = undefined;
  await appointment.save();
};

const handleTransferFailed = async (data) => {
  try {
    const wallet = await WalletModel.findOne({
      "bankDetails.accountNumber": data.recipient.details.account_number,
    });

    if (!wallet) {
      console.error(
        "Wallet not found for account:",
        data.recipient.details.account_number
      );
      return;
    }

    const transaction = await createTransaction(
      wallet,
      data,
      "debit",
      "Failed bank transfer",
      "bank_transfer"
    );

    // Mark transaction as failed
    await TransactionModel.findByIdAndUpdate(transaction._id, {
      status: "failed",
      description: `Transfer failed: ${data.reason || "Unknown reason"}`,
    });

    console.log(`Transfer failure recorded for wallet ${wallet._id}`);
  } catch (error) {
    console.error("Error processing transfer failure:", error);
  }
};

const handleDedicatedAccountUpdate = async (data) => {
  try {
    await WalletModel.findOneAndUpdate(
      { patientID: data.customer.metadata.patientID },
      {
        $set: {
          "bankDetails.accountNumber": data.account_number,
          "bankDetails.bankName": data.bank.name,
          virtualAccountId: data.id,
          isActive: data.active,
        },
      }
    );
    console.log(
      `Virtual account updated for patient ${data.customer.metadata.patientID}`
    );
  } catch (error) {
    console.error("Error updating virtual account:", error);
  }
};

module.exports = {
  processPaystackWebhook,
};

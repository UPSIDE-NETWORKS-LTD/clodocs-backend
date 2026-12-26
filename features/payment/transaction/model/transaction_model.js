const mongoose = require("mongoose");
const { v4 } = require("uuid");

const transactionSchema = new mongoose.Schema({
  transactionID: {
    type: String,
    default: () => v4(),
    unique: true,
  },
  walletID: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Wallet",
    required: true,
  },
  type: {
    type: String,
    enum: ["credit", "debit"],
    required: true,
  },
  amount: {
    type: Number,
    required: true,
    min: 0,
  },
  reference: {
    type: String,
    required: true,
    unique: true,
  },
  status: {
    type: String,
    enum: ["pending", "completed", "failed", "reversed"],
    default: "completed",
  },
  description: String,
  paymentMethod: {
    type: String,
    enum: ["bank_transfer", "card", "virtual_account", "wallet", "other"],
    default: "bank_transfer",
  },
  metadata: mongoose.Schema.Types.Mixed,
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
});

// Update timestamp before saving
transactionSchema.pre("save", function (next) {
  this.updatedAt = new Date();
  next();
});

// Create indexes
transactionSchema.index({ walletID: 1 });
transactionSchema.index({ reference: 1 });
transactionSchema.index({ createdAt: -1 });

module.exports = mongoose.model("Transaction", transactionSchema);

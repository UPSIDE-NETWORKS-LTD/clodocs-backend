const mongoose = require("mongoose");
const { v4 } = require("uuid");

const walletSchema = new mongoose.Schema({
  walletID: {
    type: String,
    default: () => v4(),
    unique: true,
  },
  clodocsID: {
    type: String,
    required: true,
    ref: "Patient",
  },
  email: {
    type: String,
    trim: true,
    lowercase: true,
  },
  accountType: {
    type: String,
    enum: ["patient", "doctor", "company"],
    default: "patient",
  },
  patientID: {
    type: String,
    required: true,
    ref: "Patient",
    unique: true,
  },

  // Financial information
  balance: {
    type: Number,
    default: 0,
    min: 0,
  },
  currency: {
    type: String,
    default: "NGN",
    enum: ["NGN", "USD", "GBP", "EUR"], // Add other currencies as needed
  },
  isActive: {
    type: Boolean,
    default: true,
  },

  // Virtual account details
  bankDetails: {
    provider: {
      type: String,
      enum: ["Paystack", "Flutterwave", "Other"],
      default: "Paystack",
    },
    bankName: String,
    accountNumber: {
      type: String,
      unique: true,
      sparse: true, // Allows null values but enforces uniqueness for non-null values
    },
    accountName: String,
    reference: String, // Provider's reference ID
    bankSlug: String, // e.g., 'wema-bank'
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },

  // Security features
  pin: {
    type: String,
    select: false, // Never return the pin in queries
  },
  pinSet: {
    type: Boolean,
    default: false,
  },

  // Transaction history reference
  transactions: [
    {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Transaction",
    },
  ],

  // Metadata
  createdAt: {
    type: Date,
    default: Date.now,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
  lastTransactionDate: Date,
});

// Update the updatedAt field before saving
walletSchema.pre("save", function (next) {
  this.updatedAt = new Date();
  next();
});

// Static methods
walletSchema.statics.findByPatientID = function (patientID) {
  return this.findOne({ patientID });
};

walletSchema.statics.findByAccountNumber = function (accountNumber) {
  return this.findOne({ "bankDetails.accountNumber": accountNumber });
};

// Instance methods
walletSchema.methods.deposit = async function (amount) {
  if (amount <= 0) throw new Error("Amount must be positive");
  this.balance += amount;
  return this.save();
};

walletSchema.methods.withdraw = async function (amount) {
  if (amount <= 0) throw new Error("Amount must be positive");
  if (this.balance < amount) throw new Error("Insufficient funds");
  this.balance -= amount;
  return this.save();
};

// Virtuals
walletSchema.virtual("formattedBalance").get(function () {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: this.currency,
  }).format(this.balance);
});

module.exports = mongoose.model("Wallet", walletSchema);

const mongoose = require("mongoose");

const itemSchema = new mongoose.Schema(
  {
    drugID: {
      type: String,
    },
    name: {
      type: String,
      required: [true, "Drug name is required"],
      trim: true,
      maxlength: [100, "Drug name cannot exceed 100 characters"],
    },
    genericName: {
      type: String,
      trim: true,
      maxlength: [100, "Generic name cannot exceed 100 characters"],
    },
    category: {
      type: String,
      required: [true, "Category is required"],
      enum: {
        values: ["Prescription", "Over-the-Counter", "Supplement", "Other"],
        message: "Invalid category",
      },
    },
    dosageForm: {
      type: String,
      required: [true, "Dosage form is required"],
      enum: {
        values: [
          "Tablet",
          "Capsule",
          "Syrup",
          "Injection",
          "Cream",
          "Ointment",
          "Drops",
          "Other",
        ],
        message: "Invalid dosage form",
      },
    },
    strength: {
      type: String,
      required: [true, "Strength is required"],
      trim: true,
      maxlength: [50, "Strength cannot exceed 50 characters"],
    },
    manufacturer: {
      type: String,
      required: [true, "Manufacturer is required"],
      trim: true,
      maxlength: [100, "Manufacturer name cannot exceed 100 characters"],
    },
    price: {
      type: Number,
      required: [true, "Price is required"],
      min: [0, "Price cannot be negative"],
    },
    stockQuantity: {
      type: Number,
      required: [true, "Stock quantity is required"],
      min: [0, "Stock quantity cannot be negative"],
      default: 0,
    },
    expiryDate: {
      type: Date,
      required: [true, "Expiry date is required"],
      validate: {
        validator: function (value) {
          return value > new Date();
        },
        message: "Expiry date must be in the future",
      },
    },
    batchNumber: {
      type: String,
      required: [true, "Batch number is required"],
      trim: true,
      unique: true,
    },
    prescriptionRequired: {
      type: Boolean,
      default: false,
    },
    image: {
      type: String,
    },
    description: {
      type: String,
      trim: true,
      maxlength: [500, "Description cannot exceed 500 characters"],
    },
    storageConditions: {
      type: String,
      trim: true,
      maxlength: [200, "Storage conditions cannot exceed 200 characters"],
    },
    store: {
      type: String,
    },
  },
  {
    timestamps: true,
  },
);

// Index for faster queries
itemSchema.index({ name: 1, genericName: 1 });
itemSchema.index({ batchNumber: 1 });

module.exports = mongoose.model("drugs", itemSchema);

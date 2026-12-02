const mongoose = require("mongoose");

const StoreAddress = new mongoose.Schema(
  {
    country: {
      type: String,
    },
    state: {
      type: String,
    },
    locality: {
      type: String,
    },
    street: {
      type: String,
    },
    blockNumber: {
      type: String,
    },
  },
  { _id: false }
);

const StoreModel = new mongoose.Schema(
  {
    storeID: {
      type: String,
    },
    storeName: {
      type: String,
    },
    storeDescription: {
      type: String,
    },
    storeImage: {
      type: String,
    },
    vendor: {
      type: String,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    storeLocation: {
      type: StoreAddress,
      default: () => ({}),
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("stores", StoreModel);

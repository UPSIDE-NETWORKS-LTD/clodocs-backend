const mongoose = require("mongoose");

const cartModel = new mongoose.Schema(
  {
    cartID: {
      type: String,
    },
    itemID: {
      type: String,
    },
    userID: {
      type: String,
    },
    quantity: {
      type: Number,
      default: 1,
    },
  },
  { timestamps: true },
);

module.exports = mongoose.model("carts", cartModel);

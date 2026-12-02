const Patient = require("../../../patients/model/patient_model");
const Cart = require("../model/cart_model");
const Drug = require("../../drugs/model/drugs_model");
const { v4 } = require("uuid");

const addToCart = async (req, res) => {
  try {
    const { itemID, quantity } = re.body;
    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });
    if (!patient) {
      res.status(401).json({
        title: "Login Required",
        message: "You are expected to login before proceeding",
      });
    } else {
      const drug = await Drug.findOne({ drugID: itemID });
      if (!drug) {
        res.status(404).json({
          title: "Drug Not Found",
          message: "The drug you are looking for was not found",
        });
      } else {
        const newItem = new Cart({
          cartID: v4(),
          itemID: drug.drugID,
          userID: patient.clodocsID,
          quantity: quantity,
        });
        const saveItem = await newItem.save();
        if (!saveItem) {
          res.status(400).json({
            title: "Failed",
            message:
              "Sorry, but we are unable to complete this request at the moment, please try again later. Thank You",
          });
        } else {
          res.status(201).json({
            title: "Success",
            message: "Item added to cart",
          });
        }
      }
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const getCartItem = async (req, res) => {
  try {
    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });
    if (!patient) {
      res.status(401).json({
        title: "Login Required",
        message: "Please login before proceeding",
      });
    } else {
      const items = await Cart.find({ userID: patient.clodocsID });
      res.status(200).json({
        title: "success",
        data: items,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const removeFromCart = async (req, res) => {
  try {
    const { itemID } = req.body;
    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });
    if (!patient) {
      res.status(401).json({
        title: "Login Required",
        message: "You are expected to login before proceeding",
      });
    } else {
      const cart = await Cart.findOne({
        cartID: itemID,
        userID: patient.clodocsID,
      });
      if (!cart) {
        res.status(404).json({
          title: "Not Found",
          message: "The item you are looking for was not found",
        });
      } else {
        const deleteItem = await Cart.findOneAndDelete({ cartID: cart.cartID });
        if (!deleteItem) {
          res.status(400).json({
            title: "Failed",
            message: "Unable to delete item",
          });
        } else {
          res.status(200).json({
            title: "Success",
            message: "Item deleted successfully",
          });
        }
      }
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

module.exports = {
  addToCart,
  getCartItem,
  removeFromCart,
};

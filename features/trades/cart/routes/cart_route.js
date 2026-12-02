const router = require("express").Router();
const AuthTokenValidator = require("../../../../middleware/patient_access_token_validator");
const CartController = require("../controller/cart_controller");

router.post("/add-item", AuthTokenValidator, CartController.addToCart);
router.post("/get-item", AuthTokenValidator, CartController.getCartItem);
router.delete(
  "/remove-item",
  AuthTokenValidator,
  CartController.removeFromCart,
);

module.exports = router;

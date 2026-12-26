const getPaystackConfig = () => {
  const secretKey =
    process.env.PAY_STACK_SECRET || process.env.PAYSTACK_SECRET_KEY;
  const publicKey =
    process.env.PAY_STACK_PUBLIC || process.env.PAYSTACK_PUBLIC_KEY;

  if (!secretKey) {
    throw new Error("Paystack secret key is not configured.");
  }

  return {
    secretKey,
    publicKey: publicKey || null,
  };
};

module.exports = { getPaystackConfig };

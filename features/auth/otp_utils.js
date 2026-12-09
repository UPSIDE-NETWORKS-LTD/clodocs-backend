const crypto = require("node:crypto");

const OTP_LIFETIME_MS = 10 * 60 * 1000;

const generateOtp = () => crypto.randomInt(100000, 1000000).toString();

const normalizeEmail = (email) =>
  typeof email === "string" ? email.trim().toLowerCase() : "";

const emailLookup = (email) => {
  const normalized = normalizeEmail(email);
  const escaped = normalized.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return { $regex: `^${escaped}$`, $options: "i" };
};

const isOtpValid = (account, otp, now = Date.now()) => {
  const expected = typeof account?.otpCode === "string" ? account.otpCode : "";
  const actual = typeof otp === "string" ? otp.trim() : String(otp ?? "").trim();
  if (!/^\d{6}$/.test(actual) || expected.length !== actual.length) return false;
  const expiry = new Date(account.otpExpires).getTime();
  if (!Number.isFinite(expiry) || expiry <= now) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(actual));
};

module.exports = {
  OTP_LIFETIME_MS,
  emailLookup,
  generateOtp,
  isOtpValid,
  normalizeEmail,
};

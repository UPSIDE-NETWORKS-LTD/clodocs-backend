const test = require("node:test");
const assert = require("node:assert/strict");
const {
  OTP_LIFETIME_MS,
  emailLookup,
  generateOtp,
  isOtpValid,
  normalizeEmail,
} = require("./otp_utils");

test("generates six-digit OTP codes", () => {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    assert.match(generateOtp(), /^\d{6}$/);
  }
});

test("normalizes email lookups without interpreting user input as regex", () => {
  assert.equal(normalizeEmail("  User+tag@Example.com "), "user+tag@example.com");
  assert.deepEqual(emailLookup(" User+tag@Example.com "), {
    $regex: "^user\\+tag@example\\.com$",
    $options: "i",
  });
});

test("validates OTP values and expiry boundaries", () => {
  const now = 1_800_000_000_000;
  const account = {
    otpCode: "123456",
    otpExpires: new Date(now + OTP_LIFETIME_MS),
  };
  assert.equal(isOtpValid(account, " 123456 ", now), true);
  assert.equal(isOtpValid(account, 123456, now), true);
  assert.equal(isOtpValid(account, "1234567", now), false);
  assert.equal(isOtpValid(account, "000000", now), false);
  assert.equal(isOtpValid(account, "123456", now + OTP_LIFETIME_MS), false);
  assert.equal(isOtpValid(account, "123456", now + OTP_LIFETIME_MS + 1), false);
});

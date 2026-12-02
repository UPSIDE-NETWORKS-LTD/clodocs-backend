const test = require("node:test");
const assert = require("node:assert/strict");
const { verifyGoogleIdToken } = require("./google_identity");

test("rejects a missing Google ID token before contacting Google", async () => {
  const previousClientId = process.env.GOOGLE_CLIENT_ID;
  process.env.GOOGLE_CLIENT_ID = "test-client-id";
  try {
    await assert.rejects(
      verifyGoogleIdToken(""),
      (error) => error.statusCode === 400
    );
  } finally {
    if (previousClientId === undefined) {
      delete process.env.GOOGLE_CLIENT_ID;
    } else {
      process.env.GOOGLE_CLIENT_ID = previousClientId;
    }
  }
});

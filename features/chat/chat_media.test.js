const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  MAX_CHAT_MEDIA_BYTES,
  isAllowedChatMedia,
} = require("./chat_media");

test("accepts supported image and voice signatures", () => {
  assert.equal(
    isAllowedChatMedia({
      mimeType: "image/png",
      buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    }),
    true
  );
  assert.equal(
    isAllowedChatMedia({
      mimeType: "audio/mp4",
      buffer: Buffer.from([0, 0, 0, 24, 102, 116, 121, 112]),
    }),
    true
  );
});

test("rejects mismatched, empty, unsupported and oversized files", () => {
  assert.equal(
    isAllowedChatMedia({
      mimeType: "image/png",
      buffer: Buffer.from("not an image"),
    }),
    false
  );
  assert.equal(
    isAllowedChatMedia({ mimeType: "application/pdf", buffer: Buffer.from("pdf") }),
    false
  );
  assert.equal(
    isAllowedChatMedia({ mimeType: "audio/mp4", buffer: Buffer.alloc(0) }),
    false
  );
  assert.equal(
    isAllowedChatMedia({
      mimeType: "audio/mp4",
      buffer: Buffer.concat([
        Buffer.from([0, 0, 0, 24, 102, 116, 121, 112]),
        Buffer.alloc(MAX_CHAT_MEDIA_BYTES),
      ]),
    }),
    false
  );
});

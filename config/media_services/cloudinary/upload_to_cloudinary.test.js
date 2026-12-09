const { PassThrough } = require("node:stream");
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  createCloudinaryMediaService,
} = require("./upload_to_cloudinary");

test("uploads media into an authenticated user chat folder", async () => {
  const stream = new PassThrough();
  let uploadOptions;
  const uploader = {
    upload_chunked_stream(options, callback) {
      uploadOptions = options;
      setImmediate(() =>
        callback(null, {
          secure_url: "https://res.cloudinary.com/demo/video/authenticated/file",
          public_id: "pulse/patient-1/chat/file",
          resource_type: "video",
        })
      );
      return stream;
    },
    destroy() {},
  };
  const cloudinaryClient = {
    url(publicId, options) {
      return `${publicId}:${options.type}:${options.resource_type}`;
    },
  };
  const { uploadToCloudinary, getAuthenticatedMediaUrl } =
    createCloudinaryMediaService(uploader, cloudinaryClient);

  const result = await uploadToCloudinary({
    buffer: Buffer.from("audio data"),
    user: { clodocsID: "patient-1" },
    mimetype: "audio/mp4",
    folder: "chat",
  });

  assert.equal(result.resource_type, "video");
  assert.deepEqual(uploadOptions, {
    folder: "pulse/patient-1/chat",
    resource_type: "auto",
    type: "authenticated",
    chunk_size: 20 * 1024 * 1024,
  });
  assert.equal(
    getAuthenticatedMediaUrl(result.public_id, result.resource_type),
    "pulse/patient-1/chat/file:authenticated:video"
  );
});

test("rejects uploads without a valid user identity", async () => {
  const { uploadToCloudinary } = createCloudinaryMediaService(
    { upload_chunked_stream() { throw new Error("must not upload"); } },
    { url() {} }
  );

  await assert.rejects(
    uploadToCloudinary({
      buffer: Buffer.from("audio data"),
      user: {},
      mimetype: "audio/mp4",
    }),
    /valid uploader identity/
  );
});

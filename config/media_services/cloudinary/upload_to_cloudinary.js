const mediaUploader = require("./media-config");
const cloudinary = require("cloudinary").v2;
const { MAX_MEDIA_UPLOAD_BYTES } = require("../media_upload_limits");

const createCloudinaryMediaService = (uploader, cloudinaryClient) => {
  const uploadToCloudinary = ({
    buffer,
    user,
    mimetype,
    folder = "media",
  }) =>
    new Promise((resolve, reject) => {
      if (!Buffer.isBuffer(buffer) || buffer.length > MAX_MEDIA_UPLOAD_BYTES) {
        return reject(new Error("Media uploads must be no larger than 500 MB"));
      }
      const userID = user && (user.clodocsID || user.userID);
      if (!userID || typeof userID !== "string") {
        return reject(new Error("A valid uploader identity is required"));
      }

      const options = {
        folder: `pulse/${userID}/${folder}`,
        resource_type: "auto",
        type: "authenticated",
        chunk_size: 20 * 1024 * 1024,
      };
      if (mimetype && mimetype.startsWith("video/")) {
        options.eager = [{ format: "mp4", video_codec: "h264" }];
      }

      const stream = uploader.upload_chunked_stream(options, (error, result) => {
        if (error) {
          console.error("Cloudinary Upload Error:", error);
          return reject(error);
        }
        resolve(result);
      });
      stream.end(buffer);
    });

  const getAuthenticatedMediaUrl = (publicId, resourceType) =>
    cloudinaryClient.url(publicId, {
      secure: true,
      type: "authenticated",
      sign_url: true,
      resource_type: resourceType,
    });

  const deleteFromCloudinary = (publicId, resourceType = "image") =>
    new Promise((resolve, reject) => {
      uploader.destroy(publicId, { resource_type: resourceType }, (error, result) => {
        if (error) {
          console.error("Cloudinary Delete Error:", error);
          return reject(error);
        }
        resolve(result);
      });
    });

  return {
    uploadToCloudinary,
    getAuthenticatedMediaUrl,
    deleteFromCloudinary,
  };
};

module.exports = {
  ...createCloudinaryMediaService(mediaUploader, cloudinary),
  createCloudinaryMediaService,
};

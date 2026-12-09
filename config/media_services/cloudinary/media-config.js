const cloudinary = require("cloudinary").v2;
const dotevn = require("dotenv");
dotevn.config();

cloudinary.config({
  cloud_name: process.env.cloud_name,
  api_key: process.env.api_key,
  api_secret: process.env.api_secret,
});

const uploadToCloudinary = (buffer) => {
  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder: `pulse/${user._id}/media`,
        resource_type: status_type === "image" ? "image" : "video",
      },
      (error, result) => {
        if (error) return reject(error);
        resolve(result);
      },
    );
    stream.end(buffer);
  });
};

module.exports = cloudinary.uploader;

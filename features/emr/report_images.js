const MAX_REPORT_IMAGES = 5;
const MAX_REPORT_IMAGE_DATA_URI_LENGTH =
  Math.ceil((1.5 * 1024 * 1024 * 4) / 3) + 128;
const MAX_REPORT_IMAGES_DATA_URI_LENGTH = 11 * 1024 * 1024;
const REPORT_IMAGE_PATTERN =
  /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

const isValidReportImages = (images) =>
  images === undefined ||
  (Array.isArray(images) &&
    images.length <= MAX_REPORT_IMAGES &&
    images.reduce(
      (total, image) =>
        total + (typeof image === "string" ? image.length : 0),
      0
    ) <= MAX_REPORT_IMAGES_DATA_URI_LENGTH &&
    images.every(
      (image) =>
        typeof image === "string" &&
        image.length <= MAX_REPORT_IMAGE_DATA_URI_LENGTH &&
        REPORT_IMAGE_PATTERN.test(image)
    ));

const hasMedicalHistoryContent = (record) =>
  Boolean(
    record.condition ||
      record.notes ||
      record.treatment ||
      (Array.isArray(record.reportImages) && record.reportImages.length > 0)
  );

module.exports = {
  hasMedicalHistoryContent,
  isValidReportImages,
};

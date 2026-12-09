const MAX_CHAT_MEDIA_BYTES = 15 * 1024 * 1024;
const allowedMimeTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "audio/aac",
  "audio/mp4",
  "audio/m4a",
  "audio/mpeg",
  "audio/ogg",
  "audio/wav",
  "audio/webm",
  "audio/3gpp",
  "audio/3gpp2",
]);

const hasSignature = (buffer, mimeType) => {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return false;
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/png") {
    return buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
  }
  if (mimeType === "image/webp") {
    return buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WEBP";
  }
  if (["audio/mp4", "audio/m4a", "audio/3gpp", "audio/3gpp2"].includes(mimeType)) {
    return buffer.toString("ascii", 4, 8) === "ftyp";
  }
  if (mimeType === "audio/webm") {
    return buffer.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
  }
  if (mimeType === "audio/ogg") {
    return buffer.toString("ascii", 0, 4) === "OggS";
  }
  if (mimeType === "audio/wav") {
    return buffer.toString("ascii", 0, 4) === "RIFF" &&
      buffer.toString("ascii", 8, 12) === "WAVE";
  }
  if (mimeType === "audio/mpeg") {
    return buffer.toString("ascii", 0, 3) === "ID3" ||
      (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0);
  }
  if (mimeType === "audio/aac") {
    return buffer[0] === 0xff && (buffer[1] & 0xf6) === 0xf0;
  }
  return false;
};

const isAllowedChatMedia = ({ buffer, mimeType }) =>
  allowedMimeTypes.has(mimeType) &&
  Buffer.isBuffer(buffer) &&
  buffer.length > 0 &&
  buffer.length <= MAX_CHAT_MEDIA_BYTES &&
  hasSignature(buffer, mimeType);

module.exports = {
  MAX_CHAT_MEDIA_BYTES,
  allowedMimeTypes,
  isAllowedChatMedia,
};

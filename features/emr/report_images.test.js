const test = require("node:test");
const assert = require("node:assert/strict");
const {
  hasMedicalHistoryContent,
  isValidReportImages,
} = require("./report_images");

test("accepts bounded base64 image report attachments", () => {
  assert.equal(isValidReportImages(["data:image/jpeg;base64,Zm9v"]), true);
  assert.equal(isValidReportImages(undefined), true);
  assert.equal(isValidReportImages("data:image/jpeg;base64,Zm9v"), false);
  assert.equal(isValidReportImages(["https://example.com/report.jpg"]), false);
  assert.equal(
    isValidReportImages(
      Array.from({ length: 6 }, () => "data:image/png;base64,Zm9v")
    ),
    false
  );
});

test("allows a report image to be the medical history content", () => {
  assert.equal(
    hasMedicalHistoryContent({
      reportImages: ["data:image/jpeg;base64,Zm9v"],
    }),
    true
  );
  assert.equal(hasMedicalHistoryContent({ reportImages: "not-an-array" }), false);
});

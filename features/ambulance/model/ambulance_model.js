const mongoose = require("mongoose");

const AmbulanceSchema = new mongoose.Schema({
  clodocsID: {
    type: String,
  },
  images: {
    type: [String],
  },
  ambulanceName: {
    type: String,
  },
  serviceNumber: {
    type: String,
  },
  location: {
    type: String,
  },
  hospital: {
    type: String,
  },
  constactNumber: {
    type: String,
  },
  constactEmail: {
    type: String,
  },
  isActive: {
    type: Boolean,
    default: true,
  },
});

module.exports = mongoose.model("monbulances", AmbulanceSchema);

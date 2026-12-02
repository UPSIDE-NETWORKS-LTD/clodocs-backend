const Patient = require("../../../patients/model/patient_model");
const Doctor = require("../../../doctors/model/doctors_model");
const Store = require("../model/phamarcy_model");
const { v4 } = require("uuid");

const applyForStore = async (req, res) => {
  try {
    const {
      storeName,
      storeDescription,
      storeImage,
      vendor,
      country,
      state,
      locality,
      street,
      blockNumber,
    } = req.body;

    // Validate required fields
    if (!storeName || !storeDescription || !storeImage || !vendor) {
      return res.status(400).json({
        title: "Missing Details",
        message: "Please provide all required fields",
      });
    }

    // Find vendor (either doctor or patient)
    const doctor = await Doctor.findOne({ email: vendor });
    const patient = await Patient.findOne({ email: vendor });

    // Ensure exactly one vendor type exists
    if (!doctor && !patient) {
      return res.status(400).json({
        title: "Vendor Not Found",
        message: "Please provide a valid vendor email",
      });
    }

    // Create new store
    const newStore = new Store({
      storeID: v4(),
      storeName,
      storeDescription,
      storeImage,
      vendor: doctor ? doctor.clodocsID : patient.clodocsID,
      storeLocation: {
        country,
        state,
        locality,
        street,
        blockNumber,
      },
    });

    // Save store
    const savedStore = await newStore.save();

    if (!savedStore) {
      return res.status(400).json({
        title: "Failed",
        message: "Unable to create store at this time. Please try again later.",
      });
    }

    // Update vendor status
    if (doctor) {
      doctor.isVendor = true;
      await doctor.save();
    } else {
      patient.isVendor = true;
      await patient.save();
    }

    return res.status(201).json({
      title: "Success",
      message: "Store has been successfully created",
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Get a single store by ID
const getStoreById = async (req, res) => {
  try {
    const { storeId } = req.params;

    const store = await Store.findOne({ storeID: storeId });

    if (!store) {
      return res.status(404).json({
        title: "Store Not Found",
        message: "No store found with the provided ID",
      });
    }

    return res.status(200).json({
      title: "Success",
      data: store,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Search stores by name or description
const searchStores = async (req, res) => {
  try {
    const { query } = req.query;

    if (!query || typeof query !== "string") {
      return res.status(400).json({
        title: "Invalid Query",
        message: "Please provide a valid search query",
      });
    }

    const stores = await Store.find({
      $or: [
        { storeName: { $regex: query, $options: "i" } },
        { storeDescription: { $regex: query, $options: "i" } },
      ],
    }).limit(20);

    return res.status(200).json({
      title: "Success",
      data: stores,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Get all stores with pagination
const getAllStores = async (req, res) => {
  try {
    const stores = await Store.find();
    return res.status(200).json({
      title: "Success",
      data: stores,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Get stores by vendor
const getStoresByVendor = async (req, res) => {
  try {
    const { vendorId } = req.params;

    const stores = await Store.findOne({ vendor: vendorId });

    if (!stores) {
      return res.status(404).json({
        title: "No Stores Found",
        message: "No stores found for the provided vendor",
      });
    }

    return res.status(200).json({
      title: "Success",
      data: stores,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

module.exports = {
  getStoreById,
  searchStores,
  getAllStores,
  getStoresByVendor,
  applyForStore,
};

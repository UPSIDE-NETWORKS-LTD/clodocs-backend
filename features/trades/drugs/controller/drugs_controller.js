const { v4: uuidv4 } = require("uuid");
const Store = require("../../phamarcy/model/phamarcy_model");
const DrugsModel = require("../model/drugs_model");
const Doctor = require("../../../doctors/model/doctors_model");
const Patient = require("../../../patients/model/patient_model");

// Create a new drug
const createDrug = async (req, res) => {
  try {
    const {
      name,
      genericName,
      category,
      dosageForm,
      strength,
      manufacturer,
      price,
      stockQuantity,
      expiryDate,
      batchNumber,
      prescriptionRequired,
      description,
      storageConditions,
        image,
        vendor
    } = req.body;

    // Validate required fields
    if (
      !name ||
      !genericName ||
      !category ||
      !price ||
      !stockQuantity || !image
    ) {
      return res.status(400).json({
        title: "Missing Details",
        message: "Please provide all required fields",
      });
    }
    // Validate store
    const store = await Store.findOne({
      vendor: vendor
    });
    if (!store) {
      return res.status(404).json({
        title: "Not Found",
        message: "Store not found",
      });
    }

    const newDrug = new DrugsModel({
      drugID: uuidv4(),
      name,
      genericName,
      category,
      dosageForm,
      strength,
      manufacturer,
      price,
      stockQuantity,
      expiryDate,
      batchNumber,
      prescriptionRequired,
      description,
      storageConditions,
      image,
      store: store.storeID,
    });

    const savedDrug = await newDrug.save();
    if (!savedDrug) {
      return res.status(400).json({
        title: "Failed",
        message: "Unable to publish drug at this time. Please try again later.",
      });
    }

    return res.status(201).json({
      title: "Success",
      message: "Drug published successfully",
      data: savedDrug,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Get a single drug by ID
const getDrugById = async (req, res) => {
  try {
    const { drugId } = req.params;

    const drug = await DrugsModel.findOne({ drugID: drugId }).populate(
      "store",
      "storeName storeID"
    );
    if (!drug) {
      return res.status(404).json({
        title: "Drug Not Found",
        message: "No drug found with the provided ID",
      });
    }

    return res.status(200).json({
      title: "Success",
      data: drug,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Get all drugs with pagination
const getAllDrugs = async (req, res) => {
  try {
    const drugs = await DrugsModel.find().populate(
      "store",
      "storeName storeID"
    );

    return res.status(200).json({
      title: "Success",
      data: drugs,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Delete a drug
const deleteDrug = async (req, res) => {
  try {
    const { drugId } = req.params;

    const drug = await DrugsModel.findOneAndDelete({ drugID: drugId });
    if (!drug) {
      return res.status(404).json({
        title: "Drug Not Found",
        message: "No drug found with the provided ID",
      });
    }

    return res.status(200).json({
      title: "Success",
      message: "Drug deleted successfully",
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Update a drug
const updateDrug = async (req, res) => {
  try {
    const { drugId } = req.params;
    const updateData = req.body;
    // Prevent updating drugID or store
    delete updateData.drugID;
    delete updateData.store;

    const drug = await DrugsModel.findOneAndUpdate(
      { drugID: drugId },
      { $set: updateData },
      { new: true, runValidators: true }
    );

    if (!drug) {
      return res.status(404).json({
        title: "Drug Not Found",
        message: "No drug found with the provided ID",
      });
    }

    return res.status(200).json({
      title: "Success",
      message: "Drug updated successfully",
      data: drug,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Search drugs by name or generic name
const searchDrugs = async (req, res) => {
  try {
    const { query } = req.query;

    if (!query || typeof query !== "string") {
      return res.status(400).json({
        title: "Invalid Query",
        message: "Please provide a valid search query",
      });
    }

    const drugs = await DrugsModel.find({
      $or: [
        { name: { $regex: query, $options: "i" } },
        { genericName: { $regex: query, $options: "i" } },
      ],
    }).populate("store", "storeName storeID");

    return res.status(200).json({
      title: "Success",
      data: drugs,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

// Get drugs by store
const getDrugsByStore = async (req, res) => {
  try {
    const { storeId } = req.params;

    const drugs = await DrugsModel.find({ store: storeId }).populate(
      "store",
      "storeName storeID"
    );

    return res.status(200).json({
      title: "Success",
      data: drugs,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

module.exports = {
  createDrug,
  getDrugById,
  getAllDrugs,
  deleteDrug,
  updateDrug,
  searchDrugs,
  getDrugsByStore,
};

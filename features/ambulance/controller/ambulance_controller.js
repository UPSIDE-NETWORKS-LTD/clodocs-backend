const Ambulance = require("../model/ambulance_model");
const Patient = require("../../patients/model/patient_model");
const { v4 } = require("uuid");

//get all available ambulance
const availableAmbulance = async (req, res) => {
  try {
    const patient = await Patient.findOne({ clodocsID: req.patient.clodocsID });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message: "You are expected to login before proceeding",
      });
    } else {
      const ambulance = await Ambulance.find({ isActive: true });
      res.status(200).json({
        title: "Success",
        data: ambulance,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

// register ambulance
const registerAmbulance = async (req, res) => {
  try {
    const {
      images,
      ambulanceName,
      serviceNumber,
      location,
      hospital,
      constactNumber,
      constactEmail,
      isActive,
    } = req.body;
    const newAmbulance = new Ambulance({
      clodocsID: v4(),
      images,
      ambulanceName,
      serviceNumber,
      location,
      hospital,
      constactNumber,
      constactEmail,
      isActive,
    });
    const saveData = await newAmbulance.save();
    if (!saveData) {
      res.status(400).json({
        title: "Unable To Register This Ambulace",
        message:
          "Sorry but we are unable to register this ambulance at the moment, please try again later. Thank You",
      });
    } else {
      res.status(201).json({
        title: "Ambulance Successfully Registered",
        message: "You are have successfully registered this ambulance",
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//deactivating ambulance service
const deactivateAmbulance = async (req, res) => {
  try {
    const { ambulanceID } = req.body;
    const ambulance = await Ambulance.findOne({ clodocsID: ambulanceID });
    if (!ambulance) {
      res.status(404).json({
        title: "Not Found",
        message: "The ambulance service you are looking for does not exist",
      });
    } else {
      if (!ambulance.isActive) {
        res.status(400).json({
          title: "Ambulance Already Inactive",
          message:
            "The ambulance service you are trying to deactivate is already inactive",
        });
      } else {
        const deactivate = await Ambulance.findOneAndUpdate(
          { clodocsID: ambulance.clodocsID },
          { isActive: false },
          { new: true }
        );
        if (!deactivate) {
          res.status(400).json({
            title: "Unable To Deactive Ambualance",
            message:
              "Sorry, but we are unable to deactive this service at the moment, please try again later. Thank You",
          });
        } else {
          res.status(200).json({
            title: "Ambulance Deactivated Successfully",
            message: "You have successfully deactivated this ambulance service",
          });
        }
      }
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const deleteAmbulanceService = async (req, res) => {
  try {
    const { ambulanceID } = req.body;
    const ambulance = await Ambulance.findOne({ clodocsID: ambulanceID });

    if (!ambulance) {
      res.status(404).json({
        title: "Ambulance Not Found",
        message: "The ambulance service you are looking for was not found",
      });
    } else {
      const deleteData = await Ambulance.findOneAndDelete({
        clodocsID: ambulance.clodocsID,
      });
      if (!deleteData) {
        res.status(400).json({
          title: "Unable To Delete Service",
          message:
            "Sorry, but we are unable to delete this ambulance service at the moment, please try again later. Thank You",
        });
      } else {
        res.status(200).json({
          title: "Service Successfully Deleted",
          message: "You have successfully deleted this ambulance service",
        });
      }
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

module.exports = {
  availableAmbulance,
  registerAmbulance,
  deactivateAmbulance,
  deleteAmbulanceService,
};

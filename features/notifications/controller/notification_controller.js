const notificationModel = require("../model/notification_model");
const PatientModel = require("../../patients/model/patient_model");
const DoctorModel = require("../../doctors/model/doctors_model");
const { v4 } = require("uuid");

//send notifications to patients
const addPatientNotification = async ({
  clodocsID,
  title,
  message,
  image = "",
  type,
}) => {
  try {
    console.log("Notification");
    // Find the patient by clodocsID
    const patient = await PatientModel.findOne({ clodocsID: clodocsID });

    if (!patient) {
      console.log(`Patient not found with clodocsID: ${clodocsID}`);
      return;
    }
    // Check if the patient has notification settings enabled for the specified type
    if (patient.notificationSettings && patient.notificationSettings[type]) {
      const newNotification = new notificationModel({
        notificationID: v4(),
        recipient: clodocsID,
        title,
        message,
        type,
        image,
      });
      // Save the notification to the database
      await newNotification.save();
      console.log("Notification saved successfully.");
    } else {
      console.log(`Notification settings not enabled for type: ${type}`);
    }
  } catch (error) {
    console.error("Error sending notification:", error.message);
  }
};

//send notifications to doctors
const addDoctorNotification = async ({
  clodocsID,
  title,
  message,
  image = "",
  type,
}) => {
  try {
    const doctor = await DoctorModel.findOne({ clodocsID: clodocsID });
    if (
    doctor &&
    doctor.notificationSettings &&
    doctor.notificationSettings[type]
    ) {
    const newNotification = new notificationModel({
      notificationID: v4(),
      recipient: clodocsID,
      title,
      message,
      type,
      image,
    });
    await newNotification.save();
    console.log("Notified");
    }
  } catch (error) {
    console.error("Error sending doctor notification:", error.message);
  }
};

//get all notifications for patients
const getAllPatientNotification = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message:
          "You are expected to login before trying to view all your notifications",
      });
    } else {
      const notifications = await notificationModel.find({
        recipient: patient.clodocsID,
      });
      res.status(200).json({
        title: "Success",
        total: notifications.length,
        data: notifications,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const getAllPatientAppointmentNotification = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      res.status(400).json({
        title: "Login Required",
        message:
          "You are expected to login before trying to view all your notifications",
      });
    } else {
      const notifications = await notificationModel.find({
        recipient: patient.clodocsID,
      });
      res.status(200).json({
        title: "Success",
        total: notifications.length,
        data: notifications,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//get all notifications for doctor
const getAllDcotorNotification = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      res.status(400).json({
        title: "Login Required",
        message:
          "You are expected to login before trying to view all your notifications",
      });
    } else {
      const notifications = await notificationModel.find({
        recipient: doctor.clodocsID,
      });
      res.status(200).json({
        title: "Success",
        total: notifications.length,
        data: notifications,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//delete notifications for patient
const deletePatientNotification = async (req, res) => {
  try {
    const { notificationIDs } = req.body;
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });

    if (!patient) {
      return res.status(400).json({
        title: "Login Required",
        message: "User login required",
      });
    }
    const deletionResults = await Promise.all(
      notificationIDs.map(async (notificationID) => {
        const notification = await notificationModel.findOne({
          notificationID: notificationID,
          recipient: patient.clodocsID,
        });

        if (!notification) {
          return {
            id: notificationID,
            status: "Not Found",
            message: "Notification not found",
          };
        }

        const deleteData = await notificationModel.findOneAndDelete(
          notification
        );
        return deleteData
          ? { id: notificationID, status: "Deleted" }
          : {
              id: notificationID,
              status: "Failed",
              message: "Unable to delete",
            };
      })
    );
    const failedDeletions = deletionResults.filter(
      (result) => result.status !== "Deleted"
    );

    if (failedDeletions.length > 0) {
      return res.status(207).json({
        title: "Partial Success",
        message: "Some notifications were not deleted",
        results: deletionResults,
      });
    }

    res.status(200).json({
      title: "Notifications Deleted Successfully",
      message: "All notifications have been successfully deleted",
      results: deletionResults,
    });
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//delete notifications for doctor
const deleteDoctorNotification = async (req, res) => {
  try {
    const { notificationIDs } = req.body;
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });

    if (!doctor) {
      return res.status(400).json({
        title: "Login Required",
        message: "Doctor login required",
      });
    }
    const deletionResults = await Promise.all(
      notificationIDs.map(async (notificationID) => {
        const notification = await notificationModel.findOne({
          notificationID: notificationID,
          recipient: doctor.clodocsID,
        });

        if (!notification) {
          return {
            id: notificationID,
            status: "Not Found",
            message: "Notification not found",
          };
        }

        const deleteData = await notificationModel.findOneAndDelete(
          notification
        );
        return deleteData
          ? { id: notificationID, status: "Deleted" }
          : {
              id: notificationID,
              status: "Failed",
              message: "Unable to delete",
            };
      })
    );
    const failedDeletions = deletionResults.filter(
      (result) => result.status !== "Deleted"
    );

    if (failedDeletions.length > 0) {
      return res.status(207).json({
        title: "Partial Success",
        message: "Some notifications were not deleted",
        results: deletionResults,
      });
    }

    res.status(200).json({
      title: "Notifications Deleted Successfully",
      message: "All notifications have been successfully deleted",
      results: deletionResults,
    });
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//get patient notification settings
const getPatientNotificationSettings = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      return res.status(400).json({
        title: "User Not Found",
        message: "User login required to view notification settings",
      });
    }

    const notificationSettings = {
      appointmentNotifications:
        patient.notificationSettings.appointmentNotifications,
      accountNotifications: patient.notificationSettings.accountNotifications,
      emailNotifications: patient.notificationSettings.emailNotifications,
      newBookNotification: patient.notificationSettings.newBookNotification,
    };
    res.status(200).json({
      title: "Success",
      notificationSettings: notificationSettings,
    });
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//get doctor notification settings
const getDoctorNotificationSettings = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(400).json({
        title: "User Not Found",
        message: "User login required to view notification settings",
      });
    }

    const notificationSettings = {
      appointmentNotifications:
        doctor.notificationSettings.appointmentNotifications,
      accountNotifications: doctor.notificationSettings.accountNotifications,
      emailNotifications: doctor.notificationSettings.emailNotifications,
      newBookNotification: doctor.notificationSettings.newBookNotification,
    };
    res.status(200).json({
      title: "Success",
      notificationSettings: notificationSettings,
    });
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//toggle patient notification
const togglePatientNotificationSetting = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      return res.status(400).json({
        title: "Login Required",
        message: "User login required",
      });
    }
    const { settingType } = req.body;
    if (patient.notificationSettings[settingType] === undefined) {
      return res.status(400).json({
        title: "Invalid Setting",
        message: "The specified setting type is invalid.",
      });
    }
    patient.notificationSettings[settingType] =
      !patient.notificationSettings[settingType];
    const isChanged = await patient.save();

    if (isChanged) {
      res.status(200).json({
        title: "Notification Setting Updated",
        message: `${settingType} have been ${
          patient.notificationSettings[settingType] ? "enabled" : "disabled"
        }.`,
      });
    } else {
      res.status(200).json({
        title: "Notification Setting Updated Failed",
        message: `Sorry, we are unable to update your notification setting, please try again later, Thank You.`,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//toggle doctor notification
const toggleDoctorNotificationSetting = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(400).json({
        title: "Login Required",
        message: "User login required",
      });
    }
    const { settingType } = req.body;
    if (doctor.notificationSettings[settingType] === undefined) {
      return res.status(400).json({
        title: "Invalid Setting",
        message: "The specified setting type is invalid.",
      });
    }
    doctor.notificationSettings[settingType] =
      !doctor.notificationSettings[settingType];
    const isChanged = await doctor.save();

    if (isChanged) {
      res.status(200).json({
        title: "Notification Setting Updated",
        message: `${settingType} have been ${
          doctor.notificationSettings[settingType] ? "enabled" : "disabled"
        }.`,
      });
    } else {
      res.status(200).json({
        title: "Notification Setting Updated Failed",
        message: `Sorry, we are unable to update your notification setting, please try again later, Thank You.`,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//mark patient notifications as read
const markPatientNotificationAsRead = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    const { notificationID } = req.body;
    const notification = await notificationModel.findOne({
      notificationID: notificationID,
    });
    if (!patient) {
      res.status(404).json({
        title: "Patient Login Required",
        message: "You are required to login before you can access this feature",
      });
    } else {
      if (!notification) {
        res.status(404).json({
          title: "Notification Not Found",
          message:
            "The notification you are trying to mark as read doesn't exist, please report this issue to our customer care if you can't still mark it as read",
        });
      } else {
        notification.isRead = true;
        const markAsRead = await notification.save();
        if (!markAsRead) {
          res.status(400).json({
            title: "Unable To Mark Notification as read",
            message:
              "Sorry but we are unable to mark this notification as read",
          });
        } else {
          res.status(200).json({
            title: "Successfully marked as read",
            message: "This notification has been successfully marked as read",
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

module.exports = {
  addPatientNotification,
  addDoctorNotification,
  toggleDoctorNotificationSetting,
  togglePatientNotificationSetting,
  getDoctorNotificationSettings,
  deleteDoctorNotification,
  deletePatientNotification,
  getPatientNotificationSettings,
  getAllPatientNotification,
  getAllDcotorNotification,
  getAllPatientAppointmentNotification,
  markPatientNotificationAsRead,
};

const { v4 } = require("uuid");
const jwt = require("jsonwebtoken");
const axios = require("axios");
const bcrypt = require("bcryptjs");
const PatientModel = require("../../patients/model/patient_model");
const DoctorModel = require("../../doctors/model/doctors_model");
const AppointmentModel = require("../../appointments/model/appointment_model");
const MedicalRecordModel = require("../../emr/model/emr_model");
const Mailer = require("../../../config/mailer_config");
const WalletModel = require("../../payment/model/wallet_model");
const PatientNotificationController = require("../../notifications/controller/notification_controller");
const { ensurePatientEmr } = require("../../emr/service/emr_service");

function generatePatientID() {
  return `CLOD-P-${v4()}`;
}

//register patient
const registerPatient = async (req, res) => {
  try {
    const { firstName, lastName, otherNames, phoneNumber, email, password } =
      req.body;

    // Validate required fields
    if (!email) {
      return res.status(400).json({
        title: "Email Required",
        message: "Email address is required for registration.",
      });
    }
    if (typeof email !== "string") {
      return res.status(400).json({
        title: "Invalid Email",
        message: "A valid email address is required.",
      });
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!password || password.length < 8) {
      return res.status(400).json({
        title: "Invalid Password",
        message: "A password of at least 8 characters is required.",
      });
    }

    // Check for existing email or phone number
    const [patient, availablePhoneNumber] = await Promise.all([
      PatientModel.findOne({ email: normalizedEmail }),
      phoneNumber
        ? PatientModel.findOne({ phoneNumber })
        : Promise.resolve(null),
    ]);

    if (patient) {
      return res.status(400).json({
        title: "Email Already Exists",
        message:
          "The email you are trying to use is already in use by another patient.",
      });
    }

    if (availablePhoneNumber) {
      return res.status(400).json({
        title: "Phone Number Already Exists",
        message:
          "The phone number you provided is already in use by another patient.",
      });
    }

    const salt = await bcrypt.genSalt(10);
    const encryptedPassword = await bcrypt.hash(password, salt);

    // Create patient record
    const newPatient = new PatientModel({
      clodocsID: v4(),
      patientID: generatePatientID(),
      firstName,
      lastName,
      otherNames,
      phoneNumber,
      email: normalizedEmail,
      password: encryptedPassword,
    });

    const savedPatient = await newPatient.save();

    if (!savedPatient) {
      return res.status(500).json({
        title: "Registration Failed",
        message: "Sorry, we are unable to register you at the moment.",
      });
    }

    // Proceed with wallet creation
    let walletCreationSuccess = false;
    let savedWallet = null;

    try {
      const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY;

      // Validate email format
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(savedPatient.email)) {
        throw new Error("Invalid email format");
      }

      // Create Paystack customer
      const customerResponse = await axios.post(
        "https://api.paystack.co/customer",
        {
          email: savedPatient.email,
          first_name: savedPatient.firstName,
          last_name: savedPatient.lastName,
          phone: savedPatient.phoneNumber,
        },
        {
          headers: {
            Authorization: `Bearer ${paystackSecretKey}`,
            "Content-Type": "application/json",
          },
        }
      );

      const customerId = customerResponse.data.data.customer_code;

      // Create virtual account
      const virtualAccountResponse = await axios.post(
        "https://api.paystack.co/dedicated_account",
        {
          customer: customerId,
          preferred_bank: "wema-bank",
        },
        {
          headers: {
            Authorization: `Bearer ${paystackSecretKey}`,
            "Content-Type": "application/json",
          },
        }
      );

      const virtualAccountData = virtualAccountResponse.data.data;

      // Create wallet record
      const newWallet = new WalletModel({
        patientID: savedPatient.patientID,
        clodocsID: savedPatient.clodocsID,
        balance: 0,
        currency: virtualAccountData.currency || "NGN",
        bankDetails: {
          bankName: virtualAccountData.bank.name,
          accountNumber: virtualAccountData.account_number,
          accountName: virtualAccountData.account_name,
          provider: "Paystack",
          customerCode: virtualAccountData.customer.customer_code,
          reference: customerId,
        },
        transactions: [],
        virtualAccountId: virtualAccountData.id,
        isActive: virtualAccountData.active,
        createdAt: virtualAccountData.created_at,
      });

      savedWallet = await newWallet.save();
      walletCreationSuccess = true;
      await ensurePatientEmr(savedPatient);

      // Update patient with wallet reference
      savedPatient.wallet = savedWallet._id;
      await savedPatient.save();

      return res.status(201).json({
        title: "Registration Successful",
        message: "Patient account and wallet created successfully",
        data: {
          patient: {
            id: savedPatient._id,
            patientID: savedPatient.patientID,
            name: `${savedPatient.firstName} ${savedPatient.lastName}`,
            email: savedPatient.email,
          },
          wallet: {
            balance: savedWallet.balance,
            accountNumber: savedWallet.bankDetails.accountNumber,
            bankName: savedWallet.bankDetails.bankName,
          },
        },
      });
    } catch (walletError) {
      console.error("Wallet creation error:", walletError);

      // Delete the patient record if wallet creation failed
      if (savedPatient && !walletCreationSuccess) {
        await PatientModel.findByIdAndDelete(savedPatient._id);
      }

      let errorMessage = "Failed to create wallet. Registration aborted.";

      if (walletError.response) {
        console.error("Paystack API Error:", walletError.response.data);
        errorMessage =
          walletError.response.data.message || "Payment service error occurred";
      }

      return res.status(500).json({
        title: "Registration Failed",
        message: errorMessage,
      });
    }
  } catch (e) {
    console.error("Registration error:", e);
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e.message}`,
    });
  }
};

const patientLogin = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (typeof email !== "string" || !email || !password) {
      return res.status(400).json({
        title: "Missing Fields",
        message:
          "Please make sure to provide your email and password, before trying to login",
      });
    }
    const normalizedEmail = email.trim().toLowerCase();
    const emailPattern = new RegExp(
      `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
      "i"
    );
    const patient = await PatientModel.findOne({ email: emailPattern });
    if (!patient) {
      return res.status(404).json({
        title: "Wrong Email",
        message: "The email you provided does not exist.",
      });
    }
    if (!patient.password || !(await bcrypt.compare(password, patient.password))) {
      return res.status(400).json({
        title: "Wrong Password",
        message: "The password you provided is incorrect.",
      });
    }

    const accessToken = jwt.sign(
      {
        patient: {
          clodocsID: patient.clodocsID,
          firstName: patient.firstName,
          lastName: patient.lastName,
          email: patient.email,
        },
      },
      process.env.PATIENT_ACCESS_SECRET_KEY,
      { expiresIn: "30d" }
    );
    const patientData = patient.toObject();
    delete patientData.password;
    delete patientData.googleId;
    delete patientData.otpCode;
    delete patientData.otpExpires;
    const loggedInTime = Date();
    Mailer.sendEmail(
      email,
      "Maryam From Clodocs!",
      `Welcome back, ${patient.firstName.trim()} ${patient.lastName.trim()} ${(patient.otherNames || "").trim()}.
          You have successfully logged into your Clodocs account. 
          We are here to support your healthcare needs with utmost care and confidentiality. 
          Wishing you good health and peace of mind.  
          If this login did not oiginate from you, olease let us know by sending an email to info@clodocs.com.

          Date: ${loggedInTime}, 
         `
    ).catch((error) =>
      console.error("Unable to send patient login email:", error.message)
    );
    return res.status(200).json({
      title: "Login Successful",
      patient: { accessToken, ...patientData },
    });
  } catch (e) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e.message}`,
    });
  }
};

//patients profile
const patientProfile = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    }).select("-password -googleId -otpCode -otpExpires");
    if (!patient) {
      res.status(404).json({
        title: "Patient Not Found",
        message: "There is no profile associated with this patient.",
      });
    } else {
      res.status(200).json({
        title: "Success",
        profile: patient,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//update password
const updatePatientPassword = async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      return res.status(404).json({
        title: "Patient Login Required",
        message:
          "Please make sure you are logged in before you can attempt to update your account password",
      });
    }
    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(400).json({
        title: "Invalid Password",
        message: "The new password must be at least 8 characters long.",
      });
    }
    if (
      patient.password &&
      (!oldPassword || !(await bcrypt.compare(oldPassword, patient.password)))
    ) {
      return res.status(400).json({
        title: "Wrong Old Password",
        message: "The old password you provided is incorrect.",
      });
    }
    const salt = await bcrypt.genSalt(10);
    patient.password = await bcrypt.hash(newPassword, salt);
    await patient.save();
    await PatientNotificationController.addPatientNotification({
      clodocsID: patient.clodocsID,
      title: "Account Password Updated",
      message: "Your account password was updated successfully.",
      type: "accountNotifications",
    });
    return res.status(200).json({
      title: "Password Updated Successfully",
      message: "Your account password was updated successfully.",
    });
  } catch (e) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//update patient profile data
const updatePatientProfile = async (req, res) => {
  try {
    // Fetch the patient
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      return res.status(404).json({
        title: "Profile Update Failed",
        message: "Patient not found",
      });
    }

    // Extract fields from the request body
    const {
      firstName,
      lastName,
      otherNames,
      dob,
      gender,
      phoneNumber,
      profileImage,
      nationality,
      country,
      state,
      city,
    } = req.body;

    // Update patient profile
    const updatedUser = await PatientModel.findOneAndUpdate(
      { clodocsID: patient.clodocsID },
      {
        firstName: firstName || patient.firstName,
        lastName: lastName || patient.lastName,
        otherNames: otherNames || patient.otherNames,
        gender: gender || patient.gender,
        dob: dob || patient.dob,
        profileImage: profileImage || patient.profileImage,
        phoneNumber: phoneNumber || patient.phoneNumber,
        country: country || patient.country,
        state: state || patient.state,
        city: city || patient.city,
        nationality: nationality || patient.nationality,
      },
      { new: true } // Return the updated document
    );

    if (!updatedUser) {
      return res.status(400).json({
        title: "Profile Update Failed",
        message: "Unable to update patient profile",
      });
    }

    const patientEMR = await ensurePatientEmr(updatedUser);
    await MedicalRecordModel.findOneAndUpdate(
      { emrID: patientEMR.emrID },
      {
        $set: {
          "patientInfo.firstName": updatedUser.firstName,
          "patientInfo.lastName": updatedUser.lastName,
          "patientInfo.otherNames": updatedUser.otherNames,
          "patientInfo.dob": updatedUser.dob,
          "patientInfo.gender": updatedUser.gender,
          "contactInfo.phoneNumber": updatedUser.phoneNumber,
          "contactInfo.email": updatedUser.email,
        },
      },
      { runValidators: true }
    );
    // Notify user and send response
    res.status(200).json({
      title: "Profile Updated Successfully",
      message: "You have successfully updated your profile.",
    });
    // Send email notification
    Mailer.sendEmail(
      updatedUser.email,
      "Maryam From Clodocs",
      `Dear ${updatedUser.firstName.trim()} ${updatedUser.lastName.trim()} ${
        updatedUser.otherNames ? updatedUser.otherNames.trim() : ""
      },
            You have successfully updated your account details. If the changes did not reflect, please log out and log back in.
            
            Should you have any questions or need assistance, feel free to reach out to us at Info@clodocs.com.
            Thank you for trusting CloDocs with your care.

            Warm regards,
            The CloDocs Team
      `
    );
    // Add a notification to the patient
    await PatientNotificationController.addPatientNotification({
      clodocsID: updatedUser.clodocsID,
      title: "Account Details Update",
      message: `You have successfully updated your account details.`,
      type: "accountNotifications",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error.message}`,
    });
  }
};

//send forgot password verification OTP
const sendForgotPasswordVerificationOTP = async (req, res) => {
  try {
    const { email } = req.body;
    const isRegisteredEmail = await PatientModel.findOne({ email: email });
    if (!isRegisteredEmail) {
      res.status(400).json({
        title: "Email Does Not Exist",
        message: "The email you provided does not exist",
      });
    } else {
      const verificationCode = Math.floor(
        100000 + Math.random() * 900000
      ).toString();

      // Set code expiration time (2 minutes)
      const verificationCodeExpires = Date.now() + 2 * 60 * 1000;
      isRegisteredEmail.otpCode = verificationCode;
      isRegisteredEmail.otpExpires = verificationCodeExpires;
      await isRegisteredEmail.save();

      Mailer.sendEmail(
        email,
        "Reset Password OTP",
        `Hello ${(isRegisteredEmail.firstName || "").trim()} ${(isRegisteredEmail.lastName || "").trim()}, here is your Clodocs forgot password OTP verification code \"${verificationCode}\"`
      );
      res.status(200).json({
        title: "OTP Sent",
        message: "A 6 digit OTP code has been sent to your email",
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//verify reset password OTP
const verifyResetPasswordOTPAndResetPassword = async (req, res) => {
  try {
    const { email, otp, newPassword } = req.body;
    const patient = await PatientModel.findOne({ email: email });
    if (!patient) {
      return res.status(404).json({
        title: "Email Does Not Exist",
        message: "The email you provided does not exist.",
      });
    }
    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(400).json({
        title: "Invalid Password",
        message: "A password of at least 8 characters is required.",
      });
    }
    if (patient.otpCode !== otp) {
      res.status(400).json({
        title: "Invalid OTP",
        message:
          "The OTP you provided is does not match the one we sent you, please check your email and try again",
      });
    } else {
      if (!patient.otpExpires || patient.otpExpires < Date.now()) {
        res.status(400).json({
          title: "Expired OTP",
          message:
            "The OTP you provided us has expired, please request for another OTP",
        });
      } else {
        const salt = await bcrypt.genSalt(10);
        const encryptPassword = await bcrypt.hash(newPassword, salt);
        patient.password = encryptPassword;
        patient.otpCode = undefined;
        patient.otpExpires = undefined;
        const updatePassword = await patient.save();
        if (updatePassword) {
          res.status(200).json({
            title: "Password Chaneged Successfully",
            message:
              "You have successfully changed your password, you can now go and login",
          });
          await PatientNotificationController.addPatientNotification({
            clodocsID: patient.clodocsID,
            title: "Account Password Updated Successfully",
            message: `Hello, ${patient.firstName} ${patient.lastName} ${patient.otherNames} you recently just forgot you password and decided to go for a forgot password option, we are glad to announce to you that your password has been updated successfully and can now be used to login to your account again.`,
            type: "accountNotifications",
          });
          Mailer.sendEmail(
            patient.email,
            "Maryam From Clodocs",
            `Dear ${(patient.firstName || "").trim()} ${(patient.lastName || "").trim()} ${(patient.otherNames || "").trim()},
            You have successfully changed your account password.
            You recently forgot what your account password is and then decided to apply for a forgot password option and with this option you successfully changed your password and is set for all your account login both on the mobile app and accross the web too.
            Want to prevent issues like this?
            Forgetting password is something very common, so don't feel bad about it, you can easily overcome this by writing down the password in a safe place (Books etc..)
            
            Should you have any questions or need assistance, feel free to reach out to us at Info@clodocs.com.
            Thank you for trusting CloDocs with your care. Together, we\'ll ensure your well-being is always a priority.

            Warm regards,
            The CloDocs Team
            `
          );
        } else {
          res.status(200).json({
            title: "Unable To Change Password",
            message:
              "Sorry we are unable to change your password at the moment, please try again later thank you.",
          });
        }
      }
    }
  } catch (e) {
    console.log(e);
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//send otp for email verification
const sendEmailVerificationOTP = async (req, res) => {
  try {
    const { email } = req.body;
    const isRegisteredEmail = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!isRegisteredEmail || email !== isRegisteredEmail.email) {
      return res.status(400).json({
        title: "Email Does Not Match",
        message: "You can only verify the email on your patient account.",
      });
    } else {
      const verificationCode = Math.floor(
        100000 + Math.random() * 900000
      ).toString();

      const verificationCodeExpires = Date.now() + 2 * 60 * 1000;
      isRegisteredEmail.otpCode = verificationCode;
      isRegisteredEmail.otpExpires = verificationCodeExpires;
      await isRegisteredEmail.save();

      Mailer.sendEmail(
        email,
        "Verify Email Address",
        `Hello ${(isRegisteredEmail.firstName || "").trim()} ${(isRegisteredEmail.lastName || "").trim()}, here is your Clodocs email OTP verification code \"${verificationCode}\"`
      );
      return res.status(200).json({
        title: "OTP Sent",
        message: "A 6 digit OTP code has been sent to your email",
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

//email verification
const emailOTPVerification = async (req, res) => {
  try {
    const { email, otp } = req.body;
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      res.status(404).json({
        title: "Patient Login Required",
        message: "You are expected to login before you can verify your email",
      });
    } else {
      if (email === patient.email) {
        if (patient.otpCode !== otp) {
          res.status(400).json({
            title: "Invalid OTP",
            message:
              "The OTP you provided is does not match the one we sent you, please check your email and try again",
          });
        } else {
          if (!patient.otpExpires || patient.otpExpires < Date.now()) {
            res.status(400).json({
              title: "Expired OTP",
              message:
                "The OTP you provided us has expired, please request for another OTP",
            });
          } else {
            patient.isEmailValid = true;
            patient.otpCode = undefined;
            patient.otpExpires = undefined;
            const isSuccessful = await patient.save();
            if (isSuccessful) {
              res.status(200).json({
                title: "Email Verified Successfully",
                message:
                  "You have successfully verified your email address and also increased your account security",
              });
              await PatientNotificationController.addPatientNotification({
                clodocsID: patient.clodocsID,
                title: "🎉 Congratulations! Your Email is Verified!",
                message: `
                Dear ${patient.firstName} ${patient.lastName} ${patient.otherNames},
                We are thrilled to inform you that your email address has been successfully verified! This important step not only enhances the security of your CloDocs account but also unlocks additional features and privileges designed to improve your experience.
                Here’s what this means for you:

                Enhanced Security: Your account is now more secure, protecting your personal and health-related information.
                Access to Exclusive Features: Enjoy advanced tools and functionalities tailored to make managing your care seamless and efficient.
                Improved Communication: Stay updated with timely notifications and important updates about your account and services.
                We’re here to ensure that your journey with CloDocs is as smooth and reassuring as possible. Should you have any questions or require assistance, please do not hesitate to reach out to us at Info@clodocs.com.

                Once again, thank you for trusting CloDocs to be your partner in care. Together, we are committed to making your well-being our priority.

                Warm regards,
                The CloDocs Team`,
                type: "accountNotifications",
              });
              Mailer.sendEmail(
                patient.email,
                "Maryam From Clodocs",
                `🎉 Congratulations! Your Email is Verified!

                  Dear ${patient.firstName} ${patient.lastName} ${patient.otherNames},
                  We are thrilled to inform you that your email address has been successfully verified! This important step not only enhances the security of your CloDocs account but also unlocks additional features and privileges designed to improve your experience.

                  Here’s what this means for you:

                  Enhanced Security: Your account is now more secure, protecting your personal and health-related information.
                  Access to Exclusive Features: Enjoy advanced tools and functionalities tailored to make managing your care seamless and efficient.
                  Improved Communication: Stay updated with timely notifications and important updates about your account and services.
                  We’re here to ensure that your journey with CloDocs is as smooth and reassuring as possible. Should you have any questions or require assistance, please do not hesitate to reach out to us at Info@clodocs.com.

                  Once again, thank you for trusting CloDocs to be your partner in care. Together, we are committed to making your well-being our priority.

                  Warm regards,
                  The CloDocs Team
                `
              );
            } else {
              res.status(200).json({
                title: "Unable To Verify Your Email",
                message:
                  "Sorry we are unable to verify your email at the moment, please try again later thank you.",
              });
            }
          }
        }
      } else {
        res.status(400).json({
          title: "Email Not Yours",
          message:
            "The email you are trying to access does not belong to you, please try to make sure that email you are trying to access does not belong to this account.",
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

const getAllPatient = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctor Not Found",
        message: "The authenticated doctor could not be found.",
      });
    }
    const appointments = await AppointmentModel.find({
      "doctor.clodocsID": doctor.clodocsID,
      status: { $in: ["upcoming", "completed", "missed"] },
    }).select("patient.clodocsID");
    const patientClodocsIDs = [
      ...new Set(
        appointments
          .map((appointment) => appointment.patient.clodocsID)
          .filter(Boolean)
      ),
    ];
    const patients = await PatientModel.find({
      clodocsID: { $in: patientClodocsIDs },
    }).select(
      "patientID clodocsID firstName lastName otherNames profileImage email"
    );
    return res.status(200).json({
      title: "Success",
      total: patients.length,
      data: patients,
    });
  } catch (error) {
    return res.status(500).json({
      title: "Server Error",
      message: error.message,
    });
  }
};

const deletePatient = async (req, res) => {
  try {
    const { email } = req.params;
    const patient = await PatientModel.findOne({ email: email });
    if (!patient) {
      res.status(404).json({
        title: "Not Found",
        message: "No patient with this email was found",
      });
    } else {
      const deleteData = await PatientModel.findOneAndDelete({
        clodocsID: patient.clodocsID,
      });
      if (!deleteData) {
        res.status(200).json({
          title: "Failed",
          message: "Failed to delete your account",
        });
      } else {
        res.status(200).json({
          title: "Deleted",
          message: "You account have been deleted",
        });
      }
    }
  } catch (e) {}
};

module.exports = {
  registerPatient,
  patientLogin,
  patientProfile,
  updatePatientPassword,
  updatePatientProfile,
  verifyResetPasswordOTPAndResetPassword,
  emailOTPVerification,
  sendEmailVerificationOTP,
  sendForgotPasswordVerificationOTP,
  getAllPatient,
  deletePatient,
};

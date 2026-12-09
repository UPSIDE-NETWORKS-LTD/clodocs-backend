const DoctorModel = require("../model/doctors_model");
const { v4 } = require("uuid");
const axios = require("axios");
const jwt = require("jsonwebtoken");
const WalletModel = require("../../payment/model/wallet_model");
const bcrypt = require("bcryptjs");
const PatientModel = require("../../patients/model/patient_model");
const DoctorNotificationController = require("../../notifications/controller/notification_controller");
const Mailer = require("../../../config/mailer_config");
const {
  OTP_LIFETIME_MS,
  emailLookup,
  generateOtp,
  isOtpValid,
  normalizeEmail,
} = require("../../auth/otp_utils");

//register new doctor
const registerDoctor = async (req, res) => {
  try {
    const {
      firstName,
      lastName,
      otherNames,
      dob,
      gender,
      phoneNumber,
      email,
      password,
    } = req.body;

    if (
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      typeof password !== "string" ||
      password.length < 8
    ) {
      return res.status(400).json({
        title: "Invalid Registration Details",
        message:
          "A valid email and a password of at least 8 characters are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const emailPattern = new RegExp(
      `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
      "i"
    );
    const [availableEmail, availablePhoneNumber] = await Promise.all([
      DoctorModel.findOne({ email: emailPattern }),
      phoneNumber
        ? DoctorModel.findOne({ phoneNumber })
        : Promise.resolve(null),
    ]);
    if (availableEmail) {
      res.status(400).json({
        title: "Email Already Exists",
        message:
          "The emil you are trying to use is already in use by another doctor, please try to use a valid email, Thank You.",
      });
    } else {
      if (availablePhoneNumber) {
        res.status(400).json({
          title: "Phone Number Already Exists",
          message:
            "The phone number you are trying to use is already in use by another doctor, Thank You.",
        });
      } else {
        const salt = await bcrypt.genSalt(10);
        const encrypPassword = await bcrypt.hash(password, salt);
        const newDoctor = new DoctorModel({
          clodocsID: v4(),
          firstName,
          lastName,
          otherNames,
          gender,
          dob,
          phoneNumber,
          email: normalizedEmail,
          password: encrypPassword,
        });
        const saveDoctor = await newDoctor.save();
        if (saveDoctor) {
          // Proceed with wallet creation
          let walletCreationSuccess = false;
          let savedWallet = null;

          try {
            const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY;

            // Validate email format
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(saveDoctor.email)) {
              throw new Error("Invalid email format");
            }

            // Create Paystack customer
            const customerResponse = await axios.post(
              "https://api.paystack.co/customer",
              {
                email: saveDoctor.email,
                first_name: saveDoctor.firstName,
                last_name: saveDoctor.lastName,
                phone: saveDoctor.phoneNumber,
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
              patientID: saveDoctor.clodocsID,
              clodocsID: v4(),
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

            // Update patient with wallet reference
            saveDoctor.wallet = savedWallet._id;
            await saveDoctor.save();

            return res.status(201).json({
              title: "Registration Successful",
              message: "Patient account and wallet created successfully",
              data: {
                patient: {
                  id: saveDoctor._id,
                  patientID: saveDoctor.patientID,
                  name: `${saveDoctor.firstName} ${saveDoctor.lastName}`,
                  email: saveDoctor.email,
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
            if (saveDoctor && !walletCreationSuccess) {
              await DoctorModel.findByIdAndDelete(saveDoctor._id);
            }

            let errorMessage = "Failed to create wallet. Registration aborted.";

            if (walletError.response) {
              console.error("Paystack API Error:", walletError.response.data);
              errorMessage =
                walletError.response.data.message ||
                "Payment service error occurred";
            }

            return res.status(500).json({
              title: "Registration Failed",
              message: errorMessage,
            });
          }
        } else {
          res.status(201).json({
            title: "Registration Was Not Successful",
            message:
              "Sorry, but your account, please check the details you provided us and try again later",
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

const createWalletForExistingDoctors = async (req, res) => {
  try {
    // Find all doctors without wallets
    const doctorsWithoutWallets = await DoctorModel.find({
      wallet: { $exists: false },
    });

    if (!doctorsWithoutWallets.length) {
      return res.status(200).json({
        title: "No Doctors Need Wallets",
        message:
          "All doctors already have wallets associated with their accounts",
      });
    }

    const results = {
      successCount: 0,
      failCount: 0,
      failures: [],
    };

    // Process each doctor one by one to avoid rate limiting
    for (const doctor of doctorsWithoutWallets) {
      try {
        const paystackSecretKey = process.env.PAYSTACK_SECRET_KEY;

        // Validate email format
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(doctor.email)) {
          throw new Error("Invalid email format");
        }

        // Create Paystack customer
        const customerResponse = await axios.post(
          "https://api.paystack.co/customer",
          {
            email: doctor.email,
            first_name: doctor.firstName,
            last_name: doctor.lastName,
            phone: doctor.phoneNumber,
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
          patientID: doctor.clodocsID,
          clodocsID: v4(),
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

        const savedWallet = await newWallet.save();

        // Update doctor with wallet reference
        doctor.wallet = savedWallet._id;
        await doctor.save();

        results.successCount++;
      } catch (error) {
        console.error(
          `Failed to create wallet for doctor ${doctor._id}:`,
          error
        );
        results.failCount++;
        results.failures.push({
          doctorId: doctor._id,
          email: doctor.email,
          error: error.response?.data?.message || error.message,
        });
      }
    }

    return res.status(200).json({
      title: "Wallet Creation Summary",
      message: `Processed ${doctorsWithoutWallets.length} doctors without wallets`,
      data: {
        totalProcessed: doctorsWithoutWallets.length,
        successCount: results.successCount,
        failCount: results.failCount,
        failures: results.failures,
      },
    });
  } catch (e) {
    console.error("Error in createWalletForExistingDoctors:", e);
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e.message}`,
    });
  }
};

const doctorLogin = async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({
        title: "Missing Fields",
        message: "Email and password are required.",
      });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const emailPattern = new RegExp(
      `^${normalizedEmail.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
      "i"
    );
    const doctor = await DoctorModel.findOne({ email: emailPattern });
    if (!doctor) {
      return res.status(404).json({
        title: "Wrong Email",
        message: "The email you provided does not exist",
      });
    }

    const isPassword = await bcrypt.compare(password, doctor.password);
    if (!isPassword) {
      return res.status(400).json({
        title: "Wrong Password",
        message:
          "The password you provided is incorrect, please check the password and try again, Thank You.",
      });
    }

    const accessToken = jwt.sign(
      {
        doctor: {
          id: doctor.id,
          clodocsID: doctor.clodocsID,
          firstName: doctor.firstName,
          lastName: doctor.lastName,
          email: doctor.email,
        },
      },
      process.env.ACCESS_TOKEN_SECRET_KEY,
      { expiresIn: "2d" }
    );

    const doctorData = doctor.toObject();
    delete doctorData.password;
    delete doctorData.googleId;
    delete doctorData.otpCode;
    delete doctorData.otpExpires;
    return res.status(200).json({
      title: "Login Successful",
      doctor: { accessToken, ...doctorData },
    });
  } catch (e) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e.message}`,
    });
  }
};

//update profile
const updateDoctorProfile = async (req, res) => {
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
    const {
      firstName,
      lastName,
      otherName,
      otherNames,
      dob,
      title,
      gender,
      phoneNumber,
      profileImage,
      nationality,
      country,
      state,
      city,
      professionalCategory,
      yearsOfExperience,
      experties,
      conditionsTreadted,
      bioGraphy,
      licenseInsurer,
      practiceLicenseNumber,
      anyOtherDocuments,
      univercityAttended,
      cirtificateObtainedAndYear,
      certificateUpload,
      ownsAPrivateClinic,
      privateClinicOrHospital,
      hospitalAddress,
      daysAndTimeOfConsultation,
      serviceFee,
      isOnLeave,
      leaveDurationStart,
      leaveDurationEnd,
      accessPoint,
    } = req.body;

    const updatedUser = await DoctorModel.findOneAndUpdate(
      { clodocsID: doctor.clodocsID },
      {
        firstName: firstName != null ? firstName : doctor.firstName,
        lastName: lastName != null ? lastName : doctor.lastName,
        otherNames:
          otherNames != null
            ? otherNames
            : otherName != null
              ? otherName
              : doctor.otherNames,
        gender: gender != null ? gender : doctor.gender,
        dob: dob != null ? dob : doctor.dob,
        title: title != null ? title : doctor.title,
        profileImage: profileImage != null ? profileImage : doctor.profileImage,
        phoneNumber: phoneNumber != null ? phoneNumber : doctor.phoneNumber,
        nationality: nationality != null ? nationality : doctor.nationality,
        country: country != null ? country : doctor.country,
        state: state != null ? state : doctor.state,
        city: city != null ? city : doctor.city,
        accessPoint: accessPoint != null ? accessPoint : doctor.accessPoint,
        isOnLeave: isOnLeave != null ? isOnLeave : doctor.isOnLeave,
        leaveDurationStart:
          leaveDurationStart != null
            ? leaveDurationStart
            : doctor.leaveDurationStart,
        leaveDurationEnd:
          leaveDurationEnd != null ? leaveDurationEnd : doctor.leaveDurationEnd,
        professionalCategory:
          professionalCategory != null
            ? professionalCategory
            : doctor.professionalCategory,
        yearsOfExperience:
          yearsOfExperience != null
            ? yearsOfExperience
            : doctor.yearsOfExperience,
        experties: experties != null ? experties : doctor.experties,
        conditionsTreadted:
          conditionsTreadted != null
            ? conditionsTreadted
            : doctor.conditionsTreadted,
        bioGraphy: bioGraphy != null ? bioGraphy : doctor.bioGraphy,
        licenseInsurer:
          licenseInsurer != null ? licenseInsurer : doctor.licenseInsurer,
        practiceLicenseNumber:
          practiceLicenseNumber != null
            ? practiceLicenseNumber
            : doctor.practiceLicenseNumber,
        anyOtherDocuments:
          anyOtherDocuments != null
            ? anyOtherDocuments
            : doctor.anyOtherDocuments,
        univercityAttended:
          univercityAttended != null
            ? univercityAttended
            : doctor.univercityAttended,
        cirtificateObtainedAndYear:
          cirtificateObtainedAndYear != null
            ? cirtificateObtainedAndYear
            : doctor.cirtificateObtainedAndYear,
        certificateUpload:
          certificateUpload != null
            ? certificateUpload
            : doctor.certificateUpload,
        ownsAPrivateClinic:
          ownsAPrivateClinic != null
            ? ownsAPrivateClinic
            : doctor.ownsAPrivateClinic,
        privateClinicOrHospital:
          privateClinicOrHospital != null
            ? privateClinicOrHospital
            : doctor.privateClinicOrHospital,
        hospitalAddress:
          hospitalAddress != null ? hospitalAddress : doctor.hospitalAddress,
        daysAndTimeOfConsultation:
          daysAndTimeOfConsultation != null
            ? daysAndTimeOfConsultation
            : doctor.daysAndTimeOfConsultation,
        serviceFee: serviceFee != null ? serviceFee : doctor.serviceFee,
      }
    );

    if (!updatedUser) {
      res.status(400).json({
        title: "Profile Update Failed",
        message: "Doctor is not a valid doctor",
      });
    } else {
      const UpdatedDoctorProfile = await DoctorModel.findOne({
        clodocsID: req.doctor.clodocsID,
      }).select("-password -googleId -otpCode -otpExpires");
      if (!UpdatedDoctorProfile) {
        res.status(400).json({
          title: "Profile Update Failed",
          message:
            "Sorry we were unable to update your profile at this time, please try again later",
        });
      } else {
        res.status(200).json({
          title: "Clodcos Doctor  Update Profile Message",
          status: 200,
          successful: true,
          message: "You have successfully updated your profile.",
          UpdatedDoctorProfile,
        });
      }
    }
  } catch (error) {
    console.log(error);
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${error}`,
    });
  }
};

//doctor profile
const doctorProfile = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    }).select("-password -googleId -otpCode -otpExpires");
    if (!doctor) {
      res.status(404).json({
        title: "Doctor Not Found",
        message: "This doctor profile does not exist",
      });
    } else {
      res.status(200).json({
        title: "Success",
        profile: doctor,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const doctorByID = async (req, res) => {
  try {
    const { docID } = req.params;
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    if (!patient) {
      res.status(400).json({
        title: "Patient Login Required",
        message: "You are to login before accessing this route",
      });
    } else {
      const doctor = await DoctorModel.findOne({ clodocsID: docID }).select(
        "-password -googleId -otpCode -otpExpires"
      );
      if (!doctor) {
        res.status(404).json({
          title: "Doctor Not Found",
          message: "The doctor you are looking for does not exist",
        });
      } else {
        res.status(200).json({
          title: "Success",
          doctors: doctor,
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

//update password (in ap password update)
const updatePassword = async (req, res) => {
  try {
    const { oldPassword, newPassword } = req.body;
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctors Only",
        message:
          "You need to login with a doctor account to be able to access this feature",
      });
    }
    if (typeof newPassword !== "string" || newPassword.length < 8) {
      return res.status(400).json({
        title: "Invalid Password",
        message: "The new password must be at least 8 characters long.",
      });
    }
    if (
      doctor.password &&
      (!oldPassword || !(await bcrypt.compare(oldPassword, doctor.password)))
    ) {
      return res.status(400).json({
        title: "Wrong Old Password",
        message: "The old password you provided is incorrect.",
      });
    }
    doctor.password = await bcrypt.hash(newPassword, 10);
    await doctor.save();
    return res.status(200).json({
      title: "Password Updated Successfully",
      message: "Your password was updated successfully.",
    });
  } catch (e) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e.message}`,
    });
  }
};

//search for doctors
const searchForValidDoctors = async (req, res) => {
  try {
    const { firstName } = req.query;
    const searchTerm = typeof firstName === "string" ? firstName.trim() : "";
    const query = { isApproved: true };
    if (typeof req.query.gender === "string" && req.query.gender.trim()) {
      query.gender = new RegExp(
        `^${req.query.gender.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
        "i"
      );
    }
    if (searchTerm) {
      const escapedSearchTerm = searchTerm.replace(
        /[.*+?^${}()|[\]\\]/g,
        "\\$&"
      );
      const regex = new RegExp(escapedSearchTerm, "i");
      query.$or = [
        { firstName: regex },
        { lastName: regex },
        { otherNames: regex },
        { email: regex },
        { professionalCategory: regex },
        { experties: regex },
      ];
    }
    const doctors = await DoctorModel.find(query).select(
      "-password -googleId -otpCode -otpExpires"
    );
    res.status(200).json({ doctors });
  } catch (error) {
    res.status(500).json({ doctor: "Server error." });
  }
};
//filter doctors
const filterDoctors = async (req, res) => {
  try {
    const { filter, value } = req.query;
    const query = { isApproved: true };
    switch (filter) {
      case "gender":
        if (typeof value !== "string" || !value.trim()) {
          return res.status(400).json({
            title: "Invalid Filter",
            message: "A gender value is required.",
          });
        }
        query.gender = new RegExp(
          `^${value.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
          "i"
        );
        if (typeof req.query.search === "string" && req.query.search.trim()) {
          const escaped = req.query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const searchRegex = new RegExp(escaped, "i");
          query.$or = [
            { firstName: searchRegex },
            { lastName: searchRegex },
            { otherNames: searchRegex },
            { professionalCategory: searchRegex },
            { experties: searchRegex },
          ];
        }
        break;
      case "alphabet":
        if (typeof value !== "string" || !value.trim()) {
          return res.status(400).json({
            title: "Invalid Filter",
            message: "A search value is required for alphabet filtering.",
          });
        }
        {
          const escaped = value.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
          const regex = new RegExp(escaped, "i");
          query.$or = [
            { firstName: regex },
            { lastName: regex },
            { otherNames: regex },
          ];
        }
        break;
      case "age":
        if (value) {
          const currentYear = new Date().getFullYear();
          const age = parseInt(value, 10);
          if (!isNaN(age)) {
            const minYear = currentYear - age - 1;
            const maxYear = currentYear - age;
            query.dob = {
              $gte: new Date(`${minYear}-01-01`),
              $lte: new Date(`${maxYear}-12-31`),
            };
          }
        }
        break;
      default:
        return res.status(400).json({
          title: "Invalid Filter",
          message: "The provided filter type is not supported.",
        });
    }
    const doctors = await DoctorModel.find(query).select(
      "-password -googleId -otpCode -otpExpires"
    );
    res.set("doctors-query-result-count", doctors.length);
    res.status(200).json({ doctors });
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e.message}`,
    });
  }
};

//get all available valid doctors and display them for patients
const getAllValidDoctor = async (req, res) => {
  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });
    const doctors = await DoctorModel.find({ isApproved: true }).select(
      "-password -googleId -otpCode -otpExpires"
    );
    if (!patient) {
      res.status(404).json({
        title: "Login Required",
        message:
          "You are expected to login before you can be able to access this feature",
      });
    } else {
      res.status(200).json({
        title: "Successful",
        doctors: doctors,
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const getAllDoctor = async (req, res) => {
  try {
    // const doctors = await DoctorModel.find({
    //   profileImage: { $exists: true, $ne: "" },
    // });

    const doctors = await DoctorModel.find().select(
      "-password -googleId -otpCode -otpExpires"
    );

    res.status(200).json({
      total: doctors.length,
      title: "Successful",
      doctors: doctors,
    });
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e}`,
    });
  }
};

const deleteDoctorProfile = async (req, res) => {
  try {
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "Doctors Not Found",
        message: "The doctor profile you are looking for does not exist",
      });
    }
    const deleteProfile = await DoctorModel.findOneAndDelete({
      clodocsID: doctor.clodocsID,
    });
    if (!deleteProfile) {
      return res.status(500).json({
        title: "Unable To Delete Profile",
        message: "Profile could not be deleted.",
      });
    }
    return res.status(200).json({
      title: "Profile Deleted",
      message: "Doctor profile deleted successfully",
    });
  } catch (e) {
    return res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e.message}`,
    });
  }
};

//view doctors profile and add it as a view count
const doctorProfileViewCount = async (req, res) => {
  const { doctorClodocsID } = req.body;

  try {
    const patient = await PatientModel.findOne({
      clodocsID: req.patient.clodocsID,
    });

    if (!patient) {
      return res.status(404).json({ message: "Patient not found" });
    }

    const result = await DoctorModel.findOneAndUpdate(
      { clodocsID: doctorClodocsID },
      {
        $push: {
          profileView: {
            clodocsID: patient.clodocsID,
            viewedAt: new Date(),
          },
        },
      },
      { new: true }
    );

    if (result) {
      res.status(200).json({ message: "Patient view added", doctor: result });
    } else {
      res.status(404).json({ message: "Doctor not found" });
    }
  } catch (error) {
    res.status(500).json({ message: "Error adding patient view", error });
  }
};

//review doctor
const reviewDoctor = async (req, res) => {
  const { doctorClodocsID, message, star } = req.body;
  const patient = await PatientModel.findOne({
    clodocsID: req.patient.clodocsID,
  });

  try {
    const result = await DoctorModel.findOneAndUpdate(
      { clodocsID: doctorClodocsID },
      {
        $push: {
          reviews: {
            clodocsID: patient.clodocsID,
            firstName: patient.firstName,
            lastName: patient.lastName,
            otherNames: patient.otherNames,
            message: message,
            star: star,
            viewedAt: new Date(),
          },
        },
      },
      { new: true }
    );

    if (result) {
      res.status(200).json({ message: "Patient review added", doctor: result });
    } else {
      res.status(404).json({ message: "Doctor not found" });
    }
  } catch (error) {
    console.log(error);
    res.status(500).json({ message: "Error adding patient review", error });
  }
};

//forgot password
const forgotPassword = async (req, res) => {
  try {
    const { email, newPassword } = req.body;

    const doctor = await DoctorModel.findOne({ email: email });
    if (!doctor) {
      res.status(404).json({
        title: "Email Not Found",
        message:
          "The email you provided does not exist, please check the email and try again, Thank You.",
      });
    } else {
      const salt = await bcrypt.genSalt(10);
      const encrypPassword = await bcrypt.hash(newPassword, salt);
      const updatePassword = await PatientModel.findOneAndUpdate(
        {
          email: email,
        },
        { password: encrypPassword }
      );
      if (!updatePassword) {
        res.status(400).json({
          title: "Password Reset Failed",
          message:
            "Sorry, we are unable to reset your password at this time, please try again later. Thank You",
        });
      } else {
        res.status(200).json({
          title: "Password Reset Successful",
          message: "You have successfully reset your password",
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

//send forgot password verification OTP
const sendForgotPasswordVerificationOTP = async (req, res) => {
  try {
    const email = normalizeEmail(req.body.email);
    if (!email) {
      return res.status(400).json({
        title: "Email Required",
        message: "Enter the email address on your doctor account.",
      });
    }
    const isRegisteredEmail = await DoctorModel.findOne({
      email: emailLookup(email),
    });
    if (!isRegisteredEmail) {
      return res.status(400).json({
        title: "Email Does Not Exist",
        message: "The email you provided does not exist",
      });
    } else {
      const verificationCode = generateOtp();
      isRegisteredEmail.otpCode = verificationCode;
      isRegisteredEmail.otpExpires = new Date(Date.now() + OTP_LIFETIME_MS);
      await isRegisteredEmail.save();

      await Mailer.sendEmail(
        isRegisteredEmail.email,
        "Your Clodocs password reset code",
        `Hello ${(isRegisteredEmail.firstName || "").trim()} ${(isRegisteredEmail.lastName || "").trim()},\n\nYour Clodocs password reset code is ${verificationCode}.\n\nThis code expires in 10 minutes. If you did not request a password reset, you can ignore this email.`
      );
      return res.status(200).json({
        title: "OTP Sent",
        message: "A 6-digit code has been sent to your email. It expires in 10 minutes.",
      });
    }
  } catch (error) {
    console.error("Doctor password reset code delivery failed:", error.message);
    return res.status(500).json({
      title: "Email Delivery Failed",
      message: "Unable to send the password reset code right now. Please try again later.",
    });
  }
};

//verify reset password OTP
const verifyResetPasswordOTPAndResetPassword = async (req, res) => {
  try {
    const { otp, newPassword } = req.body;
    const email = normalizeEmail(req.body.email);
    const doctor = await DoctorModel.findOne({ email: emailLookup(email) });
    if (!doctor) {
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
    if (!isOtpValid(doctor, otp)) {
      return res.status(400).json({
        title: "Invalid OTP",
        message:
          "The code is invalid or expired. Request a new code and try again.",
      });
    } else {
      const encryptPassword = await bcrypt.hash(newPassword, 10);
      doctor.password = encryptPassword;
      doctor.otpCode = undefined;
      doctor.otpExpires = undefined;
      await doctor.save();
      await Mailer.sendEmail(
        doctor.email,
        "Your Clodocs password was changed",
        `Hello ${(doctor.firstName || "").trim()} ${(doctor.lastName || "").trim()},\n\nYour Clodocs password was changed successfully. If you did not make this change, contact Clodocs support immediately.`
      ).catch((error) =>
        console.error("Unable to send doctor password update email:", error.message)
      );
      return res.status(200).json({
        title: "Password Changed Successfully",
        message: "Your password was reset. You can now sign in.",
      });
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
    const email = normalizeEmail(req.body.email);
    const isRegisteredEmail = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (
      !isRegisteredEmail ||
      email !== normalizeEmail(isRegisteredEmail.email)
    ) {
      return res.status(400).json({
        title: "Email Does Not Match",
        message: "You can only verify the email on your doctor account.",
      });
    } else {
      const verificationCode = generateOtp();
      isRegisteredEmail.otpCode = verificationCode;
      isRegisteredEmail.otpExpires = new Date(Date.now() + OTP_LIFETIME_MS);
      await isRegisteredEmail.save();

      await Mailer.sendEmail(
        isRegisteredEmail.email,
        "Verify Email Address",
        `Hello ${(isRegisteredEmail.firstName || "").trim()} ${(isRegisteredEmail.lastName || "").trim()},\n\nYour Clodocs email verification code is ${verificationCode}.\n\nThis code expires in 10 minutes.`
      );
      return res.status(200).json({
        title: "OTP Sent",
        message: "A 6 digit OTP code has been sent to your email",
      });
    }
  } catch (e) {
    console.error("Doctor email verification OTP delivery failed:", e.message);
    res.status(500).json({
      title: "Email Delivery Failed",
      message: "Unable to send the verification code right now. Please try again later.",
    });
  }
};

//email verification
const emailOTPVerification = async (req, res) => {
  try {
    const { otp } = req.body;
    const email = normalizeEmail(req.body.email);
    const doctor = await DoctorModel.findOne({
      clodocsID: req.doctor.clodocsID,
    });
    if (!doctor) {
      return res.status(404).json({
        title: "doctor Login Required",
        message: "You are expected to login before you can verify your email",
      });
    } else {
      if (email === normalizeEmail(doctor.email)) {
        if (!isOtpValid(doctor, otp)) {
          return res.status(400).json({
            title: "Invalid OTP",
            message:
              "The code is invalid or expired. Request a new code and try again.",
          });
        } else {
          doctor.isEmailVerified = true;
          doctor.otpCode = undefined;
          doctor.otpExpires = undefined;
          await doctor.save();
          await Mailer.sendEmail(
            doctor.email,
            "Your Clodocs email is verified",
            `Hello ${(doctor.firstName || "").trim()} ${(doctor.lastName || "").trim()},\n\nYour Clodocs email address has been verified successfully.`
          ).catch((error) =>
            console.error("Unable to send doctor email verification notice:", error.message)
          );
          return res.status(200).json({
            title: "Email Verified Successfully",
            message:
              "You have successfully verified your email address and also increased your account security",
          });
        }
      } else {
        return res.status(400).json({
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

module.exports = {
  registerDoctor,
  doctorLogin,
  updateDoctorProfile,
  doctorProfile,
  updatePassword,
  searchForValidDoctors,
  getAllValidDoctor,
  doctorProfileViewCount,
  reviewDoctor,
  forgotPassword,
  sendEmailVerificationOTP,
  sendForgotPasswordVerificationOTP,
  verifyResetPasswordOTPAndResetPassword,
  emailOTPVerification,
  getAllDoctor,
  filterDoctors,
  deleteDoctorProfile,
  doctorByID,
  createWalletForExistingDoctors,
};

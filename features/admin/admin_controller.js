const jwt = require("jsonwebtoken");
const Patient = require("../patients/model/patient_model");
const Doctor = require("../doctors/model/doctors_model");
const Appointment = require("../appointments/model/appointment_model");
const Transaction = require("../payment/transaction/model/transaction_model");
const Wallet = require("../payment/model/wallet_model");

const ADMIN_EMAIL = "admin@clodocs.com";
const ADMIN_PASSWORD = "welcome2026";

const login = async (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  if (
    email !== ADMIN_EMAIL ||
    password !== (process.env.ADMIN_PASSWORD || ADMIN_PASSWORD)
  ) {
    return res.status(401).json({ message: "Invalid admin credentials." });
  }

  const token = jwt.sign(
    { admin: true, email: ADMIN_EMAIL },
    process.env.ADMIN_ACCESS_SECRET || "clodocs-admin-development-secret",
    { expiresIn: "12h" }
  );
  return res.status(200).json({
    token,
    admin: { email: ADMIN_EMAIL, name: "Clodocs Administrator" },
  });
};

const dashboard = async (_req, res) => {
  const [
    patientCount,
    doctorCount,
    appointmentCount,
    upcomingCount,
    transactions,
  ] = await Promise.all([
    Patient.countDocuments(),
    Doctor.countDocuments(),
    Appointment.countDocuments(),
    Appointment.countDocuments({ status: "upcoming" }),
    Transaction.find({}).sort({ createdAt: -1 }).limit(20).lean(),
  ]);

  const companyWallet = await Wallet.findOne({ patientID: "CLODOCS_COMPANY" }).lean();
  const revenueTransactions = await Transaction.find({
    description: {
      $in: ["Clodocs appointment service fee", "Clodocs appointment service fee (card)"],
    },
  }).lean();
  const revenue = revenueTransactions.reduce(
    (sum, transaction) => sum + Number(transaction.amount || 0),
    0
  );

  return res.status(200).json({
    totals: {
      patients: patientCount,
      doctors: doctorCount,
      appointments: appointmentCount,
      upcomingAppointments: upcomingCount,
      revenue,
      companyBalance: Number(companyWallet?.balance || 0),
    },
    recentTransactions: transactions,
  });
};

const getPatients = async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const search = String(req.query.search || "").trim();
  const filter = search
    ? {
        $or: [
          { firstName: { $regex: search, $options: "i" } },
          { lastName: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
          { patientID: { $regex: search, $options: "i" } },
        ],
      }
    : {};
  const [items, total] = await Promise.all([
    Patient.find(filter)
      .select("-password")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Patient.countDocuments(filter),
  ]);
  return res.status(200).json({ items, total, page, limit });
};

const updatePatient = async (req, res) => {
  const allowed = [
    "firstName",
    "lastName",
    "otherNames",
    "phoneNumber",
    "gender",
  ];
  const update = {};
  for (const field of allowed) {
    if (req.body[field] !== undefined) update[field] = req.body[field];
  }
  const patient = await Patient.findByIdAndUpdate(req.params.id, update, {
    new: true,
    runValidators: true,
  }).select("-password");
  if (!patient) return res.status(404).json({ message: "Patient not found." });
  return res.status(200).json(patient);
};

const deletePatient = async (req, res) => {
  const patient = await Patient.findByIdAndDelete(req.params.id);
  if (!patient) return res.status(404).json({ message: "Patient not found." });
  await Wallet.deleteMany({ clodocsID: patient.clodocsID });
  return res.status(200).json({ message: "Patient deleted." });
};

const getDoctors = async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const search = String(req.query.search || "").trim();
  const filter = search
    ? {
        $or: [
          { firstName: { $regex: search, $options: "i" } },
          { lastName: { $regex: search, $options: "i" } },
          { email: { $regex: search, $options: "i" } },
        ],
      }
    : {};
  const [items, total] = await Promise.all([
    Doctor.find(filter)
      .select("-password")
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Doctor.countDocuments(filter),
  ]);
  return res.status(200).json({ items, total, page, limit });
};

const updateDoctor = async (req, res) => {
  const allowed = [
    "firstName",
    "lastName",
    "otherNames",
    "phoneNumber",
    "gender",
    "isApproved",
  ];
  const update = {};
  for (const field of allowed) {
    if (req.body[field] !== undefined) update[field] = req.body[field];
  }
  const doctor = await Doctor.findByIdAndUpdate(req.params.id, update, {
    new: true,
    runValidators: true,
  }).select("-password");
  if (!doctor) return res.status(404).json({ message: "Doctor not found." });
  return res.status(200).json(doctor);
};

const deleteDoctor = async (req, res) => {
  const doctor = await Doctor.findByIdAndDelete(req.params.id);
  if (!doctor) return res.status(404).json({ message: "Doctor not found." });
  await Wallet.deleteMany({ clodocsID: doctor.clodocsID });
  return res.status(200).json({ message: "Doctor deleted." });
};

const getAppointments = async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const status = String(req.query.status || "").trim();
  const filter = status ? { status } : {};
  const [items, total] = await Promise.all([
    Appointment.find(filter)
      .sort({ date: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Appointment.countDocuments(filter),
  ]);
  return res.status(200).json({ items, total, page, limit });
};

const cancelAppointment = async (req, res) => {
  const appointment = await Appointment.findByIdAndUpdate(
    req.params.id,
    { $set: { status: "cancelled" }, $unset: { slotReservationKey: 1 } },
    { new: true }
  );
  if (!appointment) return res.status(404).json({ message: "Appointment not found." });
  return res.status(200).json(appointment);
};

const rescheduleAppointment = async (req, res) => {
  const date = new Date(req.body.date);
  if (Number.isNaN(date.getTime()) || date <= new Date()) {
    return res.status(400).json({ message: "A valid future date is required." });
  }
  const appointment = await Appointment.findByIdAndUpdate(
    req.params.id,
    { $set: { date, status: "upcoming" }, $unset: { slotReservationKey: 1 } },
    { new: true }
  );
  if (!appointment) return res.status(404).json({ message: "Appointment not found." });
  return res.status(200).json(appointment);
};

const getTransactions = async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1);
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 25));
  const [items, total] = await Promise.all([
    Transaction.find({})
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),
    Transaction.countDocuments(),
  ]);
  return res.status(200).json({ items, total, page, limit });
};

module.exports = {
  login,
  dashboard,
  getPatients,
  updatePatient,
  deletePatient,
  getDoctors,
  updateDoctor,
  deleteDoctor,
  getAppointments,
  cancelAppointment,
  rescheduleAppointment,
  getTransactions,
};

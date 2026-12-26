require("dotenv").config();

const express = require("express");
const cors = require("cors");
const http = require("http");
const { Server } = require("socket.io");
const databaseConnection = require("./config/database_connection");
const doctorRouter = require("./features/doctors/routes/doctor_route");
const patientRouter = require("./features/patients/routes/patient_router");
const notificationRouter = require("./features/notifications/routes/notification_route");
const emrRouter = require("./features/emr/routes/emr_routes");
const cartRouter = require("./features/trades/cart/routes/cart_route");
const appointmentRouter = require("./features/appointments/routes/appointment_route");
const paymentRouter = require("./features/payment/routes/payment_routes");
const paymentWebHookRouter = require("./features/payment/hooks/pay_stack_web_hook_router");
const transactionRouter = require("./features/payment/transaction/routes/transaction_route");
const ambulanceRouter = require("./features/ambulance/routes/ambulance_router");
const ClobotAPIKeyRoute = require("./config/clobot_api_key/routes/clobot_api_key_route");
const rescheduleRouter = require("./features/appointments/routes/reschedule_routes");
const clobotRouter = require("./features/clobot/routes/clobot_routes");
const pharmacyRouter = require("./features/trades/phamarcy/routes/phamarcy_routes");
const drugsRouter = require("./features/trades/drugs/routes/drugs_route");
const appointmentChatRouter = require("./features/chat/appointment_chat_routes");
const initializeAppointmentChat = require("./features/chat/appointment_chat_socket");
const adminRouter = require("./features/admin/admin_routes");
const {
  AppointmentChatMessage,
} = require("./features/chat/appointment_chat_model");
const AppointmentModel = require("./features/appointments/model/appointment_model");
const app = express();
const PORT = process.env.PORT || 1200;
const allowedOrigins = (process.env.CORS_ORIGINS || "https://clodocs.com")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
const corsOrigin = (origin, callback) => {
  const isLocalOrigin =
    typeof origin === "string" &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  if (!origin || allowedOrigins.includes(origin) || isLocalOrigin) {
    return callback(null, true);
  }
  return callback(new Error("Origin is not allowed by CORS."));
};

app.use(
  cors({
    origin: corsOrigin,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization", "x-access-token"],
    credentials: true,
  }),
);

app.use(
  express.json({
    limit: "15mb",
    verify: (req, _res, buffer) => {
      req.rawBody = buffer;
    },
  }),
);

app.use("/api/v1/clodocs/doctor", doctorRouter);
app.use("/api/v1/clodocs/patient", patientRouter);
app.use("/api/v1/clodocs/chat", appointmentChatRouter);
app.use("/api/v1/clodocs/clobot", clobotRouter);
app.use("/api/v1/clodocs/notification", notificationRouter);
app.use("/api/v1/clodocs/emr", emrRouter);
app.use("/api/v1/clodocs/carts", cartRouter);
app.use("/api/v1/clodocs/reschedule", rescheduleRouter);
app.use("/api/v1/clodocs/appointment", appointmentRouter);
app.use("/api/v1/clodocs/payment", paymentRouter);
app.use("/api/v1/clodocs/ambulance", ambulanceRouter);
app.use("/api/v1/clodocs/payment-hooks", paymentWebHookRouter);
app.use("/api/v1/clodocs/transactions", transactionRouter);
app.use("/api/v1/clodocs/pharmacy", pharmacyRouter);
app.use("/api/v1/clodocs/drugs", drugsRouter);
app.use("/api/v1/clodocs/api_key", ClobotAPIKeyRoute);
app.use("/api/v1/clodocs/admin", adminRouter);

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: corsOrigin,
    methods: ["GET", "POST"],
    credentials: true,
  },
});
app.set("io", io);
initializeAppointmentChat(io);

databaseConnection()
  .then(async () => {
    await Promise.all([
      AppointmentModel.createIndexes(),
      AppointmentChatMessage.createIndexes(),
    ]);
    server.listen(PORT, "0.0.0.0", () => {
      console.log(`Server is live on PORT: ${PORT}`);
    });
  })
  .catch((e) => {
    console.error("Unable to connect to the database:", e.message);
    throw e;
  });

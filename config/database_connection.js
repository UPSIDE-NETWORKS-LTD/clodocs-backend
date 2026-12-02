const mongoose = require("mongoose");

const databaseConnection = async () => {
  const connectionString =
    process.env.LIVE_DATABASE_URL || process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("LIVE_DATABASE_URL or DATABASE_URL must be configured.");
  }

  await mongoose.connect(connectionString);
  console.log("Database Connected Successfully.");
};

module.exports = databaseConnection;

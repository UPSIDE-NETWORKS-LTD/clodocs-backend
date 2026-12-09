const nodemailer = require("nodemailer");
require("dotenv").config();

// Email configuration
const senderEmail = process.env.CLODOCS_TITAN_EMAIL;
const senderPassword = process.env.CLODOCS_TITAN_PASSKEY;

// SMTP (sending) server details
const smtpServer = "smtp.titan.email";
const smtpPort = 587;

const sendEmail = async (to, subject, text) => {
  if (!senderEmail || !senderPassword) {
    throw new Error("Email delivery is not configured.");
  }
  if (typeof to !== "string" || !to.trim()) {
    throw new Error("A recipient email address is required.");
  }

  const transporter = nodemailer.createTransport({
    host: smtpServer,
    port: smtpPort,
    secure: smtpPort === 465,
    auth: {
      user: senderEmail,
      pass: senderPassword,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 20000,
  });
  try {
    const mailOptions = {
      from: senderEmail,
      to: to.trim(),
      subject,
      text,
    };

    const info = await transporter.sendMail(mailOptions);
    console.info(`Email sent successfully (message ${info.messageId}).`);
    return info;
  } finally {
    transporter.close();
  }
};

module.exports = {
  sendEmail,
};

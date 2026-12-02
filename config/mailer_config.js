const nodemailer = require("nodemailer");
const Imap = require("imap");
const { simpleParser } = require("mailparser");
require("dotenv").config();

// Email configuration
const senderEmail = process.env.CLODOCS_TITAN_EMAIL;
const senderPassword = process.env.CLODOCS_TITAN_PASSKEY;

// SMTP (sending) server details
const smtpServer = "smtp.titan.email";
const smtpPort = 587;

// IMAP (receiving) server details
const imapServer = "imap.titan.email";
const imapPort = 993;

const sendEmail = async (to, subject, text) => {
  try {
    const transporter = nodemailer.createTransport({
      host: smtpServer,
      port: smtpPort,
      auth: {
        user: senderEmail,
        pass: senderPassword,
      },
    });

    // Create the email options
    const mailOptions = {
      from: senderEmail,
      to: to,
      subject: subject,
      text: text,
    };

    // Send the email
    const info = await transporter.sendMail(mailOptions);
    console.log("Email sent successfully.");
    console.log("Info object:", info);
    const imap = new Imap({
      user: senderEmail,
      password: senderPassword,
      host: imapServer,
      port: imapPort,
      tls: true,
    });

    imap.once("ready", () => {
      imap.openBox("Sent", true, (err) => {
        if (err) {
          console.error('Error opening "Sent" folder:', err);
          imap.end();
          return;
        }
        const emailMessage = `From: ${senderEmail}\r\nTo: ${to}\r\nSubject: ${subject}\r\n\r\n${text}`;
        imap.append(emailMessage, { mailbox: "Sent" }, (appendErr) => {
          if (appendErr) {
            console.error('Error appending email to "Sent" folder:', appendErr);
          } else {
            console.log('Email appended to "Sent" folder.');
          }
          imap.end();
        });
      });
    });

    imap.once("error", (imapErr) => {
      console.error("IMAP Error:", imapErr);
    });

    imap.connect();
  } catch (error) {
    console.error("Error sending email:", error);
  }
};

module.exports = {
  sendEmail,
};

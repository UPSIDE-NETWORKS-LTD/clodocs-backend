const jwt = require("jsonwebtoken");

const patientAccessTokenValidator = async (req, res, next) => {
  try {
    let token;
    const authHeader = req.headers.Authorization || req.headers.authorization;
    if (authHeader && authHeader.startsWith("Bearer ")) {
      token = authHeader.split(" ")[1];

      jwt.verify(
        token,
        process.env.PATIENT_ACCESS_SECRET_KEY,
        (err, decoded) => {
          if (err) {
            res.status(401).json({
              title: "Unauthorized",
              message: "You are not authorized for this action",
            });
          } else {
            req.patient = decoded.patient;
            next();
          }
        }
      );
    } else {
      res.status(400).json({
        title: "Something Went Wrong",
        message: "Please make sure your authorization header is set correctly",
      });
    }
  } catch (e) {
    res.status(500).json({
      title: "Server Error",
      message: `Server Error: ${e.message}`,
    });
  }
};

module.exports = patientAccessTokenValidator;

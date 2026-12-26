const jwt = require("jsonwebtoken");

const adminAccessTokenValidator = (req, res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Admin login required." });
  }

  try {
    const decoded = jwt.verify(
      header.split(" ")[1],
      process.env.ADMIN_ACCESS_SECRET || "clodocs-admin-development-secret"
    );
    if (!decoded.admin) {
      return res.status(403).json({ message: "Admin access required." });
    }
    req.admin = decoded;
    return next();
  } catch (_error) {
    return res.status(401).json({ message: "Your admin session has expired." });
  }
};

module.exports = adminAccessTokenValidator;

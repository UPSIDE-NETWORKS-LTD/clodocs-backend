const axios = require("axios");

class GoogleIdentityError extends Error {
  constructor(message, statusCode) {
    super(message);
    this.statusCode = statusCode;
  }
}

const verifyGoogleIdToken = async (idToken) => {
  if (!process.env.GOOGLE_CLIENT_ID) {
    throw new GoogleIdentityError(
      "Google sign-in is not configured on this server.",
      503
    );
  }
  if (typeof idToken !== "string" || idToken.length < 20) {
    throw new GoogleIdentityError("A valid Google ID token is required.", 400);
  }

  let claims;
  try {
    const response = await axios.get(
      "https://oauth2.googleapis.com/tokeninfo",
      { params: { id_token: idToken }, timeout: 5000 }
    );
    claims = response.data;
  } catch (error) {
    if (error.response && error.response.status < 500) {
      throw new GoogleIdentityError("The Google ID token is invalid or expired.", 401);
    }
    throw new GoogleIdentityError(
      "Google identity verification is temporarily unavailable.",
      502
    );
  }

  const isEmailVerified =
    claims.email_verified === true || claims.email_verified === "true";
  const allowedClientIDs = process.env.GOOGLE_CLIENT_ID.split(",")
    .map((clientID) => clientID.trim())
    .filter(Boolean);
  if (
    !allowedClientIDs.includes(claims.aud) ||
    !["accounts.google.com", "https://accounts.google.com"].includes(
      claims.iss
    ) ||
    !claims.sub ||
    !claims.email ||
    !isEmailVerified
  ) {
    throw new GoogleIdentityError(
      "The Google account must have a verified email and match this application.",
      401
    );
  }

  return {
    googleId: claims.sub,
    email: claims.email.trim().toLowerCase(),
    firstName: claims.given_name || "",
    lastName: claims.family_name || "",
    profileImage: claims.picture || "",
  };
};

module.exports = { GoogleIdentityError, verifyGoogleIdToken };

const jwt = require("jsonwebtoken");

module.exports = (req, res, next) => {

  try {

    const authHeader = req.headers.authorization;

    if (!authHeader) {
      return res.status(401).json({
        message: "No token provided"
      });
    }

    // Remove "Bearer "
    const token = authHeader.split(" ")[1];

    if (!token) {
      return res.status(401).json({
        message: "Invalid token"
      });
    }

    const decoded = jwt.verify(
      token,
      process.env.JWT_SECRET
    );

    // ✅ VERY IMPORTANT
    if(!decoded.shopId)return res.status(403).json({message:"Vendor account required"});
    req.shopId = decoded.shopId;

    next();

  } catch (err) {

    res.status(401).json({
      message: "Authentication failed"
    });
  }
};
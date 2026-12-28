const session=require("../utils/adminSession");
const {isId}=require("../utils/security");

const Admin =
  require("../models/Admin");

module.exports =
  async (req, res, next) => {

    const authHeader =
      req.headers.authorization;

    if (
      !authHeader ||
      !authHeader.startsWith(
        "Bearer "
      )
    ) {

      return res.status(401).json({
        message:
          "Admin authentication required"
      });

    }

    const token =
      authHeader
        .split(" ")[1];

    if (!token) {

      return res.status(401).json({
        message:
          "No admin token provided"
      });

    }

    try {

      const decoded =
        session.verify(token);

      if (
        !decoded.admin ||
        !isId(decoded.adminId)
      ) {

        return res.status(403).json({
          message:
            "Invalid admin account"
        });

      }

      const admin =
        await Admin.findById(
          decoded.adminId
        ).select(
          "_id name email role isActive sessionVersion mustChangePassword"
        );

      if (!admin) {

        return res.status(401).json({
          message:
            "Admin account no longer exists"
        });

      }

      if (!admin.isActive) {

        return res.status(403).json({
          message:
            "This admin account is disabled"
        });

      }

      if (Number(admin.sessionVersion||0)!==decoded.sessionVersion) return res.status(401).json({message:"Session revoked. Please log in again."});
      // A temporary password may only be used to inspect the account or replace it.
      if(admin.mustChangePassword && !(req.baseUrl==="/api/admin-auth" && ["/me","/change-password","/logout"].includes(req.path)))return res.status(403).json({message:"Change your temporary password first."});
      req.admin = {
        id:
          admin._id.toString(),

        name:
          admin.name,

        email:
          admin.email,

        role:
          admin.role
      };

      next();

    } catch (err) {

      console.log(
        "Admin authentication error:",
        err.message
      );

      return res.status(401).json({
        message:
          "Invalid or expired admin token"
      });

    }

  };
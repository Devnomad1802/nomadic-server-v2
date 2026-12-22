import passport from "passport";

/**
 * isAdmin — authorization middleware for admin-only endpoints.
 * Verifies the JWT (existing passport "jwt" strategy) and confirms
 * the user has role === "Admin". Used to protect analytics (revenue data).
 */
export const isAdmin = (req, res, next) => {
  passport.authenticate("jwt", { session: false }, (err, user) => {
    if (err) {
      return res.status(500).json({ message: "Authentication error" });
    }
    if (!user) {
      return res
        .status(401)
        .json({ message: "Unauthorized — please log in as an admin" });
    }
    if (user.role !== "Admin") {
      return res
        .status(403)
        .json({ message: "Forbidden — admin access required" });
    }
    req.user = user;
    return next();
  })(req, res, next);
};

/**
 * optionalAdmin — soft authentication for routes that are public but expose
 * extra data to admins (e.g. drafts). Verifies the JWT the same way isAdmin
 * does, but NEVER rejects: public callers (no / invalid token, non-admin) are
 * allowed through with req.isAdminUser = false. Admins get req.isAdminUser =
 * true and req.user set. Downstream code decides what to reveal.
 */
export const optionalAdmin = (req, res, next) => {
  passport.authenticate("jwt", { session: false }, (err, user) => {
    if (!err && user && user.role === "Admin") {
      req.user = user;
      req.isAdminUser = true;
    } else {
      req.isAdminUser = false;
    }
    return next();
  })(req, res, next);
};

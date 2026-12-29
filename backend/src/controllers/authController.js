const authModel = require("../models/authModel");

const refuse = (res, status, error, reason) =>
  res.status(status).json({ success: false, data: reason ? { reason } : null, error });

const clean = (value) => (typeof value === "string" ? value.trim() : "");

// The sellers in the sample data. Nobody owns these addresses.
const isSample = (email) => email.endsWith("@example.com");

// Called after every login. Finds the person's BookSwap account, connects one
// from before Firebase, or creates a new one.
async function session(req, res, next) {
  try {
    const { uid, emailVerified, name } = req.identity;
    const email = clean(req.identity.email).toLowerCase();
    if (!email || email.length > 150) return refuse(res, 400, "This login has no usable email address");

    // Another tab may be doing the same thing, so look again after each change.
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const user = await authModel.findByUid(uid);
      if (user) {
        return res.json({ success: true, data: { ...user, email_verified: emailVerified }, error: null });
      }
      if (isSample(email)) return refuse(res, 403, "This address belongs to the sample data. Please use another one.");

      const account = await authModel.findByEmail(email);
      if (!account) {
        const newName = (clean(req.body.name) || clean(name) || email.split("@")[0]).slice(0, 100);
        await authModel.createAccount({ uid, name: newName, email }).catch((err) => {
          if (err.code !== "ER_DUP_ENTRY") throw err;
        });
        continue;
      }

      if (account.email.toLowerCase() !== email) {
        return refuse(res, 409, "This email is too similar to one that's already registered");
      }
      if (account.role === "admin") return refuse(res, 403, "This account can't be used to log in");
      if (account.firebase_uid) {
        // Either another tab just connected it to this login, or it's someone else's.
        if (account.firebase_uid === uid) continue;
        return refuse(res, 409, "This email is already connected to a different login");
      }
      if (!emailVerified) {
        return refuse(res, 403, "Verify your email to get your BookSwap account back", "verify_email");
      }
      await authModel.connectAccount(account.user_id, uid);
    }
    refuse(res, 409, "Couldn't finish logging in. Please try again.");
  } catch (err) {
    next(err);
  }
}

function me(req, res) {
  res.json({ success: true, data: req.user, error: null });
}

module.exports = { session, me };

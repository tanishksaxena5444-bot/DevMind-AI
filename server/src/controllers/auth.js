'use strict';

function me(req, res) {
  return res.json({ success: true, user: { id: req.user.sub, uid: req.user.uid, name: req.user.name, email: req.user.email, emailVerified: req.user.emailVerified } });
}

module.exports = { me };

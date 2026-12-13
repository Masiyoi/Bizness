// Allows super admins and shop staff. Use after `auth`.
module.exports = (req, res, next) => {
  const role = req.user?.role;
  if (role === 'admin' || role === 'staff') return next();
  return res.status(403).json({ msg: 'Access denied' });
};
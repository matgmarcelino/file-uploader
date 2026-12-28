export default function requireAuth(req, res, next) {
  return req.isAuthenticated() ? next() : res.redirect("/log-in");
}

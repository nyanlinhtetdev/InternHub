const router = require("express").Router();
const { protect } = require("../middleware/auth.middleware");
const { authorizeRoles } = require("../middleware/role.middleware");
const controller = require("../controllers/employer.controller");

const listings = require("../controllers/employerInternships.controller");

router.use(protect, authorizeRoles("EMPLOYER"));
router.get("/dashboard", listings.dashboard);
router.get("/profile", controller.getProfile);
router.put("/profile", controller.updateProfile);
router.post("/profile/resubmit", controller.resubmit);

router.post("/internships", listings.create);
router.get("/internships", listings.list);
router.get("/internships/:id", listings.detail);
router.put("/internships/:id", listings.change("edit"));
router.delete("/internships/:id", listings.change("delete"));

for (const action of ["submit", "withdraw", "revise", "close"]) {
  router.patch("/internships/:id/" + action, listings.change(action));
}

module.exports = router;

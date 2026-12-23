const express = require("express");
const prisma = require("../config/prisma");
const { protect } = require("../middleware/auth.middleware");
const { authorizeRoles } = require("../middleware/role.middleware");
const router = express.Router();
const saved = express.Router();
// Keep curated listings visible. Deactivated companies retain their listings privately.
const visibleCompany = {
  OR: [{ employerId: null }, { employer: { is: { verificationStatus: "APPROVED" } } }],
};
const active = (now = new Date()) => ({ status: "APPROVED", deadline: { gt: now } });
const select = { id: true, title: true, companyName: true, location: true, workType: true, noExperienceRequired: true, description: true, requirements: true, sourceUrl: true, applicationLinkOrContact: true, deadline: true, status: true };
function availability(row) {
  const available = row.status === "APPROVED" && row.deadline > new Date();
  const item = { ...row, available };
  if (!available) delete item.applicationLinkOrContact;
  return item;
}
const id = req => /^\d+$/.test(req.params.id) && Number(req.params.id) <= 2147483647 ? Number(req.params.id) : 0;
const safe = fn => async (req,res) => { try { await fn(req,res); } catch (e) { console.error(e.name); res.status(500).json({success:false,message:"Unable to complete request"}); } };
const ok = (res,data) => res.json({success:true,...data});
router.use(protect,authorizeRoles("USER"));
router.get("/", safe(async (req,res) => {
 const {title, location, workType, noExperienceRequired, page = "1"} = req.query;
 if (![title,location,workType,noExperienceRequired,page].every(v => v === undefined || typeof v === "string") || !/^\d+$/.test(page) || +page < 1 || +page > 100000 || (workType && !["REMOTE","ONSITE"].includes(workType)) || (noExperienceRequired && !["true","false"].includes(noExperienceRequired))) return res.status(400).json({success:false,message:"Invalid filters"});
 const where = {...active(), ...visibleCompany, ...(title && {title:{contains:title.trim(),mode:"insensitive"}}), ...(location && {location:{contains:location.trim(),mode:"insensitive"}}), ...(workType && {workType}), ...(noExperienceRequired === "true" && {noExperienceRequired:true})};
 const [items,total] = await prisma.$transaction([prisma.internship.findMany({where,select,orderBy:[{createdAt:"desc"},{id:"desc"}],skip:(+page-1)*9,take:9}),prisma.internship.count({where})]);
 ok(res,{items:items.map(availability),total,page:+page,pageSize:9});
}));
router.get("/:id", safe(async (req,res) => {
 const row = await prisma.internship.findFirst({where:{id:id(req),...visibleCompany,status:{in:["APPROVED","CLOSED"]}},select});
 if (!row) return res.status(404).json({success:false,message:"Internship unavailable"});
 ok(res,{item:availability(row)});
}));
saved.use(protect,authorizeRoles("USER"));
saved.get("/",safe(async(req,res)=>{
 const rows = await prisma.bookmark.findMany({
   where: { userId: req.user.id },
   orderBy: { createdAt: "desc" },
   select: { internship: { select: {
     ...select, employer: { select: { verificationStatus: true } },
   } } },
 });
 const items = rows.map(({ internship: { employer, ...item } }) => {
   if ((employer && employer.verificationStatus !== "APPROVED") ||
       !["APPROVED", "CLOSED"].includes(item.status)) {
     return { id: item.id, title: "Unavailable internship", status: item.status, available: false };
   }
   return availability(item);
 });
 ok(res, { items });
}));
saved.put("/:id",safe(async(req,res)=>{
 const internshipId=id(req), userId=req.user.id;
 const row=await prisma.internship.findFirst({where:{id:internshipId,...active(),...visibleCompany},select:{id:true}});
 if(!row)return res.status(404).json({success:false,message:"Internship unavailable"});
 await prisma.bookmark.upsert({where:{userId_internshipId:{userId,internshipId}},create:{userId,internshipId},update:{}});
 ok(res,{saved:true});
}));
saved.delete("/:id",safe(async(req,res)=>{
 await prisma.bookmark.deleteMany({where:{userId:req.user.id,internshipId:id(req)}});
 ok(res,{saved:false});
}));
module.exports={router,saved,active,availability};


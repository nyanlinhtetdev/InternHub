require("dotenv").config();
const prisma = require("../src/config/prisma");
async function main(){
 const scenarios=[
 ["Web Developer","Yangon","ONSITE",true,"APPROVED",14],
 ["Design Intern","Mandalay","REMOTE",false,"APPROVED",21],
 ["Expired Intern","Yangon","ONSITE",true,"APPROVED",-1],
 ["Closed Intern","Yangon","ONSITE",true,"CLOSED",14],
 ["Pending Intern","Yangon","REMOTE",true,"PENDING",14],
 ["Removed Intern","Yangon","REMOTE",true,"REMOVED",14]
 ];
 for(const [title,location,workType,noExperienceRequired,status,days] of scenarios){
 const data={title,location,workType,noExperienceRequired,status,companyName:"Demo only - InternHub",description:"Fictitious listing for local testing only.",requirements:"Sample requirements",deadline:new Date(Date.now()+days*86400000),sourceUrl:"https://example.com/"};
 const existing=await prisma.internship.findFirst({where:{title,companyName:data.companyName}});
 if(existing)await prisma.internship.update({where:{id:existing.id},data});else await prisma.internship.create({data});
 }
}
main().catch(e=>{console.error(e.message);process.exitCode=1}).finally(()=>prisma.$disconnect());

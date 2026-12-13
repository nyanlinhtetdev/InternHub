CREATE TYPE "InternshipStatus" AS ENUM ('PENDING', 'APPROVED', 'CLOSED', 'REMOVED', 'REJECTED');
CREATE TYPE "WorkType" AS ENUM ('REMOTE', 'ONSITE');
CREATE TABLE "Internship" (
 "id" SERIAL PRIMARY KEY, "title" TEXT NOT NULL, "companyName" TEXT NOT NULL,
 "location" TEXT NOT NULL, "workType" "WorkType" NOT NULL,
 "noExperienceRequired" BOOLEAN NOT NULL DEFAULT false, "description" TEXT NOT NULL,
 "requirements" TEXT NOT NULL, "sourceUrl" TEXT, "deadline" TIMESTAMP(3) NOT NULL,
 "status" "InternshipStatus" NOT NULL DEFAULT 'PENDING',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "Internship_status_deadline_idx" ON "Internship"("status","deadline");
CREATE TABLE "Bookmark" (
 "userId" INTEGER NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "internshipId" INTEGER NOT NULL REFERENCES "Internship"("id") ON DELETE CASCADE ON UPDATE CASCADE,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY ("userId","internshipId")
);

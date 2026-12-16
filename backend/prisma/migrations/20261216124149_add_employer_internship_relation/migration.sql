-- AlterTable
ALTER TABLE "Internship" ADD COLUMN     "employerId" INTEGER;

-- CreateIndex
CREATE INDEX "Internship_employerId_idx" ON "Internship"("employerId");

-- AddForeignKey
ALTER TABLE "Internship" ADD CONSTRAINT "Internship_employerId_fkey" FOREIGN KEY ("employerId") REFERENCES "EmployerProfile"("id") ON DELETE SET NULL ON UPDATE CASCADE;

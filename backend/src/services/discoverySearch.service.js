// Keep search clauses under AND so they cannot replace company visibility rules.
function searchFilters({ title, location, workType }) {
  const clauses = [];
  for (const word of (title || "").trim().split(/\s+/).filter(Boolean)) {
    clauses.push({ OR: ["title", "companyName", "description", "requirements"].map(field => ({
      [field]: { contains: word, mode: "insensitive" },
    })) });
  }
  const city = (location || "").trim();
  if (city) clauses.push(city.toLowerCase() === "remote"
    ? { workType: "REMOTE" }
    : { location: { contains: city, mode: "insensitive" } });
  if (workType) clauses.push({ workType });
  return clauses.length ? { AND: clauses } : {};
}

module.exports = { searchFilters };

const test = require("node:test");
const assert = require("node:assert/strict");
const { searchFilters } = require("../src/services/discoverySearch.service");

// Evaluate only the supported search clauses against representative listing data.
function matches(row, clause) {
  if (clause.AND) return clause.AND.every(value => matches(row, value));
  if (clause.OR) return clause.OR.some(value => matches(row, value));
  return Object.entries(clause).every(([field, value]) => typeof value === "string"
    ? row[field] === value
    : String(row[field] || "").toLowerCase().includes(value.contains.toLowerCase()));
}

test("AI Engineer finds AI/ML Engineer and skills mentioned in the listing", () => {
  const filter = searchFilters({ title: "  AI   Engineer " });
  assert.equal(matches({ title: "AI/ML Engineer Intern" }, filter), true);
  assert.equal(matches({ title: "Software Engineer", requirements: "Experience with AI models" }, filter), true);
  assert.equal(matches({ title: "Graphic Designer", description: "Design marketing graphics" }, filter), false);
  assert.equal(matches({ title: "AI Research Intern" }, filter), false);
});

test("company keywords and city/work filters apply together", () => {
  const filter = searchFilters({ title: "River Engineer", location: "Yangon", workType: "REMOTE" });
  const listing = { title: "Software Engineer", companyName: "River Labs", location: "Yangon", workType: "REMOTE" };
  assert.equal(matches(listing, filter), true);
  assert.equal(matches({ ...listing, location: "Mandalay" }, filter), false);
  assert.equal(matches({ ...listing, workType: "ONSITE" }, filter), false);
});

test("Remote location searches work type; blank search adds no constraints", () => {
  const filter = searchFilters({ location: " Remote " });
  assert.equal(matches({ location: "Yangon", workType: "REMOTE" }, filter), true);
  assert.equal(matches({ location: "Yangon", workType: "ONSITE" }, filter), false);
  assert.deepEqual(searchFilters({ title: "  ", location: " " }), {});
});

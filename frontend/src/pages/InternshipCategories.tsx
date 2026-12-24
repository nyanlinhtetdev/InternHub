import { Link } from "react-router-dom";
import { BarChart3, Code2, GraduationCap, Landmark, Megaphone, PenTool, TrendingUp, Wrench } from "lucide-react";

const categories = [
  { label: "Software Development", keyword: "Developer", group: "Tech", icon: Code2 },
  { label: "Data Analytics", keyword: "Data", group: "Tech", icon: BarChart3 },
  { label: "Marketing", keyword: "Marketing", group: "Business", icon: Megaphone },
  { label: "Finance", keyword: "Finance", group: "Business", icon: Landmark },
  { label: "Business Development", keyword: "Business Development", group: "Business", icon: TrendingUp },
  { label: "Engineering", keyword: "Engineer", group: "Technical", icon: Wrench },
  { label: "Design", keyword: "Design", group: "Creative", icon: PenTool },
  { label: "Education", keyword: "Education", group: "Learning", icon: GraduationCap },
];

export default function InternshipCategories() {
  return <section className="mb-8" aria-labelledby="internship-categories-title">
    <div className="mb-5 text-center">
      <h2 id="internship-categories-title" className="text-2xl font-bold tracking-tight text-slate-900">Choose your category</h2>
      <p className="mt-2 text-sm text-slate-600">Explore opportunities in a field you love.</p>
    </div>
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {categories.map(({ label, keyword: value, group, icon: Icon }) => {
        return <Link key={label} to={"/internships?" + new URLSearchParams({ title: value })} aria-label={"Explore " + label} className="flex min-w-0 flex-col items-center justify-center rounded-xl border border-slate-200 bg-white px-3 py-5 text-center text-slate-900 transition hover:border-cyan-300 hover:bg-cyan-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-600">
          <Icon size={25} strokeWidth={1.6} className="mb-3 text-cyan-700" aria-hidden="true" />
          <span className="text-sm font-bold">{label}</span>
          <span className="mt-1 text-xs text-slate-500">{group}</span>
        </Link>;
      })}
    </div>
  </section>;
}

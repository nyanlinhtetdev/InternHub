function Home() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <nav className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5">
          <h1 className="text-2xl font-bold text-cyan-700">
            InternHub
          </h1>

          <div className="hidden items-center gap-8 md:flex">
            <a href="/" className="font-medium text-cyan-700">Home</a>
            <a href="#" className="text-slate-600 hover:text-cyan-700">Find Internships</a>
            <a href="#" className="text-slate-600 hover:text-cyan-700">About</a>
          </div>

          <div className="flex items-center gap-3">
            <a href="/login" className="font-medium text-slate-700">Login</a>
            <a href="/register" className="rounded-lg bg-cyan-700 px-5 py-2.5 font-semibold text-white hover:bg-cyan-700">
              Sign Up
            </a>
          </div>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-7xl px-6 py-24 text-center">
          <span className="inline-block rounded-full bg-cyan-100 px-4 py-2 text-sm font-semibold text-cyan-700">
            Find Your Future
          </span>

          <h2 className="mx-auto mt-6 max-w-3xl text-4xl font-bold leading-tight md:text-6xl">
            Discover Your First
            <span className="text-cyan-700"> Internship </span>
            with InterHub
          </h2>

          <p className="mx-auto mt-6 max-w-2xl text-lg text-slate-500">
            Explore internship opportunities, develop your skills
            and take the first step toward your career.
          </p>

          <div className="mx-auto mt-10 flex max-w-2xl flex-col gap-3 rounded-xl bg-white p-3 shadow-lg shadow-slate-200/60 sm:flex-row">
            <input
              type="text"
              placeholder="Search internship opportunities..."
              className="min-w-0 flex-1 rounded-lg px-4 py-3 outline-none"
            />

            <button className="rounded-lg bg-cyan-700 px-8 py-3 font-semibold text-white hover:bg-cyan-700">
              Search
            </button>
          </div>
        </section>
      </main>
    </div>
  );
}

export default Home;
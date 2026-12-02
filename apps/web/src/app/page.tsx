import type { ReactNode } from "react";

type IconName =
  | "overview"
  | "notebook"
  | "habits"
  | "knowledge"
  | "projects"
  | "finance"
  | "sparkles"
  | "settings"
  | "search"
  | "arrow"
  | "check"
  | "clock";

function Icon({
  name,
  className = "size-5",
}: {
  name: IconName;
  className?: string;
}) {
  const paths: Record<IconName, ReactNode> = {
    overview: <><rect x="3" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="3" width="7" height="7" rx="1.5" /><rect x="14" y="14" width="7" height="7" rx="1.5" /><rect x="3" y="14" width="7" height="7" rx="1.5" /></>,
    notebook: <><path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H20v17H6.5A1.5 1.5 0 0 1 5 18.5z" /><path d="M5 6H3m2 4H3m2 4H3m2 4H3m6-11h7m-7 4h7" /></>,
    habits: <><path d="M8 5H5.5A1.5 1.5 0 0 0 4 6.5v13A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V6.5A1.5 1.5 0 0 0 18.5 5H16" /><path d="M8 3h8v4H8zM8 13l2.5 2.5L16 10" /></>,
    knowledge: <><path d="M12 7v14m0-14C9.8 5.3 7 4.5 4 5v13c3-.5 5.8.3 8 2m0-13c2.2-1.7 5-2.5 8-2v13c-3-.5-5.8.3-8 2" /></>,
    projects: <><path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h5l2 2h8A1.5 1.5 0 0 1 21 9.5v9a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18.5z" /><path d="M3.5 10h17" /></>,
    finance: <><path d="M4 6.5A2.5 2.5 0 0 1 6.5 4H20v16H6.5A2.5 2.5 0 0 1 4 17.5z" /><path d="M4 8h16m-5 5h5m-5 3h3" /><circle cx="7.5" cy="15" r=".5" /></>,
    sparkles: <><path d="m12 3 1.9 5.8L20 11l-6.1 2.2L12 19l-1.9-5.8L4 11l6.1-2.2zM19 15l1 2.5 2.5 1-2.5 1L19 22l-1-2.5-2.5-1 2.5-1z" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="m19.4 15 .1.1 1.4 1.1-1.4 2.4-1.7-.7a7.8 7.8 0 0 1-1.7 1l-.3 1.8h-2.8l-.3-1.8a7.8 7.8 0 0 1-1.7-1l-1.7.7-1.4-2.4 1.4-1.1a7 7 0 0 1 0-2l-1.4-1.1 1.4-2.4 1.7.7a7.8 7.8 0 0 1 1.7-1l.3-1.8h2.8l.3 1.8a7.8 7.8 0 0 1 1.7 1l1.7-.7 1.4 2.4-1.4 1.1a7 7 0 0 1 0 2Z" /></>,
    search: <><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></>,
    arrow: <><path d="M5 12h14m-6-6 6 6-6 6" /></>,
    check: <path d="m5 12 4 4L19 6" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
  };

  return (
    <svg
      aria-hidden="true"
      className={className}
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.6"
      viewBox="0 0 24 24"
    >
      {paths[name]}
    </svg>
  );
}

const navigation = [
  { label: "Overview", icon: "overview", href: "#overview" },
  { label: "Notebook", icon: "notebook", href: "/notebook" },
  { label: "Mathematics", icon: "knowledge", href: "/mathematics" },
  { label: "Habits", icon: "habits", href: "/habits" },
  { label: "Knowledge", icon: "knowledge", href: "/knowledge" },
  { label: "Projects", icon: "projects", href: "/projects" },
  { label: "Finance", icon: "finance", href: "/finance" },
  { label: "AI Improver", icon: "sparkles", href: "/improver" },
  { label: "Settings", icon: "settings", href: "#settings" },
] as const satisfies readonly {
  label: string;
  icon: IconName;
  href: string;
}[];

const tasks = [
  { title: "Review the week and reset priorities", time: "9:00 AM", done: true },
  { title: "Send project proposal to Maya", time: "11:30 AM", done: false },
  { title: "Read 20 pages", time: "8:00 PM", done: false },
];

const activity = [
  { title: "Captured a note", detail: "Ideas for a slower morning", time: "10 min ago", icon: "notebook" },
  { title: "Habit completed", detail: "Morning pages", time: "1 hour ago", icon: "habits" },
  { title: "Project updated", detail: "Studio refresh", time: "Yesterday", icon: "projects" },
] as const;

const quickAccess = [
  { title: "Notebook", detail: "Thoughts, gathered.", icon: "notebook", href: "/notebook", id: "notebook", count: "12 notes" },
  { title: "Mathematics", detail: "Study, derive, and understand.", icon: "knowledge", href: "/mathematics", id: "mathematics", count: "Open workspace" },
  { title: "Knowledge", detail: "Ideas worth keeping.", icon: "knowledge", href: "/knowledge", id: "knowledge", count: "Open workspace" },
  { title: "Projects", detail: "Make room for progress.", icon: "projects", href: "/projects", id: "projects", count: "Open workspace" },
  { title: "Finance", detail: "A clearer view of your money.", icon: "finance", href: "/finance", id: "finance", count: "Open workspace" },
  { title: "AI Improver", detail: "Make your systems work better.", icon: "sparkles", href: "/improver", id: "ai-improver", count: "Open workspace" },
  { title: "Settings", detail: "Make this space your own.", icon: "settings", href: "#settings", id: "settings", count: "Preferences" },
] as const satisfies readonly {
  title: string;
  detail: string;
  icon: IconName;
  href: string;
  id: string;
  count: string;
}[];

export default function Home() {
  return (
    <div className="min-h-screen bg-[#17191D] text-[#EAE5DB]">
      <aside className="fixed inset-y-0 left-0 z-10 hidden w-[252px] flex-col border-r border-white/[0.055] bg-[#1C1E22] px-5 py-7 lg:flex">
        <a href="#overview" className="mb-12 flex items-center gap-3 px-2">
          <span className="flex size-9 items-center justify-center rounded-full border border-[#B89B70]/50 text-[#B89B70]">
            <span className="font-serif text-xl leading-none">a</span>
          </span>
          <span>
            <span className="block text-[15px] font-medium tracking-[0.12em]">AFTER HOURS</span>
            <span className="mt-0.5 block text-[9px] uppercase tracking-[0.28em] text-[#777A7E]">A life, considered</span>
          </span>
        </a>

        <p className="mb-3 px-3 text-[10px] font-medium uppercase tracking-[0.2em] text-[#707277]">Workspace</p>
        <nav aria-label="Main navigation" className="flex flex-col gap-1">
          {navigation.slice(0, 8).map((item, index) => (
            <a
              key={item.label}
              href={item.href}
              aria-current={index === 0 ? "page" : undefined}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] transition-colors ${
                index === 0
                  ? "bg-[#B89B70]/[0.11] text-[#D4B991]"
                  : "text-[#A0A1A3] hover:bg-white/[0.035] hover:text-[#EAE5DB]"
              }`}
            >
              <Icon name={item.icon} className="size-[17px]" />
              {item.label}
              {index === 0 && <span className="ml-auto size-1.5 rounded-full bg-[#B89B70]" />}
            </a>
          ))}
        </nav>

        <div className="mt-auto">
          <a
            href="#settings"
            className="mb-5 flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] text-[#A0A1A3] transition-colors hover:bg-white/[0.035] hover:text-[#EAE5DB]"
          >
            <Icon name="settings" className="size-[17px]" />
            Settings
          </a>
          <div className="flex items-center gap-3 border-t border-white/[0.07] px-2 pt-5">
            <span className="flex size-9 items-center justify-center rounded-full bg-[#34312C] font-serif text-sm text-[#D3B991]">A</span>
            <span className="min-w-0">
              <span className="block truncate text-xs text-[#EAE5DB]">Alex Morgan</span>
              <span className="mt-1 block text-[10px] text-[#777A7E]">Personal space</span>
            </span>
            <span className="ml-auto text-[#777A7E]" aria-hidden="true">···</span>
          </div>
        </div>
      </aside>

      <main id="overview" className="min-h-screen lg:ml-[252px]">
        <div className="mx-auto max-w-[1480px] px-5 pb-12 sm:px-8 lg:px-12">
          <header className="flex min-h-[86px] flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] py-4">
            <div className="flex items-center gap-3 lg:gap-0">
              <span className="flex size-8 items-center justify-center rounded-full border border-[#B89B70]/50 font-serif text-lg text-[#B89B70] lg:hidden">a</span>
              <div>
                <h1 className="text-sm font-medium tracking-wide text-[#EAE5DB]">Overview</h1>
                <p className="mt-1 text-[11px] text-[#777A7E]">Friday, November 27, 2026</p>
              </div>
            </div>
            <div className="flex w-full items-center gap-3 sm:w-auto">
              <label className="relative min-w-0 flex-1 sm:w-[220px] sm:flex-none">
                <span className="sr-only">Search your space</span>
                <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[#777A7E]" />
                <input
                  type="search"
                  placeholder="Search your space"
                  className="h-10 w-full rounded-lg border border-white/[0.08] bg-[#202226] pl-9 pr-3 text-xs text-[#EAE5DB] outline-none placeholder:text-[#777A7E] focus:border-[#B89B70]/50"
                />
              </label>
              <span
              aria-label="Alex Morgan profile"
              className="flex size-10 shrink-0 items-center justify-center rounded-full border border-[#B89B70]/25 bg-[#34312C] font-serif text-sm text-[#D3B991] lg:hidden"
              >
                A
              </span>
              <span className="hidden size-9 items-center justify-center rounded-full border border-white/[0.08] bg-[#25282D] text-xs text-[#C9C4B9] lg:flex">AM</span>
            </div>
          </header>

          <nav aria-label="Mobile navigation" className="grid grid-cols-4 gap-1 border-b border-white/[0.07] py-3 lg:hidden">
            {navigation.map((item, index) => (
              <a
                key={item.label}
                href={item.href}
                aria-current={index === 0 ? "page" : undefined}
                className={`flex min-w-0 flex-col items-center gap-1.5 rounded-lg px-1 py-2 text-[10px] ${
                  index === 0 ? "text-[#D4B991]" : "text-[#898B8E]"
                }`}
              >
                <Icon name={item.icon} className="size-[17px]" />
                <span className="truncate">{item.label}</span>
              </a>
            ))}
          </nav>

          <section aria-labelledby="welcome-heading" className="flex flex-col justify-between gap-8 pb-8 pt-9 sm:flex-row sm:items-end sm:pt-12">
            <div>
              <p className="mb-3 text-[10px] font-medium uppercase tracking-[0.24em] text-[#B89B70]">Friday, November 27</p>
              <h2 id="welcome-heading" className="font-serif text-[34px] font-normal leading-tight tracking-[-0.035em] sm:text-[42px]">
                Good afternoon, Alex<span className="text-[#B89B70]">.</span>
              </h2>
              <p className="mt-3 max-w-lg text-sm leading-6 text-[#929397]">A little progress, made with intention, is still progress.</p>
            </div>
            <div className="flex items-center gap-4 sm:mb-1">
              <div className="flex size-11 items-center justify-center rounded-full border border-[#B89B70]/25 bg-[#B89B70]/[0.08] text-sm font-medium text-[#D2B58B]">3/5</div>
              <div>
                <p className="text-xs text-[#EAE5DB]">You&apos;re finding your rhythm</p>
                <p className="mt-1 text-[11px] text-[#777A7E]">3 of 5 daily intentions complete</p>
              </div>
            </div>
          </section>

          <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
            <section aria-labelledby="daily-progress-heading" className="rounded-xl border border-white/[0.055] bg-[#222428] p-5 sm:p-6 xl:col-span-7">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#85868A]">Your day, at a glance</p>
                  <h3 id="daily-progress-heading" className="mt-2 font-serif text-xl font-normal">Daily progress</h3>
                </div>
                <a href="#today" aria-label="Go to today's tasks" className="flex size-8 items-center justify-center rounded-full text-[#85868A] transition-colors hover:bg-white/[0.05] hover:text-[#EAE5DB]">
                  <Icon name="arrow" className="size-4" />
                </a>
              </div>
              <div className="mt-7 flex flex-col gap-7 sm:flex-row sm:items-center sm:gap-10">
                <div className="relative mx-auto flex size-[132px] shrink-0 items-center justify-center sm:mx-0">
                  <svg viewBox="0 0 120 120" className="absolute inset-0 size-full -rotate-90" aria-hidden="true">
                    <circle cx="60" cy="60" r="52" fill="none" stroke="#37383B" strokeWidth="5" />
                    <circle cx="60" cy="60" r="52" fill="none" stroke="#B89B70" strokeWidth="5" strokeDasharray="235 327" strokeLinecap="round" />
                  </svg>
                  <div className="text-center">
                    <span className="font-serif text-[32px] leading-none">72</span>
                    <span className="mt-1 block text-[10px] uppercase tracking-[0.12em] text-[#8D8E91]">percent</span>
                  </div>
                </div>
                <div className="grid flex-1 grid-cols-2 gap-x-6 gap-y-5">
                  <div>
                    <p className="text-[11px] text-[#85868A]">Intentions</p>
                    <p className="mt-1.5 text-sm text-[#EAE5DB]">3 <span className="text-[#777A7E]">of 5</span></p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#85868A]">Habits</p>
                    <p className="mt-1.5 text-sm text-[#EAE5DB]">4 <span className="text-[#777A7E]">of 6</span></p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#85868A]">Tasks finished</p>
                    <p className="mt-1.5 text-sm text-[#EAE5DB]">1 <span className="text-[#777A7E]">of 3</span></p>
                  </div>
                  <div>
                    <p className="text-[11px] text-[#85868A]">Day ends in</p>
                    <p className="mt-1.5 text-sm text-[#EAE5DB]">5h 24m</p>
                  </div>
                  <p className="col-span-2 border-t border-white/[0.06] pt-3 text-[11px] leading-5 text-[#85868A]">You&apos;ve made space for what matters today.</p>
                </div>
              </div>
            </section>

            <section id="habits" aria-labelledby="habits-heading" className="rounded-xl border border-white/[0.055] bg-[#222428] p-5 sm:p-6 xl:col-span-5">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#85868A]">Steady, not hurried</p>
                  <h3 id="habits-heading" className="mt-2 font-serif text-xl font-normal">Your habits</h3>
                </div>
                <span className="rounded-full border border-[#B89B70]/20 px-2.5 py-1 text-[10px] text-[#C9AC82]">4 of 6</span>
              </div>
              <div className="mt-7 space-y-[18px]">
                {[
                  { name: "Morning pages", time: "Morning", done: true },
                  { name: "Move your body", time: "Anytime", done: true },
                  { name: "A moment outside", time: "Afternoon", done: true },
                  { name: "Read for 20 minutes", time: "Evening", done: false },
                ].map((habit) => (
                  <div key={habit.name} className="flex items-center gap-3">
                    <span className={`flex size-[18px] shrink-0 items-center justify-center rounded-full border ${habit.done ? "border-[#B89B70] bg-[#B89B70] text-[#1C1E22]" : "border-[#505155] text-transparent"}`}>
                      {habit.done && <Icon name="check" className="size-3" />}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block truncate text-xs ${habit.done ? "text-[#B5B1A8]" : "text-[#EAE5DB]"}`}>{habit.name}</span>
                    </span>
                    <span className="text-[10px] text-[#777A7E]">{habit.time}</span>
                  </div>
                ))}
              </div>
              <div className="mt-6 border-t border-white/[0.06] pt-4">
                <div className="h-1 overflow-hidden rounded-full bg-[#3A3B3E]">
                  <div className="h-full w-2/3 rounded-full bg-[#B89B70]" />
                </div>
                <p className="mt-2.5 text-[10px] text-[#85868A]">A gentle consistency is its own kind of momentum.</p>
              </div>
            </section>

            <section id="today" aria-labelledby="tasks-heading" className="rounded-xl border border-white/[0.055] bg-[#222428] p-5 sm:p-6 xl:col-span-7">
              <div className="flex items-start justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#85868A]">Friday, November 27</p>
                  <h3 id="tasks-heading" className="mt-2 font-serif text-xl font-normal">Today&apos;s tasks</h3>
                </div>
                <span className="text-[11px] text-[#85868A]">1 completed</span>
              </div>
              <ul className="mt-5 divide-y divide-white/[0.055]">
                {tasks.map((task) => (
                  <li key={task.title} className="flex items-center gap-3 py-4 first:pt-1">
                    <span className={`flex size-[18px] shrink-0 items-center justify-center rounded-md border ${task.done ? "border-[#B89B70] bg-[#B89B70] text-[#1C1E22]" : "border-[#505155] text-transparent"}`}>
                      {task.done && <Icon name="check" className="size-3" />}
                    </span>
                    <span className={`min-w-0 flex-1 text-xs ${task.done ? "text-[#7D7E81] line-through" : "text-[#D8D4CB]"}`}>{task.title}</span>
                    <span className="flex shrink-0 items-center gap-1.5 text-[10px] text-[#777A7E]">
                      <Icon name="clock" className="size-3.5" />
                      {task.time}
                    </span>
                  </li>
                ))}
              </ul>
              <a href="#quick-access" className="mt-2 inline-flex items-center gap-2 text-[11px] text-[#B89B70] transition-colors hover:text-[#D2B58B]">
                See your day <Icon name="arrow" className="size-3.5" />
              </a>
            </section>

            <section aria-labelledby="activity-heading" className="rounded-xl border border-white/[0.055] bg-[#222428] p-5 sm:p-6 xl:col-span-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#85868A]">Small moments add up</p>
                  <h3 id="activity-heading" className="mt-2 font-serif text-xl font-normal">Recent activity</h3>
                </div>
                <span className="text-[10px] text-[#777A7E]">Today</span>
              </div>
              <ul className="mt-5 space-y-5">
                {activity.map((item) => (
                  <li key={item.title} className="flex items-center gap-3">
                    <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[#2D2E31] text-[#B89B70]">
                      <Icon name={item.icon} className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-[#D8D4CB]">{item.title}</span>
                      <span className="mt-1 block truncate text-[10px] text-[#85868A]">{item.detail}</span>
                    </span>
                    <span className="shrink-0 text-[10px] text-[#777A7E]">{item.time}</span>
                  </li>
                ))}
              </ul>
            </section>

            <section id="quick-access" aria-labelledby="quick-access-heading" className="pt-3 xl:col-span-12">
              <div className="mb-4 flex items-end justify-between">
                <div>
                  <p className="text-[10px] uppercase tracking-[0.18em] text-[#85868A]">Everything in its place</p>
                  <h3 id="quick-access-heading" className="mt-2 font-serif text-xl font-normal">Your space</h3>
                </div>
                <a href="#overview" className="hidden items-center gap-2 text-[11px] text-[#A7A39A] transition-colors hover:text-[#EAE5DB] sm:inline-flex">
                  Back to top <Icon name="arrow" className="size-3.5 -rotate-90" />
                </a>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {quickAccess.map((item) => (
                  <a
                    key={item.title}
                    id={item.id}
                    href={item.href}
                    className="group flex min-h-[112px] items-center gap-4 rounded-xl border border-white/[0.055] bg-[#202226] p-4 transition-colors hover:border-[#B89B70]/25 hover:bg-[#24262A]"
                  >
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[#2B2C2F] text-[#B89B70] transition-colors group-hover:bg-[#B89B70]/[0.12]">
                      <Icon name={item.icon} className="size-[18px]" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-2 text-sm text-[#E0DCD3]">
                        {item.title}
                        <Icon name="arrow" className="size-3.5 text-[#777A7E] opacity-0 transition-all group-hover:translate-x-0.5 group-hover:opacity-100" />
                      </span>
                      <span className="mt-1.5 block truncate text-[10px] text-[#85868A]">{item.detail}</span>
                    </span>
                    <span className="shrink-0 text-[9px] text-[#777A7E]">{item.count}</span>
                  </a>
                ))}
              </div>
            </section>
          </div>

          <footer className="mt-10 flex flex-col gap-2 border-t border-white/[0.06] pt-5 text-[10px] text-[#686A6E] sm:flex-row sm:items-center sm:justify-between">
            <span>Make room for the life you mean to live.</span>
            <span>AFTER HOURS <span className="px-1 text-[#B89B70]">·</span> YOUR PERSONAL SPACE</span>
          </footer>
        </div>
      </main>
    </div>
  );
}

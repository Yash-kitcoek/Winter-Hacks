import { useEffect, useRef, useState, ReactNode } from 'react';
import { useNavigate, Link } from 'react-router-dom';
import { useAuth } from '../../lib/auth';
import { DEMO_MODE, DEMO_USERS } from '../../lib/demo';
import { Icon, IconName } from '../../components/Icon';

const REPO_URL = 'https://github.com/Yash-kitcoek/Winter-Hacks';

const FEATURES: { icon: IconName; title: string; text: string; tone: string }[] = [
  { icon: 'scale', title: 'Fair allocation', text: 'Ranks requests on cold risk, waiting time, vulnerability, urgency and unmet gap, side by side with a greedy baseline.', tone: 'from-blue-500 to-cyan-400' },
  { icon: 'shield', title: 'No double-booking', text: 'Claims are DynamoDB transactions. Two volunteers, one bundle: exactly one wins, the other sees what is left.', tone: 'from-violet-500 to-fuchsia-400' },
  { icon: 'snowflake', title: 'Live cold-risk', text: '72-hour Open-Meteo forecasts become a 0–100 exposure score per shelter, refreshed every 30 minutes.', tone: 'from-sky-500 to-indigo-400' },
  { icon: 'route', title: 'Needs change mid-route', text: 'Shelters update needs any time. Volunteers on the road reroute surplus or return it to stock.', tone: 'from-emerald-500 to-teal-400' },
  { icon: 'check', title: 'Verified handover', text: 'A delivery closes only on the shelter’s 6-digit code, then issues a signed digital receipt.', tone: 'from-amber-500 to-orange-400' },
  { icon: 'flask', title: 'What-if simulator', text: 'Test a cold snap, a closed centre or a volunteer shortage without touching live data.', tone: 'from-rose-500 to-pink-400' },
];

const STEPS = [
  { title: 'Record the stock', text: 'Donation centres log blankets, jackets and sweaters with a location. Every unit is tracked as available, reserved or delivered.' },
  { title: 'Shelters post needs', text: 'Each request carries urgency, people affected and how many are vulnerable, so the most exposed shelters stand out.' },
  { title: 'Rank fairly', text: 'WinterAid blends live cold-risk with waiting time and unmet need, and shows how it compares with first-come-first-served.' },
  { title: 'Claim without clashes', text: 'Volunteers claim a pickup. If two claim the same bundle at once, one wins and the other is told exactly what is still free.' },
  { title: 'Verify the handover', text: 'At the shelter, the volunteer enters the shelter’s code. The delivery closes with a signed receipt and an audit trail.' },
];

const ROLES: { role: string; icon: IconName; title: string; text: string }[] = [
  { role: 'COORDINATOR', icon: 'home', title: 'Coordinators', text: 'Watch cold-risk, compare allocations and run what-if drills.' },
  { role: 'DONATION_CENTRE', icon: 'box', title: 'Donation centres', text: 'Log donated stock and see which shelters it should reach.' },
  { role: 'SHELTER', icon: 'clipboard', title: 'Shelters', text: 'Post needs, change them as nights get colder, hand over the code.' },
  { role: 'VOLUNTEER', icon: 'truck', title: 'Volunteers', text: 'Claim pickups, move through stages and verify on arrival.' },
];

const FAQ = [
  { q: 'What happens if two volunteers claim the same blankets?', a: 'Both claims go to DynamoDB as transactions with conditional checks on stock. Exactly one succeeds; the other gets a conflict that says how many units can still be claimed. Stock never goes negative.' },
  { q: 'What if a shelter’s need changes after a claim?', a: 'The shelter can raise or lower its need at any time. If a volunteer is already carrying more than is now needed, they can reroute the surplus to another open request or return it to stock.' },
  { q: 'How do you prove a delivery happened?', a: 'Each delivery has a 6-digit handover code only the shelter can see. The volunteer enters it on arrival; five wrong tries locks the delivery. Success creates an HMAC-signed receipt and an append-only audit record.' },
  { q: 'Is ColdWave an official weather warning?', a: 'No. It is an operational indicator built from Open-Meteo forecasts to help prioritise logistics. It is not an official warning or a medical assessment.' },
  { q: 'Where does AWS fit?', a: 'The backend is one AWS SAM template: Cognito for sign-in and roles, API Gateway with JWT auth, a Node.js Lambda, seven DynamoDB tables, EventBridge Scheduler for forecast refresh and SNS for alerts. The frontend is hosted on Amplify.' },
];

const AWS = ['AWS SAM', 'Lambda', 'API Gateway', 'DynamoDB', 'Cognito', 'EventBridge', 'SNS', 'Amplify'];

// Adds .is-visible to [data-reveal] elements as they scroll into view.
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current;
    if (!root || !('IntersectionObserver' in window)) return;
    root.classList.add('reveal-ready');
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && (e.target.classList.add('is-visible'), io.unobserve(e.target))),
      { threshold: 0.15 }
    );
    root.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);
  return ref;
}

function useScrollProgress() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setP(max > 0 ? window.scrollY / max : 0);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);
  return p;
}

function SectionHeading({ eyebrow, children, sub }: { eyebrow: string; children: ReactNode; sub?: string }) {
  return (
    <div data-reveal className="mx-auto max-w-3xl text-center">
      <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">{eyebrow}</p>
      <h2 className="mt-3 text-4xl font-extrabold leading-[1.1] text-slate-900 sm:text-5xl">{children}</h2>
      {sub && <p className="mt-4 text-lg text-slate-500">{sub}</p>}
    </div>
  );
}

function Toast({ icon, tone, title, sub, className }: { icon: IconName; tone: string; title: string; sub: string; className: string }) {
  return (
    <div className={`glass absolute flex items-center gap-3 rounded-2xl px-4 py-3 ${className}`}>
      <span className={`inline-flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br text-white ${tone}`}><Icon name={icon} className="h-4 w-4" /></span>
      <span className="leading-tight">
        <span className="block text-sm font-bold text-slate-900">{title}</span>
        <span className="block text-xs text-slate-500">{sub}</span>
      </span>
    </div>
  );
}

function Phone({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div className={`relative w-[270px] rounded-[2.6rem] border-[10px] border-slate-900 bg-slate-50 shadow-2xl shadow-blue-900/20 ${className}`}>
      <div className="absolute left-1/2 top-2 h-5 w-24 -translate-x-1/2 rounded-full bg-slate-900" />
      <div className="flex h-[520px] flex-col overflow-hidden rounded-[2rem] px-4 pb-4 pt-10">{children}</div>
    </div>
  );
}

const URG: Record<string, string> = { CRITICAL: 'bg-rose-100 text-rose-600', HIGH: 'bg-orange-100 text-orange-600', NORMAL: 'bg-sky-100 text-sky-600' };

function Row({ name, sub, urg, pct }: { name: string; sub: string; urg: string; pct: number }) {
  return (
    <div className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-100">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-[13px] font-bold text-slate-900">{name}</p>
          <p className="text-[11px] text-slate-400">{sub}</p>
        </div>
        <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${URG[urg]}`}>{urg}</span>
      </div>
      <div className="mt-2.5 h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-gradient-to-r from-blue-600 to-cyan-400" style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

// Illustrative phone screens for each "how it works" step.
function StepScreen({ step }: { step: number }) {
  const header = (title: string, tag: string) => (
    <div className="mb-3 flex items-center justify-between">
      <p className="font-display text-lg font-bold text-slate-900">{title}</p>
      <span className="text-[11px] font-semibold text-blue-600">{tag}</span>
    </div>
  );
  const cta = (label: string) => <div className="btn-gradient mt-auto rounded-2xl py-3 text-center text-sm font-bold">{label}</div>;
  switch (step) {
    case 0:
      return (<>
        {header('Inventory', 'Delhi Central')}
        <div className="space-y-2.5">
          {[['Blankets', 150, 100], ['Jackets', 80, 100], ['Sweaters', 60, 100]].map(([n, q, p]) => (
            <div key={n} className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-100">
              <div className="flex justify-between text-[13px] font-bold text-slate-900"><span>{n}</span><span className="text-emerald-600">{q} free</span></div>
              <div className="mt-2 h-1.5 rounded-full bg-sky-500" style={{ width: `${p}%` }} />
            </div>
          ))}
        </div>
        {cta('Add donation')}
      </>);
    case 1:
      return (<>
        {header('New request', 'Shelter')}
        <div className="space-y-2.5 text-[13px]">
          {[['Item', 'Blankets'], ['Quantity', '120'], ['People', '140 · 35 vulnerable'], ['Urgency', 'Critical']].map(([k, v]) => (
            <div key={k} className="flex justify-between rounded-xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-slate-100"><span className="text-slate-400">{k}</span><span className="font-bold text-slate-900">{v}</span></div>
          ))}
        </div>
        {cta('Post request')}
      </>);
    case 2:
      return (<>
        {header('Ranked matches', '150 blankets')}
        <div className="space-y-2.5">
          <Row name="Old Delhi Night Shelter" sub="score 0.87 · 6°C tonight" urg="CRITICAL" pct={64} />
          <Row name="Kashmere Gate Shelter" sub="score 0.74 · waited 18h" urg="HIGH" pct={48} />
          <Row name="Anand Vihar Terminal" sub="score 0.62" urg="NORMAL" pct={30} />
        </div>
        <p className="mt-3 rounded-xl bg-blue-50 px-3 py-2 text-[11px] font-semibold text-blue-700">4 shelters reached vs 2 with greedy</p>
        {cta('Review & claim')}
      </>);
    case 3:
      return (<>
        {header('Claim', 'Volunteer')}
        <div className="rounded-2xl bg-white p-4 text-center shadow-sm ring-1 ring-slate-100">
          <span className="mx-auto inline-flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-600"><Icon name="check" /></span>
          <p className="mt-2 text-sm font-bold text-slate-900">77 blankets reserved</p>
          <p className="text-[11px] text-slate-400">for Old Delhi Night Shelter</p>
        </div>
        <div className="mt-3 rounded-2xl bg-rose-50 p-3 text-[11px] text-rose-700 ring-1 ring-rose-100">
          <p className="font-bold">Second claim rejected</p>
          <p>Only 73 units still free. Try a smaller claim.</p>
        </div>
        {cta('Start pickup')}
      </>);
    default:
      return (<>
        {header('Handover', 'In transit')}
        <p className="text-[11px] text-slate-400">Enter the shelter’s code</p>
        <div className="mt-2 grid grid-cols-6 gap-1.5">
          {'730214'.split('').map((d, i) => <span key={i} className="rounded-lg bg-white py-2.5 text-center font-mono text-lg font-bold text-slate-900 shadow-sm ring-1 ring-slate-200">{d}</span>)}
        </div>
        <div className="mt-4 rounded-2xl bg-emerald-50 p-3 ring-1 ring-emerald-100">
          <p className="text-sm font-bold text-emerald-700">Delivered · verified</p>
          <p className="mt-0.5 font-mono text-[10px] text-emerald-600">receipt sig 1b9715ee…</p>
        </div>
        {cta('View receipt')}
      </>);
  }
}

export default function Landing() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const root = useReveal();
  const progress = useScrollProgress();
  const [step, setStep] = useState(0);
  const stepRefs = useRef<(HTMLLIElement | null)[]>([]);

  // Active step follows whichever step sits in the middle of the screen.
  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => e.isIntersecting && setStep(Number((e.target as HTMLElement).dataset.step))),
      { rootMargin: '-45% 0px -45% 0px' }
    );
    stepRefs.current.forEach((el) => el && io.observe(el));
    return () => io.disconnect();
  }, []);

  // Demo mode: a role card signs straight in as that role's seeded user; otherwise go to sign-in.
  async function openAs(role: string) {
    const demoUser = DEMO_MODE ? DEMO_USERS.find((u) => u.role === role) : undefined;
    if (demoUser) {
      await login(demoUser.sub, '');
      navigate('/dashboard');
    } else {
      navigate('/login');
    }
  }

  const primary = user ? { to: '/dashboard', label: 'Open dashboard' } : { to: '/login', label: 'Choose an account' };

  return (
    <div ref={root} className="bg-frost min-h-screen overflow-x-clip text-slate-900">
      {/* Floating glass nav */}
      <header className="fixed inset-x-0 top-3 z-40 px-3 sm:px-6">
        <div className="glass relative mx-auto flex h-16 max-w-7xl items-center justify-between overflow-hidden rounded-2xl px-4 sm:px-5">
          <Link to="/" className="flex items-center gap-3">
            <span className="btn-gradient inline-flex h-10 w-10 items-center justify-center rounded-xl"><Icon name="snowflake" /></span>
            <span className="leading-tight">
              <span className="block font-display text-lg font-bold text-gradient">WinterAid</span>
              <span className="hidden text-[11px] font-medium text-slate-500 sm:block">Winter relief, delivered fairly</span>
            </span>
          </Link>
          <nav aria-label="Sections" className="hidden items-center gap-8 text-sm font-semibold text-slate-600 md:flex">
            <a href="#features" className="hover:text-blue-600">Features</a>
            <a href="#how" className="hover:text-blue-600">How it works</a>
            <a href="#roles" className="hover:text-blue-600">For everyone</a>
            <a href="#faq" className="hover:text-blue-600">FAQ</a>
          </nav>
          <Link to={primary.to} className="btn-gradient inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold">
            {user ? 'Dashboard' : 'Get started'} <Icon name="arrow" className="h-4 w-4" />
          </Link>
          <div className="absolute bottom-0 left-0 h-[3px] bg-gradient-to-r from-blue-600 to-cyan-400 transition-[width] duration-150" style={{ width: `${progress * 100}%` }} />
        </div>
      </header>

      {/* Hero */}
      <section className="relative mx-auto grid max-w-7xl items-center gap-16 px-4 pb-24 pt-36 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:px-8 lg:pt-44">
        <div data-reveal>
          <p className="glass inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-bold text-blue-700">
            <Icon name="snowflake" className="h-3.5 w-3.5" /> Winter Hacks 2026 · Blanket Run
          </p>
          <h1 className="mt-7 text-5xl font-extrabold leading-[0.98] tracking-[-0.04em] text-slate-900 sm:text-6xl lg:text-[4.25rem] xl:text-[5.5rem]">
            Every blanket.<br />
            <span className="text-gradient">Right shelter.</span><br />
            Verified.
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed text-slate-500">
            WinterAid turns a pile of donated blankets and jackets into fair, verified deliveries. Shelters post needs,
            volunteers claim pickups, and nothing gets promised twice.
          </p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link to={primary.to} className="btn-gradient inline-flex items-center gap-2 rounded-2xl px-6 py-4 text-base font-bold">
              {primary.label} <Icon name="arrow" className="h-4 w-4" />
            </Link>
            <a href="#how" className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-4 text-base font-bold text-slate-800 shadow-sm ring-1 ring-slate-200 hover:ring-blue-300">
              See how it works
            </a>
          </div>
          <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm font-medium text-slate-500">
            <li className="inline-flex items-center gap-1.5"><Icon name="shield" className="h-4 w-4 text-blue-500" />No double-booking</li>
            <li className="inline-flex items-center gap-1.5"><Icon name="check" className="h-4 w-4 text-blue-500" />Verified handover</li>
            <li className="inline-flex items-center gap-1.5"><Icon name="snowflake" className="h-4 w-4 text-blue-500" />Live cold-risk</li>
          </ul>
        </div>

        {/* Hero visual (illustrative) */}
        <div aria-hidden="true" className="relative mx-auto h-[600px] w-full max-w-[520px]">
          <div className="orb absolute left-6 top-6 h-14 w-14 animate-float" />
          <div className="orb-violet orb absolute bottom-20 right-4 h-9 w-9 animate-float-slow" />
          <div className="absolute left-0 top-24 hidden w-56 rotate-[-6deg] rounded-3xl bg-white p-4 shadow-xl ring-1 ring-slate-100 sm:block">
            <p className="font-display text-sm font-bold text-slate-900">Coordinator</p>
            <p className="mt-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">ColdWave</p>
            {[70, 45, 30].map((w, i) => (
              <div key={i} className="mt-2.5 flex items-center gap-2">
                <span className={`h-6 w-6 rounded-lg ${['bg-rose-100', 'bg-amber-100', 'bg-sky-100'][i]}`} />
                <span className="h-2 rounded-full bg-slate-100" style={{ width: `${w}%` }} />
              </div>
            ))}
          </div>
          <div className="absolute right-0 top-0 sm:right-10">
            <Phone>
              <div className="mb-3 flex items-center justify-between">
                <p className="font-display text-lg font-bold">Requests</p>
                <span className="text-[11px] font-semibold text-blue-600">Delhi</span>
              </div>
              <div className="space-y-2.5">
                <Row name="Old Delhi Night Shelter" sub="120 blankets · 140 people" urg="CRITICAL" pct={64} />
                <Row name="Kashmere Gate Shelter" sub="100 blankets · waited 18h" urg="HIGH" pct={48} />
              </div>
              <div className="mt-3 rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-100">
                <p className="text-[11px] text-slate-400">Stock free right now</p>
                <p className="font-display text-2xl font-extrabold text-gradient">310 units</p>
              </div>
              <div className="btn-gradient mt-auto rounded-2xl py-3 text-center text-sm font-bold">Claim 77 blankets</div>
            </Phone>
          </div>
          <Toast icon="shield" tone="from-violet-500 to-fuchsia-400" title="1 claim won, 1 rejected" sub="Stock never goes negative" className="right-0 top-40 animate-float-slow" />
          <Toast icon="check" tone="from-emerald-500 to-teal-400" title="Handover verified" sub="Receipt signed" className="left-0 top-[330px] animate-float" />
          <Toast icon="thermometer" tone="from-amber-500 to-orange-400" title="6°C tonight" sub="Old Delhi · risk rising" className="bottom-6 left-16 animate-float-slow" />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="scroll-mt-24 py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Features" sub="From the first donated blanket to the signed receipt, every step is built in.">
            Everything a blanket drive needs, <span className="text-gradient">end to end</span>
          </SectionHeading>
          <div className="mt-16 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map((f, i) => (
              <div key={f.title} data-reveal style={{ transitionDelay: `${(i % 3) * 90}ms` }} className="glass group rounded-3xl p-7 transition hover:-translate-y-1 hover:shadow-[0_20px_40px_rgba(37,99,235,0.12)]">
                <span className={`inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br text-white shadow-lg ${f.tone}`}><Icon name={f.icon} /></span>
                <h3 className="mt-6 text-xl font-bold text-slate-900">{f.title}</h3>
                <p className="mt-2 leading-relaxed text-slate-500">{f.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How it works: steps drive the phone screen */}
      <section id="how" className="scroll-mt-24 py-24">
        <div className="mx-auto grid max-w-7xl gap-16 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div>
            <div data-reveal>
              <p className="text-xs font-bold uppercase tracking-[0.2em] text-blue-600">How it works</p>
              <h2 className="mt-3 text-4xl font-extrabold leading-[1.1] sm:text-5xl">Five steps. <span className="text-gradient">Zero clashes.</span></h2>
            </div>
            <ol className="mt-10 space-y-3 lg:pb-[30vh]">
              {STEPS.map((s, i) => (
                <li key={s.title} data-step={i} ref={(el) => (stepRefs.current[i] = el)} className="lg:min-h-[22vh]">
                  <button
                    type="button"
                    onClick={() => setStep(i)}
                    className={`flex w-full gap-4 rounded-3xl p-5 text-left transition ${step === i ? 'glass' : 'opacity-50 hover:opacity-80'}`}
                  >
                    <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold ${step > i ? 'bg-emerald-100 text-emerald-600' : step === i ? 'btn-gradient' : 'bg-slate-100 text-slate-500'}`}>
                      {step > i ? <Icon name="check" className="h-4 w-4" /> : i + 1}
                    </span>
                    <span>
                      <span className="block font-display text-lg font-bold text-slate-900">{s.title}</span>
                      <span className="mt-1 block text-sm leading-relaxed text-slate-500">{s.text}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </div>
          <div className="hidden lg:block">
            <div className="sticky top-32 flex justify-center">
              <div className="relative">
                <div className="orb absolute -left-10 top-16 h-10 w-10 animate-float" />
                <Phone><StepScreen step={step} /></Phone>
                <div className="glass absolute -right-16 top-24 rounded-2xl px-4 py-2.5 text-sm font-bold text-slate-700">Step {step + 1} of 5</div>
                <div className="absolute -bottom-6 left-0 right-0 h-1 rounded-full bg-slate-200">
                  <div className="h-1 rounded-full bg-gradient-to-r from-blue-600 to-cyan-400 transition-all duration-500" style={{ width: `${((step + 1) / STEPS.length) * 100}%` }} />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Roles */}
      <section id="roles" className="scroll-mt-24 py-24">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="For everyone" sub={DEMO_MODE ? 'Demo mode: each card signs you straight in with seeded Delhi data.' : 'Sign in with the account your organisation gave you.'}>
            Four roles. <span className="text-gradient">One workflow.</span>
          </SectionHeading>
          <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {ROLES.map((r, i) => (
              <button
                key={r.role}
                type="button"
                data-reveal
                style={{ transitionDelay: `${i * 80}ms` }}
                onClick={() => openAs(r.role)}
                className="glass group flex flex-col rounded-3xl p-7 text-left transition hover:-translate-y-1 hover:ring-blue-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
              >
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-blue-50 text-blue-600 transition group-hover:bg-gradient-to-br group-hover:from-blue-600 group-hover:to-cyan-500 group-hover:text-white"><Icon name={r.icon} /></span>
                <span className="mt-6 font-display text-xl font-bold text-slate-900">{r.title}</span>
                <span className="mt-2 flex-1 text-sm leading-relaxed text-slate-500">{r.text}</span>
                <span className="mt-6 inline-flex items-center gap-1.5 text-sm font-bold text-blue-600">
                  Open view <Icon name="arrow" className="h-4 w-4 transition group-hover:translate-x-1" />
                </span>
              </button>
            ))}
          </div>
          <ul data-reveal className="mx-auto mt-16 flex max-w-4xl flex-wrap justify-center gap-2.5">
            {AWS.map((a) => <li key={a} className="glass rounded-full px-4 py-2 text-sm font-semibold text-slate-600">{a}</li>)}
          </ul>
          <p data-reveal className="mt-4 text-center text-sm text-slate-400">Serverless on AWS, defined in a single SAM template.</p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="scroll-mt-24 py-24">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="FAQ">Questions, <span className="text-gradient">answered</span></SectionHeading>
          <div className="mt-14 space-y-3">
            {FAQ.map((f, i) => (
              <details key={f.q} data-reveal open={i === 0} className="glass group rounded-2xl px-6 py-5 [&_summary::-webkit-details-marker]:hidden">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-display font-bold text-slate-900">
                  {f.q}
                  <span className="text-slate-400 transition group-open:rotate-45"><Icon name="plus" className="h-5 w-5" /></span>
                </summary>
                <p className="mt-3 leading-relaxed text-slate-500">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* CTA banner */}
      <section className="px-4 pb-20 sm:px-6 lg:px-8">
        <div data-reveal className="relative mx-auto max-w-7xl overflow-hidden rounded-[2.5rem] bg-gradient-to-br from-blue-600 via-blue-500 to-cyan-400 px-6 py-20 text-center text-white shadow-2xl shadow-blue-500/30">
          <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-[46rem] w-[46rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/15" />
          <div aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2 h-[30rem] w-[30rem] -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/15" />
          <Icon name="snowflake" className="relative mx-auto h-9 w-9" />
          <h2 className="relative mt-5 text-4xl font-extrabold sm:text-5xl">Winter’s coming. Be ready.</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-lg text-blue-50">Open the demo, claim a pickup and follow it all the way to a verified handover.</p>
          <div className="relative mt-9 flex flex-wrap justify-center gap-3">
            <Link to={primary.to} className="inline-flex items-center gap-2 rounded-2xl bg-white px-6 py-4 font-bold text-blue-700 shadow-lg hover:bg-blue-50">
              {user ? 'Open dashboard' : 'Start the demo'} <Icon name="arrow" className="h-4 w-4" />
            </Link>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-2xl px-6 py-4 font-bold text-white ring-1 ring-white/60 hover:bg-white/10">
              <Icon name="github" className="h-4 w-4" /> View source
            </a>
          </div>
        </div>
      </section>

      <footer className="border-t border-slate-200/70 py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 text-sm text-slate-500 sm:flex-row sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <span className="btn-gradient inline-flex h-9 w-9 items-center justify-center rounded-xl"><Icon name="snowflake" className="h-4 w-4" /></span>
            <span className="leading-tight">
              <span className="block font-display font-bold text-gradient">WinterAid</span>
              <span className="block text-xs">Team CIPHER · WeMakeDevs Winter Hacks 2026</span>
            </span>
          </div>
          <p className="text-xs">Demo data is synthetic. ColdWave is an operational indicator, not an official warning.</p>
        </div>
      </footer>
    </div>
  );
}

// Extra homepage sections (homepage content brief, Dec 2026). Same card and heading style as the
// Features section in LandingPage.jsx. Plain static markup so all text is in the prerendered HTML.
import { Link } from "react-router-dom";
import { ArrowRight, IdCard, Palette, Bot, Type, BookOpen, QrCode } from "lucide-react";
import { useTheme } from "../context/ThemeContext";

function Heading({ title, children, long }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  return (
    <div className="mx-auto max-w-3xl text-center">
      <h2 className={`text-4xl font-semibold tracking-tight sm:text-5xl ${isDark ? "text-white" : "text-slate-900"}`}>{title}</h2>
      {children && <p className={`mt-4 ${long ? "text-left" : "text-center"} ${isDark ? "text-slate-300" : "text-slate-600"}`}>{children}</p>}
    </div>
  );
}

function CardGrid({ items }) {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  return (
    <div className="relative z-10 mt-16 grid gap-6 lg:grid-cols-3">
      {items.map((f) => (
        <div
          key={f.title}
          className={`group relative overflow-hidden rounded-3xl border p-7 backdrop-blur-xl shadow-lg transition-all duration-500 ease-out hover:-translate-y-2 hover:border-[#E70C65]/60 hover:shadow-[0_20px_45px_rgba(231,12,101,0.18)] ${
            isDark ? "border-white/10 bg-white/[0.03] hover:bg-white/[0.07]" : "border-pink-100 bg-white shadow-pink-100/40 hover:bg-pink-50/40"
          }`}
        >
          <div className="relative z-10">
            <div className="grid h-12 w-12 place-items-center rounded-2xl bg-gradient-to-br from-[#E70C65] to-[#9F1C44] text-white shadow-lg shadow-[#E70C65]/35 transition-all duration-300 ease-out group-hover:scale-110 group-hover:rotate-3">
              <f.icon className="h-6 w-6" aria-hidden="true" />
            </div>
            <h3 className={`mt-5 text-xl font-bold tracking-tight ${isDark ? "text-white" : "text-slate-900 group-hover:text-[#9F1C44]"}`}>{f.title}</h3>
            <p className={`mt-2.5 text-sm leading-relaxed ${isDark ? "text-slate-300" : "text-slate-600"}`}>{f.desc}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

const designSteps = [
  { icon: IdCard, title: "Start with your identity", desc: "Add your name, designation, company, phone number and photo. A logo or cover image fills the card background, so visitors recognise your brand at first glance." },
  { icon: Palette, title: "Pick a theme that fits", desc: "Choose a look that matches your business. All 10 themes are available on every plan, including Free." },
  { icon: Bot, title: "Switch on your AI assistant", desc: "On Smart AI Card or AI Agent Pro, give your AI persona clear facts about your services, timings and common questions. It can then greet visitors, answer them and collect enquiries. This is what separates an AI digital name card from a simple image or PDF." },
];

const tips = [
  { icon: Type, title: "Say what you do", desc: "Replace vague titles with plain words. \"Interior Designer for Small Offices\" tells a visitor more than \"Creative Head\", and it helps the right people get in touch." },
  { icon: BookOpen, title: "Teach your assistant", desc: "Write short answers about what you offer, where you work, when you are available and how to book. Review enquiries often and add any answer that was missing." },
  { icon: QrCode, title: "Place your QR code well", desc: "Put it on your counter, brochure, packaging, event badge or email signature. Test the scan from a normal standing distance before you print in bulk." },
];

const compareRows = [
  ["Updating details", "Print again", "Edit anytime, same link"],
  ["Sharing", "Hand to hand only", "QR code, NFC tap, WhatsApp or link"],
  ["Saving your contact", "Typed in by hand", "One-tap Save Contact"],
  ["Answering questions", "Not possible", "AI assistant replies 24/7"],
  ["Knowing who looked", "No information", "Views and link taps in your dashboard"],
  ["Showing your work", "Very limited space", "Gallery, portfolio and services"],
  ["Running out", "Happens often", "Never"],
];

const sectionCls = "cv-auto relative mx-auto max-w-7xl px-6 py-24 lg:px-10 overflow-hidden";

// 4. After the stats row.
export function DesignFreeSection() {
  return (
    <section className={sectionCls} aria-labelledby="design-free-heading">
      <Heading long title={<span id="design-free-heading">Design a Free AI Digital Visiting Card in Minutes</span>}>
          A printed card stops working the moment your number, role or address changes. A digital card stays current. With Aicardly you can design AI digital visiting card pages that carry your identity, your work and an assistant that replies when you cannot. No design software or coding is needed.
      </Heading>
      <CardGrid items={designSteps} />
    </section>
  );
}

// 6. After Features.
export function PaperVsDigital() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const th = `px-5 py-4 text-left text-sm font-bold ${isDark ? "text-white" : "text-slate-900"}`;
  const td = `px-5 py-4 text-sm ${isDark ? "text-slate-300" : "text-slate-600"}`;
  return (
    <section className="cv-auto relative mx-auto max-w-5xl px-6 pb-24 lg:px-10" aria-labelledby="paper-vs-digital">
      <Heading title={<span id="paper-vs-digital">Paper Visiting Card vs AI Digital Business Card</span>}>
        Paper cards are familiar, but they are easy to lose and hard to track. Here is how the two compare in everyday use.
      </Heading>
      <div className={`mt-12 overflow-x-auto rounded-3xl border shadow-lg ${isDark ? "border-white/10 bg-white/[0.03]" : "border-pink-100 bg-white shadow-pink-100/40"}`}>
        <table className="w-full min-w-[560px] border-collapse">
          <thead>
            <tr className={`border-b ${isDark ? "border-white/10" : "border-pink-100"}`}>
              <th scope="col" className={th}>What matters</th>
              <th scope="col" className={th}>Paper card</th>
              <th scope="col" className={`${th} text-[#E70C65]`}>Aicardly digital card</th>
            </tr>
          </thead>
          <tbody>
            {compareRows.map(([what, paper, digital]) => (
              <tr key={what} className={`border-b last:border-0 ${isDark ? "border-white/5" : "border-slate-100"}`}>
                <th scope="row" className={`${td} text-left font-semibold ${isDark ? "text-slate-100" : "text-slate-800"}`}>{what}</th>
                <td className={td}>{paper}</td>
                <td className={`${td} font-medium ${isDark ? "text-white" : "text-slate-900"}`}>{digital}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// 8. Below the free plan line in Pricing.
export function WhichPlan() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  return (
    <div className="relative z-10 mx-auto mt-10 max-w-[800px]">
      <h3 className={`text-center text-xl font-bold tracking-tight ${isDark ? "text-white" : "text-slate-900"}`}>Which plan should you choose?</h3>
      <p className={`mt-3 text-sm leading-relaxed ${isDark ? "text-slate-300" : "text-slate-600"}`}>
        Start with the Free plan if you are an individual who mainly needs a link, QR code and digital card. Smart AI Card suits freelancers and small teams who want an AI chatbot and meeting bookings. AI Agent Pro is built for businesses that receive regular enquiries and want unlimited chats, voice and video calls and lead scoring. If you searched for free business card AI tools, use the Free plan first to check that the card fits your work.
      </p>
    </div>
  );
}

// 11. After How It Works.
export function DesignTips() {
  return (
    <section className={sectionCls} aria-labelledby="design-tips-heading">
      <Heading title={<span id="design-tips-heading">AI Visiting Card Design Tips That Get You Remembered</span>}>
        Good visiting card design AI features can only work with the information you give them. These habits help your card look clear and earn replies.
      </Heading>
      <CardGrid items={tips} />
    </section>
  );
}

// 12. After the tips.
export function TeamSection() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const p = `mt-4 text-left leading-relaxed ${isDark ? "text-slate-300" : "text-slate-600"}`;
  return (
    <section className="cv-auto relative mx-auto max-w-[800px] px-6 pb-24" aria-labelledby="team-heading">
      <h2 id="team-heading" className={`text-center text-4xl font-semibold tracking-tight sm:text-5xl ${isDark ? "text-white" : "text-slate-900"}`}>
        Design AI Digital Name Card Pages for Your Whole Team
      </h2>
      <p className={`${p} mt-6`}>
        A single shared standard makes a business look organised. Every Aicardly account comes with its own card, so you can give key people their own page with their own contact details. An agency can give each account lead a separate link. When someone changes role or number, you edit the card instead of ordering a new print run.
      </p>
      <p className={p}>
        If you want to design digital AI name card pages for a team, decide the basics first: one logo, one tone for the assistant, and the same order of links. Then each person adds a photo and designation. Visitors get a familiar experience across your team.
      </p>
    </section>
  );
}

// 14. Final call to action, before the footer.
export function FinalCta() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  return (
    <section className="cv-auto relative mx-auto max-w-7xl px-6 pb-24 lg:px-10" aria-labelledby="final-cta-heading">
      <div className={`relative overflow-hidden rounded-[32px] border px-6 py-14 text-center shadow-lg sm:px-12 ${isDark ? "border-white/10 bg-white/[0.03]" : "border-pink-100 bg-white shadow-pink-100/40"}`}>
        <div className="pointer-events-none absolute left-1/2 top-1/2 h-64 w-3/4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-r from-[#E70C65]/20 via-[#6366f1]/15 to-[#9F1C44]/20 blur-3xl" />
        <div className="relative z-10 mx-auto max-w-[800px]">
          <h2 id="final-cta-heading" className={`text-3xl font-semibold tracking-tight sm:text-4xl ${isDark ? "text-white" : "text-slate-900"}`}>
            Get Free AI Digital Business Card Access, With No Time Limit
          </h2>
          <p className={`mt-4 text-left leading-relaxed sm:text-center ${isDark ? "text-slate-300" : "text-slate-600"}`}>
            Create your free AI digital visiting card, add your photo and services, and share it with a scan or a link. You can design free AI digital business card previews right on this page, with no sign-up needed to look.
          </p>
          <Link
            to="/register"
            className="group mt-8 inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#E70C65] to-[#9F1C44] px-7 py-3.5 text-sm font-bold text-white shadow-xl shadow-[#E70C65]/30 transition-all duration-300 ease-out hover:-translate-y-0.5 hover:shadow-2xl hover:shadow-[#E70C65]/50 active:scale-95"
          >
            <span>Build Your Free Card</span> <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-1" />
          </Link>
        </div>
      </div>
    </section>
  );
}

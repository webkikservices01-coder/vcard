import { ArrowRight } from 'lucide-react';
import { plans } from '../data/plans';

// The long read under the /ai-digital-card builder (source: "AI Digital Card Page Content", Dec 2026).
// Plain HTML so the prerender keeps every word for search engines. Prices come from data/plans.jsx.
const smart = plans.find((p) => p.id === 'smart-ai-card');
const pro = plans.find((p) => p.id === 'ai-agent-pro');
const rs = (n) => `₹${Number(n).toLocaleString('en-IN')}`;

const ROWS = [
  { name: 'Free', price: '₹0 for 24 hours', gets: '1 card, 1 theme, 4 AI answers' },
  { name: 'Smart AI Card', price: `${rs(smart.price.monthly)} a month or ${rs(smart.price.yearly)} a year`, gets: '3 cards, 3 themes, 25 AI chats a month, live AI voice call' },
  { name: 'AI Agent Pro', price: `${rs(pro.price.monthly)} a month or ${rs(pro.price.yearly)} a year`, gets: '7 cards, all 10 themes, unlimited AI chats, AI voice and video calls' },
];

const text = { color: 'var(--surface-text)' };
const text2 = { color: 'var(--surface-text-2)' };
const H2 = ({ children }) => <h2 className="mt-12 text-2xl font-bold tracking-tight sm:text-3xl" style={text}>{children}</h2>;
const H3 = ({ children }) => <h3 className="mt-6 text-lg font-bold" style={text}>{children}</h3>;
const P = ({ children }) => <p className="mt-4 leading-relaxed" style={text2}>{children}</p>;
const B = ({ children }) => <b className="font-semibold" style={text}>{children}</b>;

export default function AiCardGuide({ onStart }) {
  return (
    <article className="relative z-10 mx-auto max-w-3xl px-6 pb-6 pt-4 text-[15px] sm:text-base" aria-label="Guide to AI digital business cards">
      <P>
        You meet someone at an event in Delhi. The chat goes well, they ask for your card, and you pat your pockets. Nothing. Or you do
        have one, but it still carries your old number, so you scribble the new one on the back and hope they can read it.
      </P>
      <P>
        A digital card fixes that. It lives on your phone, opens from a link or a QR code, and always shows your current details. Add AI to
        it and the card can also answer basic questions about your work while you are busy with something else.
      </P>
      <P>
        You can get a free AI digital business card here and try it live for 24 hours before you pay anything. This page explains how it
        works, what is free, what is not, and how to make a card that people will actually use.
      </P>

      <H2>What is an AI digital business card?</H2>
      <P>
        Think of it as a small personal web page built for one job: helping someone remember you and reach you. It holds your name, photo,
        role, short bio, services, photos and contact buttons. The person you share it with opens it in their browser. They do not have to
        download an app.
      </P>
      <P>
        The AI part is a chat assistant that sits on the card. Suppose you run an interior design studio and a visitor opens your card at
        11 pm. They want to know if you take up small flats. You are asleep. The assistant can reply using the information you have set up,
        and the visitor does not have to wait until morning for a basic answer.
      </P>
      <P>That is the real gap between this and a photo of your paper card sent on WhatsApp. A photo just sits there. This one responds.</P>

      <H2>How to get a free AI digital business card</H2>
      <P>There are three steps, and none of them need a designer.</P>
      <H3>1. Claim your link</H3>
      <P>
        Pick the name you want in your card address. On Aicardly, your link looks like aicardly.com/your-name. Keep it short and easy to
        say on a phone call. If your own name is taken, add your profession or city. People also look for the platform as AI Cardly or
        Cardly AI, and both searches are about this same tool.
      </P>
      <H3>2. Design it</H3>
      <P>
        Add your photo, write your bio and choose your colours. You will also enter your name, email and WhatsApp number, then confirm the
        number with a 6-digit code sent on WhatsApp. This keeps the card tied to a real person.
      </P>
      <H3>3. Go live and share</H3>
      <P>
        Your card goes live free for 24 hours. Send the link to a few people, open it on a different phone, scan the QR code and see how it
        feels. No payment or bank card details are asked for at this stage.
      </P>

      <H2>What does free really mean here?</H2>
      <P>
        A lot of people search for &quot;free business card AI&quot; and land on tools that mention the price only at the last step. So here
        it is upfront.
      </P>
      <P>
        The free period lasts 24 hours. It includes one card, one theme and four answers from the AI chatbot. When
        the time is up, your card pauses. It is not deleted. Your link and your design are kept, and the card comes back when you choose a plan.
      </P>
      <div className="mt-6 overflow-x-auto rounded-2xl border" style={{ borderColor: 'var(--surface-border)', background: 'var(--surface-1)' }}>
        <table className="w-full min-w-[520px] text-left text-sm">
          <caption className="sr-only">Aicardly plans and prices</caption>
          <thead>
            <tr style={{ borderBottom: '1px solid var(--surface-border)' }}>
              <th scope="col" className="px-4 py-3 font-bold" style={text}>Plan</th>
              <th scope="col" className="px-4 py-3 font-bold" style={text}>Price (plus 18% GST)</th>
              <th scope="col" className="px-4 py-3 font-bold" style={text}>What you get</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => (
              <tr key={r.name} style={{ borderBottom: '1px solid var(--surface-border)' }}>
                <th scope="row" className="px-4 py-3 font-semibold" style={text}>{r.name}</th>
                <td className="px-4 py-3" style={text2}>{r.price}</td>
                <td className="px-4 py-3" style={text2}>{r.gets}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <P>
        If you want a clean card with your details, a QR code and an AI assistant that takes voice calls, the {rs(smart.price.monthly)} Smart
        AI Card will probably do. If you want AI video calls, more cards for your team or all 10 themes, look at AI Agent Pro. Yearly
        billing is also available.
      </P>

      <H2>Name card design with AI: what to put on your card</H2>
      <P>
        People often spend an hour on colours and two minutes on the words. Try it the other way round. When you design a digital AI name
        card, the content does most of the work.
      </P>
      <P><B>Your name and role.</B> Write your role the way a customer would say it. &quot;Home loan advisor&quot; is clearer than &quot;Financial solutions specialist&quot;.</P>
      <P><B>A recent photo.</B> Face visible, plain background, decent light. A cropped wedding photo is easy to spot, and it does not help you.</P>
      <P>
        <B>A bio of two or three lines.</B> Say who you help, what you do and where. For example: &quot;I help families in West Delhi buy
        their first flat. Site visits on weekends too.&quot; That tells a stranger more than a paragraph about passion and excellence.
      </P>
      <P><B>Your services.</B> Three to five is enough. A list of fifteen makes people wonder what you are really good at.</P>
      <P><B>Links that matter.</B> Website, Instagram, portfolio, map location. If a page has not been updated in two years, leave it out.</P>
      <P><B>One clear action.</B> Decide what you want the visitor to do first. Call? WhatsApp? Fill the form? Guide them towards that in your bio.</P>

      <H2>Small design choices that make a big difference</H2>
      <P>You do not need training to design an AI digital name card that looks good. A few simple habits are enough.</P>
      <P>
        Pick one main colour, ideally the one already in your logo or shop board. Check that the text is easy to read against the
        background. Pale grey words on white may look stylish on a laptop, but they disappear in sunlight on a phone.
      </P>
      <P>
        Keep lines short, because nearly everyone will open your card on a mobile. Then do one honest test. Hand your phone to a friend who
        knows nothing about your work and ask them, after ten seconds, what you do. If they hesitate, change the bio before you change the
        colours.
      </P>

      <H2>How to design an AI digital visiting card for your work</H2>
      <P>In India most of us still say visiting card, and the idea is the same. What changes is how each profession uses it.</P>
      <P><B>Real estate agents</B> can add photos of current properties and a WhatsApp button. When a flat is sold, swap the photo. The link stays the same.</P>
      <P>
        <B>Doctors and clinics</B> can place the QR code at the reception desk so patients can save the timings and location. Keep the AI
        assistant to general information such as hours and address, not medical advice.
      </P>
      <P><B>Freelancers</B> can put the card link in their email signature and proposals. The client gets your portfolio, services and number in one place.</P>
      <P><B>Shop owners</B> can print the QR code at the billing counter. A customer who liked the store can scan it and message you later about new stock.</P>
      <P><B>Sales teams</B> can give each person a separate card and see from the dashboard which ones are being opened.</P>

      <H2>Visiting card design: AI or paper?</H2>
      <P>
        Paper cards are not useless. In some meetings, handing over a good card still feels right, and there is nothing wrong with that.
        The trouble starts when your details change.
      </P>
      <P>
        With paper, a new phone number means a new print order, and the old cards are still out there with the wrong number. With a
        digital card you edit it once from your dashboard, and everyone who opens your link sees the latest version.
      </P>
      <P>
        There is also the question of what happens next. You hand over a paper card and never find out if it was kept. A digital card
        shows you views and link taps, so you know whether people are looking.
      </P>
      <P>Many people keep both. They print the QR code on a small batch of paper cards, so the design feels familiar and the information never goes stale.</P>

      <H2>Where to share your card</H2>
      <P>Making the card takes a few minutes. Using it every day is what brings results. Start with these places:</P>
      <ul className="mt-4 list-disc space-y-1.5 pl-6" style={text2}>
        <li>WhatsApp Business profile and status</li>
        <li>Instagram bio</li>
        <li>Email signature</li>
        <li>QR code on your shop counter, brochure or invoice</li>
        <li>QR code saved on your phone, ready for events</li>
        <li>NFC tap, if you carry an NFC card</li>
      </ul>
      <P>
        One tip for events: keep the QR code as an image in your phone&apos;s favourites. Hall networks are often slow, and you do not want
        to be hunting for it while someone waits.
      </P>

      <H2>Mistakes to avoid</H2>
      <P>The most common one is making the card and forgetting it. Check it once a month. Are the timings right? Is the offer still on?</P>
      <P>
        The second is leaving the AI assistant with nothing to work with. If you do not add your services, areas and working hours, it
        cannot answer questions about them. Write down the five things customers ask you most and make sure your card covers them.
      </P>
      <P>
        The third is sending the link with no message. &quot;Hi Rohit, good meeting you today. Here is my card, the project photos are
        inside&quot; will get opened far more readily than a bare link.
      </P>

      <H2>Design a free AI digital business card today</H2>
      <P>
        You already know most of what goes on it: your name, your number, what you do and why people come back to you. Put that down,
        choose a colour and see it live.
      </P>
      <P>
        A free AI digital visiting card gives you a full day to test it with real people. Send it to a client, a friend and someone in your
        family. If they find it useful, keep it with a plan. If not, you have spent nothing.
      </P>
      <P>Claim your link on Aicardly and have your card ready before your next meeting.</P>
      <div className="mt-6">
        <button
          type="button"
          onClick={onStart}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-[#E70C65] to-[#9F1C44] px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-[#E70C65]/30 transition hover:-translate-y-0.5"
        >
          Claim your link <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

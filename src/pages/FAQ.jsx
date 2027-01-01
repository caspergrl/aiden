import { useState } from 'react';
import { ChevronDown, ChevronUp, Heart } from 'lucide-react';
import { Link } from 'react-router-dom';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { C, serif } from '../theme';

const FAQS = [
  {
    category: 'About Aiden',
    items: [
      { q: 'What is Aiden?', a: 'Aiden is a caregiving companion app designed to help family caregivers stay organised, informed, and supported. It brings together care recipient profiles, appointment scheduling, insurance explanations, a legal checklist, and an AI-powered assistant — all in one place.' },
      { q: 'Who is Aiden for?', a: 'Aiden is for anyone caring for a loved one — whether that\'s an aging parent, a sibling with a disability, a partner with a chronic illness, or any family member who relies on your support. If you coordinate medical appointments, manage medications, or navigate insurance on someone\'s behalf, Aiden is for you.' },
      { q: 'Is Aiden free?', a: 'Yes. Aiden is free for individuals and families, with up to 3 care recipients and every feature included. There are no paid plans today. If that changes, we\'ll tell you first, and you won\'t be charged unless you choose a paid plan.' },
    ],
  },
  {
    category: 'Privacy & Security',
    items: [
      { q: 'Is my data private and secure?', a: 'Your information is stored with Google Firebase, which encrypts it while it is stored and while it travels to and from your device. We never sell it or use it for advertising. We do share what\'s needed with the companies that help us run Aiden, such as Google for storage and, if you turn on AI features, Anthropic. Our Privacy Policy lists them. No system is perfectly secure, so please use a strong, unique password.' },
      { q: 'Who can see my care recipient\'s information?', a: 'In a personal account, other Aiden users can\'t see your records. Someone else sees information only if you share it, for example by asking a helper for a ride or sending a medication list. A small number of people who run Aiden can access stored information when needed to fix a problem or keep the service secure. In a business account, your team can see the records you share at work.' },
      { q: 'Can I delete my account and data?', a: 'Yes. You can delete your account and all associated data at any time from the Account Settings page. Deletion can\'t be undone. Copies may stay in our providers\' backups and logs for a limited time. Records you created for a business stay with that business.' },
      { q: 'What does Aiden share with AI?', a: 'Nothing until you agree to use AI features, and you can turn them off at any time. When you ask Ask Aiden a question, we send your messages and the details it needs, such as your care recipient\'s first name, age, state, conditions, and medications, to Anthropic, the company that runs the AI. We don\'t send the full name, date of birth, email, phone number, or address saved in their profile. Some other features, such as insurance appeal letters, need more. Our Privacy Policy explains what each one sends.' },
    ],
  },
  {
    category: 'Features',
    items: [
      { q: 'What does the AI assistant (Ask Aiden) do?', a: 'Ask Aiden is an AI assistant for caregiving questions. You can ask it about managing specific conditions, understanding insurance coverage, navigating legal documents like HIPAA forms and power of attorney, managing caregiver burnout, and much more. It gives general information based on what you\'ve saved in Aiden. It can make mistakes and isn\'t a substitute for a doctor, lawyer, or your insurance plan.' },
      { q: 'What does the insurance section cover?', a: 'The insurance section explains common types of coverage in plain language, including Medicare (Parts A, B, C, and D) and Medicaid, and who to call. You can also save a photo of an insurance card. For what a plan covers, always check with the plan.' },
      { q: 'Can I track multiple care recipients?', a: 'Yes, up to 3 in a personal account. Each care recipient has their own profile, appointments, medications, doctors, and insurance plan.' },
      { q: 'What is the legal checklist?', a: 'The legal checklist walks you through the essential legal and financial documents many caregivers need — including power of attorney, advance directives, HIPAA authorisations, financial account access, and more. Each item can be checked off as complete.' },
    ],
  },
  {
    category: 'Getting Started',
    items: [
      { q: 'How do I add a care recipient?', a: 'After creating an account and signing in, tap "Add care recipient" on the Care page. You\'ll be guided through entering their name, date of birth, and other details. You can add more, like medications and their care team, later.' },
      { q: 'What devices does Aiden support?', a: 'Aiden works in any modern browser on a computer, tablet, or phone. On an iPhone or iPad, you can add it to your Home Screen. Your information is the same wherever you sign in.' },
      { q: 'Can family members help through Aiden?', a: 'Yes. You can ask up to 5 family members or friends for help with rides and prescription refills. They get a link and don\'t need an account, and they see only what\'s in that request. You can also send a care update or a medication list. Each account has one owner, so please don\'t share your password.' },
      { q: 'How do I reset my password?', a: 'On the sign-in screen, click "Forgot password?" below the password field. Enter your email address and we\'ll send you a secure reset link. Check your spam or junk folder if it doesn\'t appear within a few minutes.' },
    ],
  },
];

function FAQItem({ q, a }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ border: `1px solid ${C.border}`, borderRadius: 14, overflow: 'hidden', background: open ? C.bgWarm : '#fff', transition: 'background 0.2s' }}>
      <button onClick={() => setOpen(o => !o)}
        style={{ width: '100%', padding: '18px 20px', background: 'none', border: 'none', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', textAlign: 'left', gap: 16 }}>
        <span style={{ fontSize: 15, fontWeight: 700, color: C.text, lineHeight: 1.5 }}>{q}</span>
        {open ? <ChevronUp size={18} color={C.muted} style={{ flexShrink: 0 }} /> : <ChevronDown size={18} color={C.muted} style={{ flexShrink: 0 }} />}
      </button>
      {open && (
        <div style={{ padding: '0 20px 18px' }}>
          <p style={{ fontSize: 14, color: C.muted, lineHeight: 1.8 }}>{a}</p>
        </div>
      )}
    </div>
  );
}

export default function FAQ() {
  return (
    <div style={{ background: C.bg }}>
      <Navbar />

      {/* Header */}
      <section style={{ background: 'linear-gradient(160deg, #fdf6f5, #f0eaf8)', padding: '120px 24px 60px', textAlign: 'center' }}>
        <div style={{ maxWidth: 600, margin: '0 auto' }}>
          <p style={{ fontSize: 12, fontWeight: 800, letterSpacing: 1, color: C.roseDark, textTransform: 'uppercase', marginBottom: 12 }}>FAQ</p>
          <h1 style={{ fontFamily: serif, fontSize: 'clamp(32px, 5vw, 52px)', color: C.text, marginBottom: 16, letterSpacing: -0.5 }}>Frequently asked questions</h1>
          <p style={{ fontSize: 16, color: C.muted, lineHeight: 1.7 }}>Everything you need to know about Aiden. Can't find an answer? <Link to="/contact" style={{ color: C.roseDark, fontWeight: 600 }}>Contact us.</Link></p>
        </div>
      </section>

      {/* FAQ sections */}
      <section style={{ padding: '60px 24px 80px' }}>
        <div style={{ maxWidth: 760, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 48 }}>
          {FAQS.map(({ category, items }) => (
            <div key={category}>
              <h2 style={{ fontFamily: serif, fontSize: 22, color: C.text, marginBottom: 20, paddingBottom: 12, borderBottom: `2px solid ${C.border}` }}>{category}</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {items.map(item => <FAQItem key={item.q} {...item} />)}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Still have questions */}
      <section style={{ padding: '60px 24px', background: C.bgWarm, textAlign: 'center' }}>
        <div style={{ maxWidth: 500, margin: '0 auto' }}>
          <Heart size={28} color={C.rose} fill={C.rose} style={{ marginBottom: 16 }} />
          <h2 style={{ fontFamily: serif, fontSize: 28, color: C.text, marginBottom: 12 }}>Still have questions?</h2>
          <p style={{ fontSize: 15, color: C.muted, lineHeight: 1.7, marginBottom: 24 }}>Sign in and Ask Aiden directly — our AI assistant is always available to help you navigate caregiving.</p>
          <Link to="/login" style={{ display: 'inline-block', background: C.roseDark, color: '#fff', textDecoration: 'none', borderRadius: 10, padding: '12px 28px', fontSize: 14, fontWeight: 700 }}>
            Sign in and ask Aiden
          </Link>
        </div>
      </section>

      <Footer />
    </div>
  );
}
